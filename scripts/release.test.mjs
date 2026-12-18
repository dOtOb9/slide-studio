import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bundledInstallerName, installerHookProblem, latestJson, licenseListProblem, problemsBeforeBuild, releaseAssetName, signatureProblem } from './release.mjs';
import { NOTICES_FILE, NOTICES_NAME_IN_INSTALL_FOLDER } from './third-party-licenses.mjs';

function minisignKeyPair(keyId = Buffer.from('12345678')) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const rawPublicKey = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url');
  const line = Buffer.concat([Buffer.from('Ed'), keyId, rawPublicKey]).toString('base64');
  const pubkey = Buffer.from(`untrusted comment: minisign public key: X\n${line}\n`).toString('base64');
  const signFile = (file, trustedComment) => {
    const signature = sign(null, createHash('blake2b512').update(file).digest(), privateKey);
    const globalSignature = sign(null, Buffer.concat([signature, Buffer.from(trustedComment)]), privateKey);
    const text = [
      'untrusted comment: signature from tauri secret key',
      Buffer.concat([Buffer.from('ED'), keyId, signature]).toString('base64'),
      `trusted comment: ${trustedComment}`,
      globalSignature.toString('base64'),
      '',
    ].join('\n');
    return Buffer.from(text).toString('base64');
  };
  return { pubkey, signFile };
}

const key = minisignKeyPair();
const INSTALLER = Buffer.from('installer');
const COMMENT = 'timestamp:1700000000\tfile:slide-studio_1.2.3_x64-setup.exe\tversion:1.2.3';

const readyToBuild = () => ({
  tag: 'v1.2.3',
  version: '1.2.3',
  pubkey: key.pubkey,
  signingKeyIsSet: 'true',
  signingPasswordIsSet: 'true',
});

describe('ビルドの前の確かめ', () => {
  it('タグと版がそろい、公開鍵と秘密があれば通る', () => {
    expect(problemsBeforeBuild(readyToBuild())).toEqual([]);
  });

  it('タグの版とアプリの版が違えば断る', () => {
    expect(problemsBeforeBuild({ ...readyToBuild(), tag: 'v1.2.4' }).join()).toContain('v1.2.4');
  });

  it.each(['1.2.3-beta.1', '1.2', undefined])('数字3つでない版（%s）は断る', (version) => {
    expect(problemsBeforeBuild({ ...readyToBuild(), version, tag: `v${version}` })).toHaveLength(1);
  });

  it.each([undefined, '', 'REPLACE_ME', Buffer.from('untrusted comment: x\nAAAA').toString('base64')])('公開鍵が minisign の公開鍵でなければ断る（%s）', (pubkey) => {
    expect(problemsBeforeBuild({ ...readyToBuild(), pubkey }).join()).toContain('pubkey');
  });

  it.each([
    ['signingKeyIsSet', 'TAURI_SIGNING_PRIVATE_KEY'],
    ['signingPasswordIsSet', 'TAURI_SIGNING_PRIVATE_KEY_PASSWORD'],
  ])('秘密が空なら、どの秘密かを書いて断る（%s）', (field, secretName) => {
    const problems = problemsBeforeBuild({ ...readyToBuild(), [field]: 'false' });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`${secretName} が空`);
  });
});

describe('署名の確かめ（アプリの公開鍵で確かめられないものを出すと、利用者が更新できない）', () => {
  const check = (changes) =>
    signatureProblem({ file: INSTALLER, signature: key.signFile(INSTALLER, COMMENT), pubkey: key.pubkey, version: '1.2.3', ...changes });

  it('アプリの公開鍵と対の鍵で、その版として署名したものは通る', () => {
    expect(check({})).toBeNull();
  });

  it('署名に書かれた元のファイル名が、Release に付ける名前と違っても通る（プラグインも版だけを見る）', () => {
    const comment = COMMENT.replace('slide-studio_', 'Slide Studio_');
    expect(check({ signature: key.signFile(INSTALLER, comment) })).toBeNull();
  });

  it('別の鍵で署名したものは断る', () => {
    expect(check({ signature: minisignKeyPair().signFile(INSTALLER, COMMENT) })).not.toBeNull();
    expect(check({ signature: minisignKeyPair(Buffer.from('87654321')).signFile(INSTALLER, COMMENT) })).toContain('対ではない');
  });

  it('署名の後に変わったファイルは断る', () => {
    expect(check({ file: Buffer.from('tampered') })).not.toBeNull();
  });

  it('別の版として署名したもの・版の無い署名は断る（アプリは requireSignedVersion で断る）', () => {
    expect(check({ version: '1.2.4' })).toContain('1.2.4');
    expect(check({ signature: key.signFile(INSTALLER, 'timestamp:1') })).toContain('1.2.3');
  });

  it('書き換えた trusted comment は断る', () => {
    const text = Buffer.from(key.signFile(INSTALLER, COMMENT), 'base64').toString().replace('version:1.2.3', 'version:1.2.4');
    expect(check({ signature: Buffer.from(text).toString('base64'), version: '1.2.4' })).not.toBeNull();
  });
});

describe('インストーラーの台本の確かめ（Tauri の版を上げてテンプレートが変わっても、開いているアプリを黙って終わらせないように）', () => {
  const INCLUDE = '!include "C:\\x\\src-tauri\\installer\\hooks.nsh"';
  const askIfHookWasIncluded = (name) => `  !ifmacrodef ${name}\n    !insertmacro ${name}\n  !endif`;
  const ASK = { install: askIfHookWasIncluded('NSIS_HOOK_PREINSTALL'), uninstall: askIfHookWasIncluded('NSIS_HOOK_PREUNINSTALL') };
  const KILL = '!insertmacro CheckIfAppIsRunning "x"';
  const script = (install, uninstall) => [INCLUDE, ...install, ...uninstall].join('\n');

  it('入れるときも消すときも、hook が強制終了より前にあれば通る', () => {
    expect(installerHookProblem(script([ASK.install, KILL], [ASK.uninstall, KILL]))).toBeNull();
  });

  it.each([
    ['hook を読み込んでいない（テンプレートには、読み込んだときだけ使う行がいつもある）', script([ASK.install, KILL], [ASK.uninstall, KILL]).replace(INCLUDE, '')],
    ['hook を使う行が無い', script([KILL], [KILL])],
    ['入れるときの hook が後', script([KILL, ASK.install], [ASK.uninstall, KILL])],
    ['消すときの hook が後', script([ASK.install, KILL], [KILL, ASK.uninstall])],
    ['強制終了の場所が変わった', script([ASK.install], [ASK.uninstall])],
  ])('%s なら断る', (_, text) => {
    expect(installerHookProblem(text)).toContain('hook');
  });
});

it('Release に付ける名前は、Tauri が作る名前と違い、GitHub が置き換えない文字だけにする（置き換わると latest.json の URL と食い違い、更新が届かない）', () => {
  expect(bundledInstallerName('Slide Studio', '1.2.3')).toBe('Slide Studio_1.2.3_x64-setup.exe');
  expect(releaseAssetName('1.2.3')).toBe('slide-studio_1.2.3_x64-setup.exe');
  expect(releaseAssetName('1.2.3')).toMatch(/^[A-Za-z0-9._-]+$/);
});

it('latest.json は、そのタグの Release に付けるインストーラーを指す', () => {
  expect(latestJson({ version: '1.2.3', signature: 'SIG' })).toEqual({
    version: '1.2.3',
    platforms: {
      'windows-x86_64': {
        signature: 'SIG',
        url: 'https://github.com/dOtOb9/slide-studio/releases/download/v1.2.3/slide-studio_1.2.3_x64-setup.exe',
      },
    },
  });
});

describe('インストーラーの台本の確かめ（第三者のライセンスの一覧をインストール先に置く）', () => {
  const COPY_IN_TAURI_TEMPLATE = '  ; Copy resources\n    CreateDirectory "$INSTDIR\\"\n    File /a "/oname=THIRD-PARTY-LICENSES.txt" "D:\\a\\slide-studio\\slide-studio\\src-tauri\\THIRD-PARTY-LICENSES.txt"\n';

  it('src-tauri の一覧を、インストール先の直下に同じ名前で置く台本は通る', () => {
    expect(licenseListProblem(COPY_IN_TAURI_TEMPLATE)).toBeNull();
  });

  it('一覧を置かない台本・別の場所のファイルを置く台本は断る', () => {
    expect(licenseListProblem('  ; Copy resources\n')).toContain('THIRD-PARTY-LICENSES.txt');
    expect(licenseListProblem(COPY_IN_TAURI_TEMPLATE.replace('src-tauri\\THIRD', 'dist\\THIRD'))).not.toBeNull();
    expect(licenseListProblem(COPY_IN_TAURI_TEMPLATE.replace('/oname=THIRD', '/oname=docs\\THIRD'))).not.toBeNull();
  });
});

describe('第三者のライセンスの一覧をインストーラーに入れる設定', () => {
  it('tauri.conf.json の resources で、一覧をインストール先のフォルダの直下に置く', () => {
    const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
    const fileInsideSrcTauri = NOTICES_FILE.replace(/^src-tauri\//, '');
    expect(config.bundle.resources).toEqual({ [fileInsideSrcTauri]: NOTICES_NAME_IN_INSTALL_FOLDER });
  });
});
