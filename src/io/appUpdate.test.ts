import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
  platform: {
    kind: 'desktop',
    files: { openFile: vi.fn(), requestFolder: vi.fn(), readImageFiles: vi.fn(), saveFile: vi.fn(), saveExportedFile: vi.fn() },
    ask: vi.fn(),
    tell: vi.fn(),
    showWindowTitle: vi.fn(),
    guardCloseWhileUnsaved: vi.fn(),
    checkForUpdate: vi.fn(),
  },
}));

vi.mock('../platform', () => ({ platform: fake.platform }));

const { platform } = fake;

async function startApp() {
  vi.resetModules();
  const { checkForAppUpdate, updateApp } = await import('./appUpdate');
  const { getModel, useStore } = await import('../app/store');
  const { saveDeck } = await import('./commands');
  const phase = () => getModel().appUpdate.phase;
  const edit = () => useStore.getState().dispatch({ type: 'SlideDuplicated', index: 0 });
  return { checkForAppUpdate, updateApp, getModel, saveDeck, phase, edit };
}

const availableUpdate = (changes: object = {}) => ({
  version: '1.2.0',
  currentVersion: '1.1.0',
  download: vi.fn<() => Promise<void>>(async () => {}),
  installAndRestart: vi.fn(() => new Promise<void>(() => {})),
  ...changes,
});

async function startAppWith(update: ReturnType<typeof availableUpdate>) {
  platform.checkForUpdate.mockResolvedValue(update);
  const app = await startApp();
  await app.checkForAppUpdate();
  return app;
}

beforeEach(() => {
  vi.resetAllMocks();
  platform.ask.mockResolvedValue(true);
  platform.tell.mockResolvedValue(undefined);
  document.body.replaceChildren();
});

describe('起動した後の確かめ', () => {
  it('新しい版があれば知らせる段階になるだけで、ダウンロードも確かめる画面も出さない', async () => {
    const update = availableUpdate();
    const app = await startAppWith(update);
    expect(app.getModel().appUpdate).toEqual({ phase: 'available', version: '1.2.0' });
    expect(update.download).not.toHaveBeenCalled();
    expect(platform.ask).not.toHaveBeenCalled();
    expect(platform.tell).not.toHaveBeenCalled();
  });

  it('新しい版が無ければ何も変わらない', async () => {
    platform.checkForUpdate.mockResolvedValue(null);
    const app = await startApp();
    await app.checkForAppUpdate();
    expect(app.phase()).toBe('none');
  });

  it('通信の失敗や不正な latest.json では、理由をコンソールに出すだけ', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    platform.checkForUpdate.mockRejectedValue(new Error('offline'));
    const app = await startApp();
    await app.checkForAppUpdate();
    expect(app.phase()).toBe('none');
    expect(warn).toHaveBeenCalledOnce();
    expect(platform.tell).not.toHaveBeenCalled();
  });
});

describe('更新のボタン', () => {
  it('両方の版を示して確かめ、ダウンロードして、インストールする', async () => {
    const update = availableUpdate();
    const app = await startAppWith(update);
    void app.updateApp();
    await vi.waitFor(() => expect(update.installAndRestart).toHaveBeenCalledOnce());
    expect(platform.ask.mock.calls[0][0]).toContain('1.2.0');
    expect(platform.ask.mock.calls[0][0]).toContain('1.1.0');
    expect(app.phase()).toBe('installing');
  });

  it('確かめてやめたら、ダウンロードしない', async () => {
    platform.ask.mockResolvedValue(false);
    const update = availableUpdate();
    const app = await startAppWith(update);
    await app.updateApp();
    expect(update.download).not.toHaveBeenCalled();
    expect(app.phase()).toBe('available');
  });

  it('続けて押しても、確かめる・ダウンロードする・インストールするのは1回だけ', async () => {
    const update = availableUpdate();
    const app = await startAppWith(update);
    void app.updateApp();
    void app.updateApp();
    await vi.waitFor(() => expect(update.installAndRestart).toHaveBeenCalled());
    void app.updateApp();
    expect(platform.ask).toHaveBeenCalledOnce();
    expect(update.download).toHaveBeenCalledOnce();
    expect(update.installAndRestart).toHaveBeenCalledOnce();
  });

  it('準備ができた段階で同時に2回押しても、インストールは1回だけ', async () => {
    const update = availableUpdate();
    const app = await startAppWith(update);
    app.edit();
    await app.updateApp();
    expect(app.phase()).toBe('ready');
    platform.files.saveFile.mockResolvedValue({ name: 'a.html', canReadFolder: false, embedded: false });
    await app.saveDeck();
    void app.updateApp();
    void app.updateApp();
    await vi.waitFor(() => expect(update.installAndRestart).toHaveBeenCalled());
    expect(update.installAndRestart).toHaveBeenCalledOnce();
  });

  it('ダウンロードに失敗したら理由を知らせ、押し直すと latest.json から確かめ直す', async () => {
    const broken = availableUpdate({ download: vi.fn(async () => Promise.reject(new Error('切れた'))) });
    const app = await startAppWith(broken);
    await app.updateApp();
    expect(platform.tell.mock.calls[0][0]).toContain('切れた');
    expect(broken.installAndRestart).not.toHaveBeenCalled();
    expect(app.phase()).toBe('available');

    const working = availableUpdate();
    platform.checkForUpdate.mockResolvedValue(working);
    void app.updateApp();
    await vi.waitFor(() => expect(working.installAndRestart).toHaveBeenCalledOnce());
  });

  it('インストールに失敗したら理由を知らせ、また編集できる', async () => {
    const update = availableUpdate({ installAndRestart: vi.fn(async () => Promise.reject(new Error('Access is denied'))) });
    const app = await startAppWith(update);
    await app.updateApp();
    expect(platform.tell.mock.calls[0][0]).toContain('Access is denied');
    const slides = app.getModel().deck.slides.length;
    app.edit();
    expect(app.getModel().deck.slides).toHaveLength(slides + 1);
  });
});

describe('未保存の変更を失わない', () => {
  const DOWNLOAD_ENDS = 'ダウンロードの終わり';

  function updateWhoseDownloadWaits() {
    let finish = () => {};
    const update = availableUpdate({ download: vi.fn(() => new Promise<void>((resolve) => (finish = resolve))) });
    return { update, finish: () => finish() };
  }

  it('押す前から未保存なら、インストールせずに知らせる。保存して押すと、ダウンロードし直さずにインストールする', async () => {
    const update = availableUpdate();
    const app = await startAppWith(update);
    app.edit();
    await app.updateApp();
    expect(update.installAndRestart).not.toHaveBeenCalled();
    expect(platform.tell.mock.calls[0][0]).toContain('保存');
    expect(app.phase()).toBe('ready');

    await app.updateApp();
    expect(update.installAndRestart).not.toHaveBeenCalled();

    platform.files.saveFile.mockResolvedValue({ name: 'a.html', canReadFolder: false, embedded: false });
    await app.saveDeck();
    void app.updateApp();
    await vi.waitFor(() => expect(update.installAndRestart).toHaveBeenCalledOnce());
    expect(update.download).toHaveBeenCalledOnce();
    expect(platform.ask).toHaveBeenCalledOnce();
  });

  it(`ダウンロード中に編集しても、${DOWNLOAD_ENDS}に見直してインストールしない`, async () => {
    const { update, finish } = updateWhoseDownloadWaits();
    const app = await startAppWith(update);
    const pressed = app.updateApp();
    await vi.waitFor(() => expect(app.phase()).toBe('downloading'));
    app.edit();
    finish();
    await pressed;
    expect(update.installAndRestart).not.toHaveBeenCalled();
    expect(app.phase()).toBe('ready');
  });

  it(`${DOWNLOAD_ENDS}に入力中の欄があれば、先に確定させてから見直す`, async () => {
    const { update, finish } = updateWhoseDownloadWaits();
    const app = await startAppWith(update);
    const pressed = app.updateApp();
    await vi.waitFor(() => expect(app.phase()).toBe('downloading'));
    const notes = document.body.appendChild(document.createElement('textarea'));
    notes.addEventListener('blur', () => app.edit());
    notes.focus();
    finish();
    await pressed;
    expect(update.installAndRestart).not.toHaveBeenCalled();
  });

  it('保存の途中（選ぶ画面を出している間も）にはインストールせず、書き終わってから押すとインストールする', async () => {
    let saved: (file: unknown) => void = () => {};
    platform.files.saveFile.mockReturnValue(new Promise((resolve) => (saved = resolve)));
    const update = availableUpdate();
    const app = await startAppWith(update);
    const saving = app.saveDeck();
    await app.updateApp();
    expect(update.installAndRestart).not.toHaveBeenCalled();
    saved({ name: 'a.html', canReadFolder: false, embedded: false });
    await saving;
    void app.updateApp();
    await vi.waitFor(() => expect(update.installAndRestart).toHaveBeenCalledOnce());
  });

  it('インストールを始めた後の保存は、書きかけのファイルを残さないように始めない', async () => {
    const update = availableUpdate();
    const app = await startAppWith(update);
    void app.updateApp();
    await vi.waitFor(() => expect(app.phase()).toBe('installing'));
    await app.saveDeck();
    expect(platform.files.saveFile).not.toHaveBeenCalled();
  });
});
