import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BUNDLED_FROM_DEV_DEPENDENCIES_BY_BUILD,
  COMPONENTS_OUTSIDE_PACKAGE_MANAGERS,
  componentsCheckProblems,
  cratesInTree,
  dependencyFingerprint,
  fingerprintIn,
  isLicenseFileName,
  licenseProblem,
  licensesWhoseFullTextIsIn,
  lockedVersionsFrom,
  npmPackagesShippedInApp,
  offlineProblems,
  packagesImportedBy,
  parseLicenseExpression,
  renderNotices,
  staleProblem,
} from './third-party-licenses.mjs';

const MIT = (holder) => `MIT License\n\nCopyright (c) ${holder}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy`;
const APACHE = 'Apache License\nVersion 2.0, January 2004\n\nTERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION';
const ISC = 'Copyright (c) X\n\nPermission to use, copy, modify, and/or distribute this software for any purpose';
const text = (body, file = 'LICENSE') => ({ file, body });

describe('ライセンスの式を読む', () => {
  it('OR・AND・括弧・WITH を読む', () => {
    expect(parseLicenseExpression('(MIT OR Apache-2.0) AND Unicode-3.0')).toEqual({
      and: [{ or: [{ id: 'MIT' }, { id: 'Apache-2.0' }] }, { id: 'Unicode-3.0' }],
    });
    expect(parseLicenseExpression('Apache-2.0 WITH LLVM-exception')).toEqual({ id: 'Apache-2.0', exception: 'LLVM-exception' });
  });

  it('古い書き方の「/」は OR として読む', () => {
    expect(parseLicenseExpression('MIT/Apache-2.0')).toEqual({ or: [{ id: 'MIT' }, { id: 'Apache-2.0' }] });
  });

  it.each(['', 'MIT OR', '(MIT', 'MIT Apache-2.0'])('読めない式（%s）は例外にする', (expression) => {
    expect(() => parseLicenseExpression(expression)).toThrow();
  });
});

describe('ライセンスの文の見分け', () => {
  it('全文の決まった言い回しから、どのライセンスの全文かを見分ける', () => {
    expect([...licensesWhoseFullTextIsIn(MIT('A'))]).toEqual(['MIT']);
    expect([...licensesWhoseFullTextIsIn(APACHE)]).toEqual(['Apache-2.0']);
    expect([...licensesWhoseFullTextIsIn(ISC)]).toEqual(['ISC']);
  });

  it('名前を挙げただけの文（README や LICENSE.spdx の宣言）は全文と数えない', () => {
    expect(licensesWhoseFullTextIsIn('Licensed under the MIT license or Apache License, Version 2.0').size).toBe(0);
  });

  it('LICENSE・COPYING・NOTICE などの名前のファイルを拾い、ソースのファイルと SPDX の宣言は拾わない', () => {
    for (const name of ['LICENSE', 'LICENSE-MIT', 'license-apache-2.0', 'LICENSE_MIT', 'COPYING', 'NOTICE', 'LICENSE.txt', 'LICENSE-THIRD-PARTY', 'UNLICENSE']) {
      expect(isLicenseFileName(name), name).toBe(true);
    }
    for (const name of ['license.rs', 'LicenseProtection', 'LICENSE.spdx', 'README.md', '.license_template', 'licenses.js']) {
      expect(isLicenseFileName(name), name).toBe(false);
    }
  });
});

describe('部品ごとの判定（黙って飛ばさない）', () => {
  const check = (license, texts) => licenseProblem({ label: 'cargo x 1.0.0', license, texts });

  it('選べるライセンスの全文があれば通る', () => {
    expect(check('MIT OR Apache-2.0', [text(MIT('A'), 'LICENSE-MIT')])).toBeNull();
    expect(check('Apache-2.0 AND ISC', [text(APACHE), text(ISC, 'LICENSE-other')])).toBeNull();
  });

  it('ライセンスの文が見つからなければ、部品の名前を出して断る', () => {
    const problem = check('MIT', []);
    expect(problem).toContain('cargo x 1.0.0');
    expect(problem).toContain('見つからない');
  });

  it('AND の片方の全文しか無ければ断る', () => {
    expect(check('Apache-2.0 AND ISC', [text(APACHE)])).toContain('満たす全文が無い');
  });

  it('許していないライセンスは、全文があっても断る', () => {
    const gpl = 'GNU GENERAL PUBLIC LICENSE Version 3';
    expect(check('GPL-3.0-only', [text(gpl)])).toContain('許していないライセンス');
    expect(check('GPL-3.0-only OR LGPL-2.1', [text(gpl)])).toContain('許していないライセンス');
  });

  it('許しているものを選べる OR なら、許していない方があっても通る', () => {
    expect(check('GPL-3.0-only OR MIT', [text(MIT('A'))])).toBeNull();
  });

  it('WITH の付いたライセンスは、例外ごと許していないので断る', () => {
    expect(check('Apache-2.0 WITH LLVM-exception', [text(APACHE)])).toContain('許していないライセンス');
  });

  it('ライセンスの指定が無いものと、読めない式は断る', () => {
    expect(check(null, [text(MIT('A'))])).toContain('指定が無い');
    expect(check('MIT OR', [text(MIT('A'))])).toContain('読めない');
  });
});

describe('npm の本番の依存（package-lock.json から）', () => {
  const lock = {
    packages: {
      '': { dependencies: { app: '1' } },
      'node_modules/app': { version: '1.0.0', license: 'MIT', dependencies: { lib: '^2' }, peerDependencies: { react: '*', types: '*' }, peerDependenciesMeta: { types: { optional: true } } },
      'node_modules/lib': { version: '2.0.0', license: 'ISC' },
      'node_modules/app/node_modules/lib': { version: '3.0.0', license: 'MIT' },
      'node_modules/react': { version: '19.0.0', license: 'MIT' },
      'node_modules/types': { version: '1.0.0', license: 'MIT' },
      'node_modules/tool': { version: '6.0.0', license: 'MIT', dependencies: { heavy: '1' }, dev: true },
      'node_modules/heavy': { version: '1.0.0', license: 'MIT', dev: true },
    },
  };
  const shipped = () =>
    npmPackagesShippedInApp(lock, { dependencies: ['app'], bundledFromDevDependencies: ['tool'] }).map((pkg) => `${pkg.name}@${pkg.version}`);

  it('推移的な依存を、入れ子の node_modules から先に探してたどる', () => {
    expect(shipped()).toContain('lib@3.0.0');
    expect(shipped()).not.toContain('lib@2.0.0');
  });

  it('省ける peer はたどらず、省けない peer はたどる', () => {
    expect(shipped()).toContain('react@19.0.0');
    expect(shipped()).not.toContain('types@1.0.0');
  });

  it('ビルドの道具が出力に入れるもの（vite）は、その部品だけを入れ、その依存はたどらない', () => {
    expect(shipped()).toContain('tool@6.0.0');
    expect(shipped()).not.toContain('heavy@1.0.0');
  });

  it('package-lock.json に無い依存は、黙って飛ばさずに例外にする', () => {
    const broken = { packages: { ...lock.packages, 'node_modules/lib': undefined, 'node_modules/app/node_modules/lib': undefined } };
    expect(() => npmPackagesShippedInApp(broken, { dependencies: ['app'], bundledFromDevDependencies: [] })).toThrow('lib');
  });
});

describe('Rust の依存（cargo tree の出力から）', () => {
  it('名前と版を重ねずに取り出し、(*) や (proc-macro) の印は無視する', () => {
    const output = 'slide-studio v0.0.0 (C:\\x\\src-tauri)\nserde v1.0.0\nserde_derive v1.0.0 (proc-macro)\nserde v1.0.0 (*)\n\n';
    expect(cratesInTree(output)).toEqual(['serde@1.0.0', 'serde_derive@1.0.0', 'slide-studio@0.0.0']);
  });
});

describe('一覧の中身', () => {
  const entry = (name, body) => ({ ecosystem: 'cargo', name, version: '1.0.0', license: 'MIT', sources: [`https://crates.io/crates/${name}/1.0.0`], authors: [], texts: [text(body)] });

  it('同じ全文は1つにまとめ、著作権者の違う全文は別々に残す', () => {
    const notices = renderNotices({ fingerprint: 'f', entries: [entry('a', MIT('Alice')), entry('b', MIT('Alice')), entry('c', MIT('Carol'))] });
    expect(notices.match(/Copyright \(c\) Alice/g)).toHaveLength(1);
    expect(notices).toContain('Copyright (c) Carol');
    expect(notices).toContain('---- [T1] a 1.0.0, b 1.0.0 ----');
  });

  it('名前・版・ライセンス・入手先を載せる', () => {
    const notices = renderNotices({ fingerprint: 'f', entries: [entry('a', MIT('Alice'))] });
    expect(notices).toContain('a 1.0.0\n  ライセンス: MIT\n  入手先: https://crates.io/crates/a/1.0.0\n');
  });

  it('同じ入力からは同じ中身ができ、指紋を読み戻せる', () => {
    const input = { fingerprint: 'a'.repeat(64), entries: [entry('a', MIT('Alice'))] };
    expect(renderNotices(input)).toBe(renderNotices(input));
    expect(fingerprintIn(renderNotices(input))).toBe('a'.repeat(64));
  });

  it('指紋は入力の並べ方にも改行の種類にもよらない', () => {
    expect(dependencyFingerprint({ a: 'x\r\ny', b: 'z' })).toBe(dependencyFingerprint({ b: 'z', a: 'x\ny' }));
    expect(dependencyFingerprint({ a: 'x' })).not.toBe(dependencyFingerprint({ a: 'y' }));
  });
});

describe('作り直し忘れ（Rust も通信も使わずに確かめる）', () => {
  it('一覧が無い・指紋が違うときは、作り直すコマンドを書いて断る', () => {
    expect(staleProblem(null, 'f')).toContain('npm run licenses');
    expect(staleProblem('依存の指紋（sha256）: ' + 'a'.repeat(64), 'b'.repeat(64))).toContain('npm run licenses');
    expect(staleProblem('依存の指紋（sha256）: ' + 'a'.repeat(64), 'a'.repeat(64))).toBeNull();
  });

  it('同梱物を確かめたときの道具の版が変わったら、確かめ直すように断る', () => {
    const locked = { npm: new Map([['@tauri-apps/cli', '2.13.0']]), cargo: new Map([['webview2-com-sys', '0.39.1']]) };
    const problems = componentsCheckProblems(COMPONENTS_OUTSIDE_PACKAGE_MANAGERS, locked);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.every((problem) => problem.includes('@tauri-apps/cli が 2.12.6 から 2.13.0'))).toBe(true);
  });

  it('Cargo.lock に同じ名前の crate が2つの版であれば、どちらとも一致しないので断る', () => {
    const locked = lockedVersionsFrom({ packageLock: { packages: {} }, cargoLock: '[[package]]\nname = "a"\nversion = "1.0.0"\n\n[[package]]\nname = "a"\nversion = "2.0.0"\n' });
    expect(locked.cargo.get('a')).toBe('1.0.0,2.0.0');
  });

  it('コミットした一覧は、今の package-lock.json・Cargo.toml・Cargo.lock・補った全文・作り方と合っている', () => {
    expect(offlineProblems()).toEqual([]);
  });
});

describe('画面のコードが使う部品が、一覧に載る部品に入っているか', () => {
  it('import の文字から部品の名前を取り出し、相対・絶対・virtual: や node: のものは除く', () => {
    const source = [
      "import React from 'react';",
      "import { createRoot } from 'react-dom/client';",
      "import type { Window } from '@tauri-apps/api/window';",
      "export { x } from 'zustand/vanilla';",
      "import './index.css';",
      "import player from './player.js?raw';",
      "import x from '/src/a';",
      "import y from 'virtual:z';",
      "const lazy = import('lucide-react');",
    ].join('\n');
    expect(packagesImportedBy(source)).toEqual(['react', 'react-dom', '@tauri-apps/api', 'zustand', 'lucide-react']);
  });

  it('src のテスト以外のコードが import する部品は、dependencies か BUNDLED_FROM_DEV_DEPENDENCIES_BY_BUILD にある（devDependencies の部品は一覧に載らないため）', () => {
    const shippedSources = readdirSync('src', { recursive: true })
      .map((name) => String(name).replace(/\\/g, '/'))
      .filter((name) => /\.(ts|tsx|js|mjs|jsx)$/.test(name) && !/\.test\.[jt]sx?$/.test(name) && !name.endsWith('.d.ts'));
    const listed = new Set([...Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies), ...BUNDLED_FROM_DEV_DEPENDENCIES_BY_BUILD]);
    const unlisted = shippedSources.flatMap((name) => packagesImportedBy(readFileSync(join('src', name), 'utf8')).filter((pkg) => !listed.has(pkg)).map((pkg) => `src/${name}: ${pkg}`));
    expect(shippedSources.length).toBeGreaterThan(50);
    expect(unlisted).toEqual([]);
  });
});
