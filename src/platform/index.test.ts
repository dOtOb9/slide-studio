import { afterEach, describe, expect, it, vi } from 'vitest';
import { emit } from '@tauri-apps/api/event';
import { clearMocks, mockIPC, mockWindows } from '@tauri-apps/api/mocks';
import packageJson from '../../package.json';

type GlobalWithTauriFlag = typeof globalThis & { isTauri?: boolean };

const capabilityFiles = import.meta.glob<string>('/src-tauri/capabilities/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const tauriConfigs = import.meta.glob<string>('/src-tauri/*.conf.json', { query: '?raw', import: 'default', eager: true });

const COMMAND_ALLOWED_BY_EACH_PERMISSION: Record<string, string> = {
  'core:event:allow-listen': 'plugin:event|listen',
  'core:event:allow-unlisten': 'plugin:event|unlisten',
  'core:window:allow-set-title': 'plugin:window|set_title',
  'core:window:allow-destroy': 'plugin:window|destroy',
  'core:window:allow-show': 'plugin:window|show',
  'dialog:allow-open': 'plugin:dialog|open',
  'dialog:allow-save': 'plugin:dialog|save',
  'dialog:allow-message': 'plugin:dialog|message',
  'fs:allow-read-text-file': 'plugin:fs|read_text_file',
  'fs:allow-write-text-file': 'plugin:fs|write_text_file',
  'fs:allow-stat': 'plugin:fs|stat',
  'fs:allow-read-file': 'plugin:fs|read_file',
  'fs:allow-write-file': 'plugin:fs|write_file',
  'fs:allow-mkdir': 'plugin:fs|mkdir',
  'fs:allow-exists': 'plugin:fs|exists',
  'updater:allow-check': 'plugin:updater|check',
  'updater:allow-download': 'plugin:updater|download',
  'updater:allow-install': 'plugin:updater|install',
  'allow-allow-images-folder-next-to': 'allow_images_folder_next_to',
};

const PNG_BYTES = [0x89, 0x50, 0x4e, 0x47, 1, 2, 3];

const UPDATE_RID = 7;
const DOWNLOADED_BYTES_RID = 8;

function answerLikeTheRustSideForAFolderWithDeckAndOneImage(cmd: string): unknown {
  if (cmd === 'plugin:updater|check') return { rid: UPDATE_RID, currentVersion: '1.1.0', version: '1.2.0', rawJson: {} };
  if (cmd === 'plugin:updater|download') return DOWNLOADED_BYTES_RID;
  if (cmd === 'plugin:updater|install') throw new Error('Access is denied');
  if (cmd === 'plugin:dialog|open') return 'C:\\tmp\\slide-studio-tauri-test\\a\\deck.html';
  if (cmd === 'plugin:dialog|save') return 'C:\\tmp\\slide-studio-tauri-test\\a\\deck-slideshow.html';
  if (cmd === 'plugin:fs|read_text_file') return [...new TextEncoder().encode('<html></html>')];
  if (cmd === 'plugin:fs|stat') return { isFile: true, isDirectory: false, isSymlink: false, size: PNG_BYTES.length, mtime: null, atime: null, birthtime: null, readonly: false };
  if (cmd === 'plugin:fs|read_file') return PNG_BYTES;
  if (cmd === 'plugin:fs|exists') return true;
  return null;
}

const COMMAND_THIS_TEST_SENDS_IN_PLACE_OF_THE_RUST_SIDE = 'plugin:event|emit';

type TauriInternalsInvoke = (cmd: string, args?: unknown, options?: unknown) => Promise<unknown>;
type WindowWithTauriInternals = typeof window & { __TAURI_INTERNALS__: { invoke: TauriInternalsInvoke } };

function recordEveryCommandIncludingEventsTheMockAnswersItself(sentCommands: Set<string>) {
  const internals = (window as WindowWithTauriInternals).__TAURI_INTERNALS__;
  const answer = internals.invoke;
  internals.invoke = (cmd, args, options) => {
    if (cmd !== COMMAND_THIS_TEST_SENDS_IN_PLACE_OF_THE_RUST_SIDE) sentCommands.add(cmd);
    return answer(cmd, args, options);
  };
}

async function loadPlatformFresh() {
  vi.resetModules();
  return (await import('./index')).platform;
}

function startTauriMock(sentCommands = new Set<string>(), answer: (cmd: string) => unknown = () => null) {
  const calls: { cmd: string; args: unknown }[] = [];
  (globalThis as GlobalWithTauriFlag).isTauri = true;
  mockWindows('main');
  mockIPC(
    (cmd, args) => {
      calls.push({ cmd, args });
      return answer(cmd);
    },
    { shouldMockEvents: true },
  );
  recordEveryCommandIncludingEventsTheMockAnswersItself(sentCommands);
  return calls;
}

const stopGuardsBeforeClearingMocks: (() => void)[] = [];

const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(async () => {
  stopGuardsBeforeClearingMocks.splice(0).forEach((stop) => stop());
  await flushPromises();
  delete (globalThis as GlobalWithTauriFlag).isTauri;
  clearMocks();
  vi.restoreAllMocks();
  document.title = '';
});

describe('起動時に platform を1回だけ選ぶ', () => {
  it('Tauri の中でなければブラウザ版', async () => {
    expect((await loadPlatformFresh()).kind).toBe('browser');
  });

  it('Tauri の中ならデスクトップ版', async () => {
    startTauriMock();
    expect((await loadPlatformFresh()).kind).toBe('desktop');
  });
});

describe('タイトルに出す版（版を書く場所は package.json だけ）', () => {
  it('デスクトップ版は package.json の version を出す', async () => {
    startTauriMock();
    expect((await loadPlatformFresh()).appNameInTitle).toBe(`Slide Studio ${packageJson.version}`);
  });

  it('Tauri もアプリの版を package.json から読む（タイトルの版とインストールした版が同じ出どころ）', () => {
    const versions = Object.values(tauriConfigs).map((text) => (JSON.parse(text) as { version?: string }).version);
    expect(versions.filter((version) => version !== undefined)).toEqual(['../package.json']);
  });

  it('ブラウザ版は版を出さない（タブのタイトルは今までどおり）', async () => {
    expect((await loadPlatformFresh()).appNameInTitle).toBe('Slide Studio');
  });
});

describe('デスクトップ版が本物の @tauri-apps/api から送るコマンド（Tauri の mocks で確かめる）', () => {
  it('タイトルは今のウィンドウの set_title で変える', async () => {
    const calls = startTauriMock();
    (await loadPlatformFresh()).showWindowTitle('● deck.html - Slide Studio');
    await flushPromises();
    expect(calls).toContainEqual({
      cmd: 'plugin:window|set_title',
      args: { label: 'main', value: '● deck.html - Slide Studio' },
    });
  });

  it('閉じる要求で、変更が無ければ destroy で閉じ、変更があれば dialog で確かめて、キャンセルなら destroy せず OK なら destroy する', async () => {
    let answerToQuestion: string | null = 'キャンセル';
    const calls = startTauriMock(new Set<string>(), (cmd) => (cmd === 'plugin:dialog|message' ? answerToQuestion : null));
    const platform = await loadPlatformFresh();
    let unsaved = false;
    stopGuardsBeforeClearingMocks.push(platform.guardCloseWhileUnsaved(() => unsaved));
    await flushPromises();
    const destroyCalls = () => calls.filter((c) => c.cmd === 'plugin:window|destroy');

    await emit('tauri://close-requested');
    await flushPromises();
    expect(destroyCalls()).toHaveLength(1);

    unsaved = true;
    await emit('tauri://close-requested');
    await flushPromises();
    expect(destroyCalls()).toHaveLength(1);
    expect(calls).toContainEqual({
      cmd: 'plugin:dialog|message',
      args: expect.objectContaining({ message: '保存していない変更があります。破棄して閉じますか？' }),
    });

    answerToQuestion = 'OK';
    await emit('tauri://close-requested');
    await flushPromises();
    expect(destroyCalls()).toHaveLength(2);
  });
});

describe('デスクトップ版に渡す権限は、platform が送るコマンドの分だけ（src-tauri/capabilities。audit-1 #1）', () => {
  it('capability は1つで、main ウィンドウに、表の権限だけを許す（core:default も、fs のまとめた権限やスコープの書き込みも付けない）', () => {
    const capabilities = Object.values(capabilityFiles).map((text) => JSON.parse(text) as { windows: string[]; permissions: string[] });
    expect(capabilities).toHaveLength(1);
    expect(capabilities[0].windows).toEqual(['main']);
    expect([...capabilities[0].permissions].sort()).toEqual(Object.keys(COMMAND_ALLOWED_BY_EACH_PERMISSION).sort());
  });

  it('タイトル・閉じる前の確認・閉じる・開く・images/ を読む・画像つきで保存・書き出し・確かめる・知らせる・更新（インストーラーを起動できないときを含む）、で platform が送るコマンドは、権限が許すコマンドとちょうど同じ', async () => {
    const sentCommands = new Set<string>();
    startTauriMock(sentCommands, answerLikeTheRustSideForAFolderWithDeckAndOneImage);
    const platform = await loadPlatformFresh();
    platform.showWindowTitle('deck.html - Slide Studio');
    const stop = platform.guardCloseWhileUnsaved(() => false);
    await flushPromises();
    await emit('tauri://close-requested');
    await flushPromises();
    stop();
    await flushPromises();
    expect(await platform.ask('続けますか？')).toBe(false);
    await platform.tell('できませんでした');
    const opened = await platform.files.openFile();
    expect(opened?.name).toBe('deck.html');
    const read = await platform.files.readImageFiles(['images/aaaa.png']);
    expect(read.problems).toEqual([]);
    const pngBlob = new Blob([new Uint8Array(PNG_BYTES)], { type: 'image/png' });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await platform.files.saveFile('deck.html', false, { 'images/bbbb.png': pngBlob }, async () => '<html></html>', async () => true);
    await platform.files.saveExportedFile('deck-slideshow.html', { description: '発表用 HTML', mimeType: 'text/html', extension: 'html' }, async () => new Blob(['x']));
    const update = await platform.checkForUpdate();
    await update!.download(() => {});
    await expect(update!.installAndRestart()).rejects.toThrow('Access is denied');
    expect([...sentCommands].sort()).toEqual(Object.values(COMMAND_ALLOWED_BY_EACH_PERMISSION).sort());
  });

  it('更新の確かめ・ダウンロード・インストールでは、行き先や通信の仕方（target・proxy・headers）を指定しない', async () => {
    const calls = startTauriMock(new Set<string>(), answerLikeTheRustSideForAFolderWithDeckAndOneImage);
    const update = await (await loadPlatformFresh()).checkForUpdate();
    await update!.download(() => {});
    await update!.installAndRestart().catch(() => {});
    const argsOf = (cmd: string) => calls.find((c) => c.cmd === cmd)?.args;
    expect(argsOf('plugin:updater|check')).toEqual({ timeout: 15_000, headers: undefined });
    expect(argsOf('plugin:updater|download')).toEqual({ rid: UPDATE_RID, timeout: 600_000, headers: undefined, onEvent: expect.anything() });
    expect(argsOf('plugin:updater|install')).toEqual({ updateRid: UPDATE_RID, bytesRid: DOWNLOADED_BYTES_RID });
  });

  it('images/ をスコープに入れるコマンドには、開いたファイルのパスを渡す', async () => {
    const calls = startTauriMock(new Set<string>(), answerLikeTheRustSideForAFolderWithDeckAndOneImage);
    await (await loadPlatformFresh()).files.openFile();
    expect(calls).toContainEqual({
      cmd: 'allow_images_folder_next_to',
      args: { deckPath: 'C:\\tmp\\slide-studio-tauri-test\\a\\deck.html' },
    });
  });
});

describe('更新の設定（src-tauri/tauri.conf.json）', () => {
  it('更新先は GitHub の最新の Release だけで、署名した版と違うものを断り、古い版への差し戻しや証明書の確かめを省く設定は使わない', () => {
    const { updater } = (JSON.parse(tauriConfigs['/src-tauri/tauri.conf.json']) as { plugins: { updater: object } }).plugins;
    expect(updater).toEqual({
      endpoints: ['https://github.com/dOtOb9/slide-studio/releases/latest/download/latest.json'],
      pubkey: expect.any(String),
      requireSignedVersion: true,
    });
  });

  it('リリース用の上書きは、署名付きの更新ファイルを作ることだけ（公開鍵や更新先を上書きしない）', () => {
    expect(JSON.parse(tauriConfigs['/src-tauri/tauri.release.conf.json'])).toEqual({
      $schema: expect.any(String),
      bundle: { createUpdaterArtifacts: true },
    });
  });
});

describe('ブラウザ版の更新', () => {
  it('新しい版は無いことにし、通信もしない', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    expect(await (await loadPlatformFresh()).checkForUpdate()).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
  });
});
