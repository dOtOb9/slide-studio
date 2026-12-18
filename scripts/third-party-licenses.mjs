import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const NOTICES_FILE = 'src-tauri/THIRD-PARTY-LICENSES.txt';
export const NOTICES_NAME_IN_INSTALL_FOLDER = 'THIRD-PARTY-LICENSES.txt';
const SUPPLEMENTS_FOLDER = 'scripts/third-party-licenses';
const RUST_TARGET_OF_WINDOWS_INSTALLER = 'x86_64-pc-windows-msvc';
const REGENERATE = 'npm run licenses';

export const ALLOWED_LICENSES = new Set(['MIT', 'Apache-2.0', 'BSD-3-Clause', 'ISC', 'Zlib', 'MPL-2.0', 'Unicode-3.0', 'CC0-1.0']);

const SIGNS_OF_FULL_LICENSE_TEXT = {
  MIT: [/Permission is hereby granted, free of charge/i],
  'Apache-2.0': [/Apache License/, /Version 2\.0/, /TERMS AND CONDITIONS FOR USE, REPRODUCTION/i],
  'BSD-3-Clause': [/Redistribution and use in source and binary forms/i, /(Neither the name|name of .{1,80} may not be used|names of its contributors may not)/is],
  ISC: [/Permission to use, copy, modify, and\/or distribute this software for any/i],
  Zlib: [/provided ['‘]as-is['’]/i, /origin of this software must not be misrepresented/i],
  'MPL-2.0': [/Mozilla Public License,? Version 2\.0/i, /Exhibit A/],
  'Unicode-3.0': [/UNICODE LICENSE V3/],
  'CC0-1.0': [/Creative Commons Legal Code/, /CC0 1\.0 Universal/],
};

export const BUNDLED_FROM_DEV_DEPENDENCIES_BY_BUILD = ['vite'];

export const COMPONENTS_OUTSIDE_PACKAGE_MANAGERS = [
  {
    name: 'Rust の標準ライブラリ（std・core・alloc ほか）',
    version: 'アプリをビルドした Rust の版（1.99.0 で確かめた）',
    license: 'MIT OR Apache-2.0',
    source: 'https://github.com/rust-lang/rust',
    text: 'bundled/rust-std.txt',
    checkedWith: null,
  },
  {
    name: 'WebView2 SDK の WebView2LoaderStatic.lib（Microsoft.Web.WebView2）',
    version: '1.0.3800.47',
    license: 'BSD-3-Clause',
    source: 'https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3800.47',
    text: 'bundled/webview2-loader.txt',
    checkedWith: { ecosystem: 'cargo', name: 'webview2-com-sys', version: '0.39.1' },
  },
  {
    name: 'NSIS（インストーラーとアンインストーラー）',
    version: '3.13',
    license: 'Zlib AND CPL-1.0（LZMA の展開部分。リンクについての例外つき）',
    source: 'https://github.com/kichik/nsis/tree/v313',
    text: 'bundled/nsis.txt',
    checkedWith: { ecosystem: 'npm', name: '@tauri-apps/cli', version: '2.12.6' },
  },
  {
    name: 'nsis_tauri_utils.dll とインストーラーの台本（Tauri）',
    version: '0.5.3',
    license: 'MIT OR Apache-2.0',
    source: 'https://github.com/tauri-apps/nsis-tauri-utils/tree/nsis_tauri_utils-v0.5.3',
    text: 'bundled/nsis-tauri-utils.txt',
    checkedWith: { ecosystem: 'npm', name: '@tauri-apps/cli', version: '2.12.6' },
  },
];

const tokenize = (expression) =>
  String(expression)
    .replace(/\//g, ' OR ')
    .replace(/([()])/g, ' $1 ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

export function parseLicenseExpression(expression) {
  const tokens = tokenize(expression);
  let at = 0;
  const peek = () => tokens[at];
  const take = () => tokens[at++];
  const fail = () => {
    throw new Error(`ライセンスの式を読めない: ${expression}`);
  };
  const single = () => {
    if (peek() === '(') {
      take();
      const inner = anyOf();
      if (take() !== ')') fail();
      return inner;
    }
    const id = take();
    if (!id || ['AND', 'OR', 'WITH', ')'].includes(id)) fail();
    if (peek() === 'WITH') {
      take();
      const exception = take();
      if (!exception) fail();
      return { id, exception };
    }
    return { id };
  };
  const allOf = () => {
    const parts = [single()];
    while (peek() === 'AND') {
      take();
      parts.push(single());
    }
    return parts.length === 1 ? parts[0] : { and: parts };
  };
  const anyOf = () => {
    const parts = [allOf()];
    while (peek() === 'OR') {
      take();
      parts.push(allOf());
    }
    return parts.length === 1 ? parts[0] : { or: parts };
  };
  if (tokens.length === 0) fail();
  const tree = anyOf();
  if (at !== tokens.length) fail();
  return tree;
}

const canChoose = (tree, usable) => {
  if (tree.or) return tree.or.some((part) => canChoose(part, usable));
  if (tree.and) return tree.and.every((part) => canChoose(part, usable));
  return usable(tree);
};

const isAllowed = (leaf) => !leaf.exception && ALLOWED_LICENSES.has(leaf.id);

export function licensesWhoseFullTextIsIn(text) {
  return new Set(Object.entries(SIGNS_OF_FULL_LICENSE_TEXT).filter(([, signs]) => signs.every((sign) => sign.test(text))).map(([id]) => id));
}

export function licenseProblem({ label, license, texts }) {
  if (!license) return `${label}: ライセンスの指定が無い`;
  let tree;
  try {
    tree = parseLicenseExpression(license);
  } catch (error) {
    return `${label}: ${error.message}`;
  }
  if (!canChoose(tree, isAllowed)) return `${label}: 許していないライセンス（${license}）。許すのは ${[...ALLOWED_LICENSES].join(', ')}`;
  const present = new Set(texts.flatMap((text) => [...licensesWhoseFullTextIsIn(text.body)]));
  if (!canChoose(tree, (leaf) => isAllowed(leaf) && present.has(leaf.id))) {
    const found = texts.length === 0 ? 'ライセンスの文が見つからない' : `見つかった文（${texts.map((text) => text.file).join(', ')}）に ${license} を満たす全文が無い`;
    return `${label}: ${found}。確かめた全文を ${SUPPLEMENTS_FOLDER}/ に置く`;
  }
  return null;
}

export const normalizedText = (text) =>
  String(text)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();

const LICENSE_FILE_NAME = /^(licen[cs]e|copying|copyright|notice|unlicense|patents)([-_.][\w.-]*)?$/i;
const SOURCE_CODE_EXTENSION = /\.(rs|c|h|cc|cpp|js|mjs|cjs|ts|py|toml|json|html|S|asm)$/i;
export const isLicenseFileName = (name) => LICENSE_FILE_NAME.test(name) && !SOURCE_CODE_EXTENSION.test(name) && !/\.spdx$/i.test(name);

function licenseFilesIn(folder, { nested }) {
  const names = nested ? readdirSync(folder, { recursive: true }) : readdirSync(folder);
  return names
    .map((name) => String(name).replace(/\\/g, '/'))
    .filter((name) => isLicenseFileName(name.split('/').pop()) && statSync(join(folder, name)).isFile())
    .sort()
    .map((file) => ({ file, body: normalizedText(readFileSync(join(folder, file), 'utf8')) }))
    .filter((text) => text.body.length > 0);
}

const supplementPath = (ecosystem, name, version) => `${ecosystem}/${name.replace(/\//g, '+')}@${version}.txt`;

function readSupplement(relativePath) {
  const path = join(SUPPLEMENTS_FOLDER, relativePath);
  return existsSync(path) ? { file: `${SUPPLEMENTS_FOLDER}/${relativePath}`, body: normalizedText(readFileSync(path, 'utf8')) } : null;
}

const withoutEmail = (person) => person.replace(/\s*<[^>]*>/g, '').trim();
const plainRepository = (url) => (url ? String(url).replace(/^git\+/, '').replace(/\.git$/, '') : null);

const IMPORT_SPECIFIER = /(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g;
const isRelativeOrAbsoluteOrVirtual = (specifier) => specifier.startsWith('.') || specifier.startsWith('/') || specifier.includes(':');

export function packagesImportedBy(source) {
  return [...source.matchAll(IMPORT_SPECIFIER)]
    .map(([, specifier]) => specifier)
    .filter((specifier) => !isRelativeOrAbsoluteOrVirtual(specifier))
    .map((specifier) => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/'));
}

export function npmPackagesShippedInApp(packageLock, roots) {
  const packages = packageLock.packages;
  const resolve = (fromPath, name) => {
    let base = fromPath;
    for (;;) {
      const candidate = `${base ? `${base}/` : ''}node_modules/${name}`;
      if (packages[candidate]) return candidate;
      if (!base) return null;
      const cut = base.lastIndexOf('/node_modules/');
      base = cut === -1 ? '' : base.slice(0, cut);
    }
  };
  const found = new Map();
  const visit = (path, followDependencies) => {
    if (found.has(path)) return;
    const entry = packages[path];
    found.set(path, entry);
    if (!followDependencies) return;
    const optionalPeers = entry.peerDependenciesMeta ?? {};
    const names = [
      ...Object.keys(entry.dependencies ?? {}),
      ...Object.keys(entry.optionalDependencies ?? {}),
      ...Object.keys(entry.peerDependencies ?? {}).filter((name) => !optionalPeers[name]?.optional),
    ];
    for (const name of names) {
      const target = resolve(path, name);
      if (target) visit(target, true);
      else if (!(entry.optionalDependencies ?? {})[name]) throw new Error(`package-lock.json に ${name}（${path} の依存）が無い`);
    }
  };
  const visitRoot = (name, followDependencies) => {
    const path = resolve('', name);
    if (!path) throw new Error(`package-lock.json に ${name} が無い`);
    visit(path, followDependencies);
  };
  for (const name of roots.dependencies) visitRoot(name, true);
  for (const name of roots.bundledFromDevDependencies) visitRoot(name, false);
  return [...found.entries()]
    .map(([path, entry]) => ({ name: entry.name ?? path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length), version: entry.version, license: entry.license ?? null, path }))
    .sort(byNameThenVersion);
}

export function cratesInTree(cargoTreeOutput) {
  return [
    ...new Set(
      cargoTreeOutput
        .split(/\r?\n/)
        .map((line) => line.trim().match(/^(\S+) v(\S+)/))
        .filter(Boolean)
        .map(([, name, version]) => `${name}@${version}`),
    ),
  ].sort();
}

function byNameThenVersion(a, b) {
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  return a.version < b.version ? -1 : a.version > b.version ? 1 : 0;
}

export function componentsCheckProblems(components, lockedVersions) {
  return components
    .filter((component) => component.checkedWith)
    .filter(({ checkedWith }) => lockedVersions[checkedWith.ecosystem]?.get(checkedWith.name) !== checkedWith.version)
    .map(({ name, checkedWith }) => {
      const now = lockedVersions[checkedWith.ecosystem]?.get(checkedWith.name) ?? '無い';
      return `${name}: ${checkedWith.name} が ${checkedWith.version} から ${now} に変わった。同梱物の版とライセンスを確かめ直し、scripts/third-party-licenses.mjs の COMPONENTS_OUTSIDE_PACKAGE_MANAGERS と ${SUPPLEMENTS_FOLDER}/bundled/ を直す`;
    });
}

export function lockedVersionsFrom({ packageLock, cargoLock }) {
  const npm = new Map(
    Object.entries(packageLock.packages)
      .filter(([path]) => /^node_modules\/(@[^/]+\/)?[^/]+$/.test(path))
      .map(([path, entry]) => [path.slice('node_modules/'.length), entry.version]),
  );
  const cargo = new Map();
  for (const block of cargoLock.replace(/\r/g, '').split('[[package]]').slice(1)) {
    const name = block.match(/^name = "([^"]+)"/m)?.[1];
    const version = block.match(/^version = "([^"]+)"/m)?.[1];
    if (name && version) cargo.set(name, cargo.has(name) ? `${cargo.get(name)},${version}` : version);
  }
  return { npm, cargo };
}

export function dependencyFingerprint(inputs) {
  const hash = createHash('sha256');
  for (const [name, text] of Object.entries(inputs).sort(([a], [b]) => (a < b ? -1 : 1))) {
    hash.update(`${name}\n${normalizedText(text)}\n\0`);
  }
  return hash.digest('hex');
}

const FINGERPRINT_LINE = /^依存の指紋（sha256）: ([0-9a-f]{64})$/m;
export const fingerprintIn = (notices) => notices.match(FINGERPRINT_LINE)?.[1] ?? null;

export function staleProblem(committedNotices, fingerprint) {
  if (committedNotices === null) return `${NOTICES_FILE} が無い。${REGENERATE} で作る`;
  if (fingerprintIn(committedNotices) !== fingerprint) return `${NOTICES_FILE} が依存・同梱物・作り方の今の状態と合わない。${REGENERATE} で作り直してコミットする`;
  return null;
}

export function renderNotices({ fingerprint, entries }) {
  const textIds = new Map();
  const texts = [];
  const idOf = (body) => {
    if (!textIds.has(body)) {
      textIds.set(body, `T${textIds.size + 1}`);
      texts.push({ id: textIds.get(body), body, usedBy: [] });
    }
    return textIds.get(body);
  };
  const sections = [];
  for (const [title, group] of [
    ['npm のパッケージ（画面の JavaScript に入るもの）', entries.filter((entry) => entry.ecosystem === 'npm')],
    ['Rust の crate（x86_64-pc-windows-msvc の slide-studio.exe に入るもの）', entries.filter((entry) => entry.ecosystem === 'cargo')],
    ['パッケージの管理の外にある同梱物', entries.filter((entry) => entry.ecosystem === 'bundled')],
  ]) {
    const lines = [`== ${title}（${group.length} 件）==`, ''];
    for (const entry of group) {
      const refs = entry.texts.map((text) => {
        const id = idOf(text.body);
        texts.find((t) => t.id === id).usedBy.push(`${entry.name} ${entry.version}`);
        return `[${id}] ${text.file}`;
      });
      lines.push(`${entry.name} ${entry.version}`);
      lines.push(`  ライセンス: ${entry.license}`);
      lines.push(`  入手先: ${entry.sources.join(' ')}`);
      if (entry.authors.length > 0) lines.push(`  作者: ${entry.authors.join(', ')}`);
      lines.push(`  全文: ${refs.join(' / ')}`);
      lines.push('');
    }
    sections.push(lines.join('\n'));
  }
  const header = [
    'Slide Studio に入っている第三者のソフトウェア',
    '',
    'Slide Studio の Windows 版（インストーラーとアプリ）には、次のソフトウェアが入っている。',
    'それぞれの著作権表示とライセンスの全文を、この後ろの「ライセンスの全文」に載せる（同じ全文は1つにまとめた）。',
    'MPL-2.0 などのソースは、それぞれの「入手先」から入手できる。',
    '',
    `このファイルは scripts/third-party-licenses.mjs が作る（手で直さない）。`,
    `依存の指紋（sha256）: ${fingerprint}`,
    '',
  ].join('\n');
  const fullTexts = ['== ライセンスの全文 ==', '', ...texts.map((text) => `---- [${text.id}] ${text.usedBy.join(', ')} ----\n\n${text.body}\n`)].join('\n');
  return `${header}\n${sections.join('\n')}\n${fullTexts}`;
}

function cargo(args) {
  return execFileSync('cargo', args, { cwd: 'src-tauri', encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] });
}

function readCrates() {
  const tree = cargo(['tree', '--locked', '--target', RUST_TARGET_OF_WINDOWS_INSTALLER, '-e', 'normal', '--prefix', 'none', '--format', '{p}']);
  const metadata = JSON.parse(cargo(['metadata', '--locked', '--format-version', '1', '--filter-platform', RUST_TARGET_OF_WINDOWS_INSTALLER]));
  const root = metadata.packages.find((pkg) => pkg.id === metadata.resolve.root);
  const byKey = new Map(metadata.packages.map((pkg) => [`${pkg.name}@${pkg.version}`, pkg]));
  return cratesInTree(tree)
    .filter((key) => key !== `${root.name}@${root.version}`)
    .map((key) => {
      const pkg = byKey.get(key);
      if (!pkg) throw new Error(`cargo metadata に ${key} が無い`);
      const folder = pkg.manifest_path.replace(/[\\/]Cargo\.toml$/, '');
      return {
        ecosystem: 'cargo',
        name: pkg.name,
        version: pkg.version,
        license: pkg.license,
        sources: [`https://crates.io/crates/${pkg.name}/${pkg.version}`, pkg.repository].filter(Boolean),
        authors: (pkg.authors ?? []).map(withoutEmail).filter(Boolean),
        found: licenseFilesIn(folder, { nested: true }),
      };
    });
}

function readNpmPackages(packageJson, packageLock) {
  return npmPackagesShippedInApp(packageLock, {
    dependencies: Object.keys(packageJson.dependencies ?? {}),
    bundledFromDevDependencies: BUNDLED_FROM_DEV_DEPENDENCIES_BY_BUILD,
  }).map(({ name, version, license, path }) => {
    const manifest = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'));
    if (manifest.version !== version) throw new Error(`node_modules の ${name} が ${manifest.version} で、package-lock.json の ${version} と違う。npm ci をやり直す`);
    const repository = plainRepository(typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url);
    return {
      ecosystem: 'npm',
      name,
      version,
      license,
      sources: [`https://www.npmjs.com/package/${name}/v/${version}`, repository].filter(Boolean),
      authors: [],
      found: licenseFilesIn(path, { nested: false }),
    };
  });
}

function withTextsOrProblem(entry) {
  const supplement = readSupplement(supplementPath(entry.ecosystem, entry.name, entry.version));
  const texts = supplement ? [...entry.found, supplement] : entry.found;
  const label = `${entry.ecosystem} ${entry.name} ${entry.version}`;
  return { entry: { ...entry, texts }, problem: licenseProblem({ label, license: entry.license, texts }) };
}

function supplementFiles() {
  return readdirSync(SUPPLEMENTS_FOLDER, { recursive: true })
    .map((name) => String(name).replace(/\\/g, '/'))
    .filter((name) => name.endsWith('.txt'))
    .sort();
}

export function fingerprintOfRepository() {
  const generator = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));
  const packageLock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  const shippedNpm = npmPackagesShippedInApp(packageLock, {
    dependencies: Object.keys(packageJson.dependencies ?? {}),
    bundledFromDevDependencies: BUNDLED_FROM_DEV_DEPENDENCIES_BY_BUILD,
  })
    .map(({ name, version, license }) => `${name}@${version} ${license}`)
    .join('\n');
  const inputs = {
    generator,
    shippedNpm,
    'Cargo.toml': readFileSync('src-tauri/Cargo.toml', 'utf8'),
    'Cargo.lock': readFileSync('src-tauri/Cargo.lock', 'utf8'),
  };
  for (const name of supplementFiles()) inputs[`supplement ${name}`] = readFileSync(join(SUPPLEMENTS_FOLDER, name), 'utf8');
  return dependencyFingerprint(inputs);
}

const readCommittedNotices = () => (existsSync(NOTICES_FILE) ? readFileSync(NOTICES_FILE, 'utf8').replace(/\r\n/g, '\n') : null);

export function offlineProblems() {
  const packageLock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  const cargoLock = readFileSync('src-tauri/Cargo.lock', 'utf8');
  const committed = readCommittedNotices();
  return [
    ...componentsCheckProblems(COMPONENTS_OUTSIDE_PACKAGE_MANAGERS, lockedVersionsFrom({ packageLock, cargoLock })),
    staleProblem(committed, fingerprintOfRepository()),
  ].filter((problem) => problem !== null);
}

function buildNotices() {
  const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));
  const packageLock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  const cargoLock = readFileSync('src-tauri/Cargo.lock', 'utf8');
  const results = [...readNpmPackages(packageJson, packageLock), ...readCrates()].map(withTextsOrProblem);
  const components = COMPONENTS_OUTSIDE_PACKAGE_MANAGERS.map((component) => {
    const text = readSupplement(component.text);
    const entry = { ecosystem: 'bundled', name: component.name, version: component.version, license: component.license, sources: [component.source], authors: [], texts: text ? [text] : [] };
    return { entry, problem: text ? null : `${component.name}: ${SUPPLEMENTS_FOLDER}/${component.text} が無い` };
  });
  const problems = [
    ...results.map((result) => result.problem),
    ...components.map((result) => result.problem),
    ...componentsCheckProblems(COMPONENTS_OUTSIDE_PACKAGE_MANAGERS, lockedVersionsFrom({ packageLock, cargoLock })),
  ].filter((problem) => problem !== null);
  if (problems.length > 0) return { problems, notices: null };
  const entries = [...results, ...components].map((result) => result.entry);
  return { problems: [], notices: renderNotices({ fingerprint: fingerprintOfRepository(), entries }) };
}

function failWith(problems) {
  console.error('第三者のライセンスの一覧を作れない:');
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}

const runDirectlyByNodeNotImportedByTest = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (runDirectlyByNodeNotImportedByTest) {
  const command = process.argv[2];
  if (command !== 'write' && command !== 'check') failWith([`知らない指示: ${command}（write か check）`]);
  const { problems, notices } = buildNotices();
  if (problems.length > 0) failWith(problems);
  if (command === 'write') {
    writeFileSync(NOTICES_FILE, notices);
    console.log(`${NOTICES_FILE} を作った。`);
  } else {
    const committed = readCommittedNotices();
    if (committed !== notices) failWith([`${NOTICES_FILE} が、今の依存から作ったものと違う。${REGENERATE} で作り直してコミットする`]);
    console.log(`${NOTICES_FILE} は今の依存から作ったものと同じ。`);
  }
}
