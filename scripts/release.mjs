import { createHash, createPublicKey, verify } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const RELEASE_DOWNLOADS = 'https://github.com/dOtOb9/slide-studio/releases/download';
const GENERATED_INSTALLER_SCRIPT = 'src-tauri/target/release/nsis/x64/installer.nsi';
const HOOK_THEN_FORCED_CLOSE_WHEN_INSTALLING_THEN_WHEN_UNINSTALLING = [
  'NSIS_HOOK_PREINSTALL',
  'CheckIfAppIsRunning',
  'NSIS_HOOK_PREUNINSTALL',
  'CheckIfAppIsRunning',
];
const BUNDLE_FOLDER = 'src-tauri/target/release/bundle/nsis';
const RELEASE_ASSETS_FOLDER = 'src-tauri/target/release/release-assets';
const THREE_NUMBERS = /^\d+\.\d+\.\d+$/;
const ALGORITHM_BYTES = 2;
const KEY_ID_BYTES = 8;
const ED25519_KEY_BYTES = 32;
const ED25519_SIGNATURE_BYTES = 64;
const SIGNATURE_OF_BLAKE2B_HASH = 'ED';
const TRUSTED_COMMENT_PREFIX = 'trusted comment: ';

const linesInsideBase64 = (text) => Buffer.from(String(text ?? ''), 'base64').toString('utf8').split(/\r?\n/);

function parsePublicKey(pubkey) {
  const bytes = Buffer.from(linesInsideBase64(pubkey)[1] ?? '', 'base64');
  if (bytes.length !== ALGORITHM_BYTES + KEY_ID_BYTES + ED25519_KEY_BYTES) return null;
  const rawKey = bytes.subarray(ALGORITHM_BYTES + KEY_ID_BYTES);
  return {
    keyId: bytes.subarray(ALGORITHM_BYTES, ALGORITHM_BYTES + KEY_ID_BYTES),
    key: createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: rawKey.toString('base64url') } }),
  };
}

export function problemsBeforeBuild({ tag, version, pubkey, signingKeyIsSet, signingPasswordIsSet }) {
  const problems = [];
  if (!THREE_NUMBERS.test(String(version))) problems.push(`package.json の version は「1.2.3」の形にする: ${version}`);
  else if (tag !== `v${version}`) problems.push(`タグ ${tag} と package.json の version ${version} が違う（タグは v${version}）`);
  if (!parsePublicKey(pubkey)) problems.push('tauri.conf.json の plugins.updater.pubkey が更新用の公開鍵ではない');
  if (signingKeyIsSet !== 'true') problems.push('GitHub の秘密 TAURI_SIGNING_PRIVATE_KEY が空なので、署名できない');
  if (signingPasswordIsSet !== 'true') problems.push('GitHub の秘密 TAURI_SIGNING_PRIVATE_KEY_PASSWORD が空なので、署名できない');
  return problems;
}

export function signatureProblem({ file, signature, pubkey, version }) {
  const publicKey = parsePublicKey(pubkey);
  const [, signatureLine = '', commentLine = '', globalSignatureLine = ''] = linesInsideBase64(signature);
  const bytes = Buffer.from(signatureLine, 'base64');
  const keyId = bytes.subarray(ALGORITHM_BYTES, ALGORITHM_BYTES + KEY_ID_BYTES);
  const fileSignature = bytes.subarray(ALGORITHM_BYTES + KEY_ID_BYTES);
  const readable =
    publicKey &&
    bytes.subarray(0, ALGORITHM_BYTES).toString() === SIGNATURE_OF_BLAKE2B_HASH &&
    fileSignature.length === ED25519_SIGNATURE_BYTES &&
    commentLine.startsWith(TRUSTED_COMMENT_PREFIX);
  if (!readable) return '署名か公開鍵を読めない';
  if (!keyId.equals(publicKey.keyId)) return '署名した鍵が、tauri.conf.json の公開鍵と対ではない';

  const trustedComment = commentLine.slice(TRUSTED_COMMENT_PREFIX.length);
  const hash = createHash('blake2b512').update(file).digest();
  const signedComment = Buffer.concat([fileSignature, Buffer.from(trustedComment)]);
  const genuine =
    verify(null, hash, publicKey.key, fileSignature) &&
    verify(null, signedComment, publicKey.key, Buffer.from(globalSignatureLine, 'base64'));
  if (!genuine) return '署名を tauri.conf.json の公開鍵で確かめられない';
  if (!trustedComment.split('\t').includes(`version:${version}`)) return `署名に版 ${version} が入っていない`;
  return null;
}

const INCLUDES_OUR_HOOKS = /^\s*!include ".*[\\/]installer[\\/]hooks\.nsh"\s*$/m;

export function installerHookProblem(installerScript) {
  if (!INCLUDES_OUR_HOOKS.test(installerScript)) return 'インストーラーの台本が hook（installer/hooks.nsh）を読み込んでいない（開いているアプリを黙って終わらせるおそれ）';
  const order = [...installerScript.matchAll(/!insertmacro (NSIS_HOOK_PREINSTALL|NSIS_HOOK_PREUNINSTALL|CheckIfAppIsRunning)\b/g)].map((m) => m[1]);
  if (order.join() === HOOK_THEN_FORCED_CLOSE_WHEN_INSTALLING_THEN_WHEN_UNINSTALLING.join()) return null;
  return `インストーラーの台本で、hook が強制終了より前に走らない（開いているアプリを黙って終わらせるおそれ）: ${order.join(' → ')}`;
}

const COPIES_LICENSE_LIST_FROM_SRC_TAURI_INTO_INSTALL_FOLDER = /^\s*File \/a "\/oname=THIRD-PARTY-LICENSES\.txt" ".*[\\/]src-tauri[\\/]THIRD-PARTY-LICENSES\.txt"\s*$/m;

export function licenseListProblem(installerScript) {
  if (COPIES_LICENSE_LIST_FROM_SRC_TAURI_INTO_INSTALL_FOLDER.test(installerScript)) return null;
  return 'インストーラーの台本が、第三者のライセンスの一覧（src-tauri/THIRD-PARTY-LICENSES.txt）をインストール先に置いていない';
}

export const bundledInstallerName = (productName, version) => `${productName}_${version}_x64-setup.exe`;
export const releaseAssetName = (version) => `slide-studio_${version}_x64-setup.exe`;

export function latestJson({ version, signature }) {
  return {
    version,
    platforms: {
      'windows-x86_64': { signature, url: `${RELEASE_DOWNLOADS}/v${version}/${releaseAssetName(version)}` },
    },
  };
}

function failWith(problems) {
  console.error('リリースできない:');
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const readVersion = () => readJson('package.json').version;
const readTauriConfig = () => readJson('src-tauri/tauri.conf.json');
const readPubkey = () => readTauriConfig().plugins?.updater?.pubkey;

function checkBeforeBuild() {
  const problems = problemsBeforeBuild({
    tag: process.env.RELEASE_TAG,
    version: readVersion(),
    pubkey: readPubkey(),
    signingKeyIsSet: process.env.SIGNING_KEY_IS_SET,
    signingPasswordIsSet: process.env.SIGNING_PASSWORD_IS_SET,
  });
  if (problems.length > 0) failWith(problems);
  console.log(`版 ${readVersion()} をリリースできる。`);
}

function writeReleaseAssets(pubkey = readPubkey()) {
  const version = readVersion();
  const installer = `${BUNDLE_FOLDER}/${bundledInstallerName(readTauriConfig().productName, version)}`;
  const signature = readFileSync(`${installer}.sig`, 'utf8').trim();
  const problems = [
    signatureProblem({ file: readFileSync(installer), signature, pubkey, version }),
    installerHookProblem(readFileSync(GENERATED_INSTALLER_SCRIPT, 'utf8')),
    licenseListProblem(readFileSync(GENERATED_INSTALLER_SCRIPT, 'utf8')),
  ].filter((problem) => problem !== null);
  if (problems.length > 0) failWith(problems);
  const asset = `${RELEASE_ASSETS_FOLDER}/${releaseAssetName(version)}`;
  mkdirSync(RELEASE_ASSETS_FOLDER, { recursive: true });
  copyFileSync(installer, asset);
  copyFileSync(`${installer}.sig`, `${asset}.sig`);
  writeFileSync(`${RELEASE_ASSETS_FOLDER}/latest.json`, `${JSON.stringify(latestJson({ version, signature }), null, 2)}\n`);
  console.log(`署名とインストーラーの台本を確かめて Release に付けるファイルを ${RELEASE_ASSETS_FOLDER} に置いた（版 ${version}）。`);
}

const runDirectlyByNodeNotImportedByTest = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (runDirectlyByNodeNotImportedByTest) {
  const [command, pubkeyForLocalTrial] = process.argv.slice(2);
  if (command === 'check') checkBeforeBuild();
  else if (command === 'latest-json') writeReleaseAssets(pubkeyForLocalTrial);
  else failWith([`知らない指示: ${command}（check か latest-json）`]);
}
