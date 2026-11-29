import { afterEach, describe, expect, it, vi } from 'vitest';
import { emit } from '@tauri-apps/api/event';
import { clearMocks, mockIPC, mockWindows } from '@tauri-apps/api/mocks';

type GlobalWithTauriFlag = typeof globalThis & { isTauri?: boolean };

const capabilityFiles = import.meta.glob<string>('/src-tauri/capabilities/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const PERMISSIONS_THE_DESKTOP_PLATFORM_USES = [
  'core:default',
  'core:window:allow-set-title',
  'core:window:allow-destroy',
];

async function loadPlatformFresh() {
  vi.resetModules();
  return (await import('./index')).platform;
}

function startTauriMock() {
  const calls: { cmd: string; args: unknown }[] = [];
  (globalThis as GlobalWithTauriFlag).isTauri = true;
  mockWindows('main');
  mockIPC(
    (cmd, args) => {
      calls.push({ cmd, args });
    },
    { shouldMockEvents: true },
  );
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

  it('閉じる要求で、変更が無ければ destroy で閉じ、キャンセルなら destroy しない', async () => {
    const calls = startTauriMock();
    const platform = await loadPlatformFresh();
    let unsaved = false;
    stopGuardsBeforeClearingMocks.push(platform.guardCloseWhileUnsaved(() => unsaved));
    await flushPromises();
    const destroyCalls = () => calls.filter((c) => c.cmd === 'plugin:window|destroy');

    await emit('tauri://close-requested');
    await flushPromises();
    expect(destroyCalls()).toHaveLength(1);

    unsaved = true;
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await emit('tauri://close-requested');
    await flushPromises();
    expect(destroyCalls()).toHaveLength(1);
  });
});

describe('デスクトップ版に渡す権限は、使うものだけ（src-tauri/capabilities）', () => {
  it('capability は1つで、main ウィンドウに、タイトルの変更と閉じる（destroy）だけを core:default に足す', () => {
    const capabilities = Object.values(capabilityFiles).map((text) => JSON.parse(text) as { windows: string[]; permissions: string[] });
    expect(capabilities).toHaveLength(1);
    expect(capabilities[0].windows).toEqual(['main']);
    expect(capabilities[0].permissions).toEqual(PERMISSIONS_THE_DESKTOP_PLATFORM_USES);
  });
});
