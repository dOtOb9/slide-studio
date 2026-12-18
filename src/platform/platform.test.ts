import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CloseRequestedEvent } from '@tauri-apps/api/window';
import { createBrowserPlatform } from './browser';
import {
  createDesktopPlatform,
  DISCARD_UNSAVED_AND_CLOSE_QUESTION,
  type DesktopDialogs,
  type DesktopWindow,
} from './desktop';
import type { Platform, StopGuarding } from './types';
import { browserFileAccess } from '../io/file.browser';

const filesNotUsedByTheseTests = browserFileAccess;

type CloseHandler = (event: CloseRequestedEvent) => void | Promise<void>;

function fakeDesktopWindow() {
  const titles: string[] = [];
  const handlers: CloseHandler[] = [];
  let unlistenCount = 0;
  const appWindow: DesktopWindow = {
    setTitle: async (title: string) => {
      titles.push(title);
    },
    onCloseRequested: async (handler: CloseHandler) => {
      handlers.push(handler);
      return () => {
        handlers.splice(handlers.indexOf(handler), 1);
        unlistenCount++;
      };
    },
  };
  const requestClose = async () => {
    let prevented = false;
    const event = { preventDefault: () => (prevented = true), isPreventDefault: () => prevented } as unknown as CloseRequestedEvent;
    for (const handler of [...handlers]) await handler(event);
    return { closes: !prevented };
  };
  return { appWindow, titles, handlers, requestClose, unlistenCount: () => unlistenCount };
}

function fakeDialogs(answer = true) {
  const dialogs = {
    ask: vi.fn<DesktopDialogs['ask']>(async () => answer),
    tell: vi.fn<DesktopDialogs['tell']>(async () => {}),
  };
  return dialogs;
}

const desktopWith = (appWindow: DesktopWindow, dialogs: DesktopDialogs = fakeDialogs()) =>
  createDesktopPlatform(appWindow, filesNotUsedByTheseTests, dialogs, async () => null, '0.1.1');

const startedGuards: StopGuarding[] = [];

function guarded(platform: Platform, hasUnsavedChanges: () => boolean): StopGuarding {
  const stop = platform.guardCloseWhileUnsaved(hasUnsavedChanges);
  startedGuards.push(stop);
  return stop;
}

const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

function beforeUnloadIsCancelled() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

afterEach(() => {
  startedGuards.splice(0).forEach((stop) => stop());
  vi.restoreAllMocks();
  document.title = '';
});

describe('ブラウザ版の platform（今までどおりの振る舞い）', () => {
  it('タイトルは document.title に出す', () => {
    createBrowserPlatform().showWindowTitle('● deck.html - Slide Studio');
    expect(document.title).toBe('● deck.html - Slide Studio');
  });

  it('保存していない変更があるときだけ、ページを閉じる前に beforeunload で止める', () => {
    let unsaved = false;
    const stop = guarded(createBrowserPlatform(), () => unsaved);
    expect(beforeUnloadIsCancelled()).toBe(false);
    unsaved = true;
    expect(beforeUnloadIsCancelled()).toBe(true);
    stop();
    expect(beforeUnloadIsCancelled()).toBe(false);
  });

  it('確認の画面はアプリから出さない（ブラウザが自分の文言で出す）', () => {
    const confirm = vi.spyOn(window, 'confirm');
    const stop = guarded(createBrowserPlatform(), () => true);
    beforeUnloadIsCancelled();
    stop();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('確かめるのは window.confirm、知らせるのは window.alert（呼んだときの window のものを使う）', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const platform = createBrowserPlatform();
    expect(await platform.ask('続けますか？')).toBe(false);
    await platform.tell('できませんでした');
    expect(confirm).toHaveBeenCalledWith('続けますか？');
    expect(alert).toHaveBeenCalledWith('できませんでした');
  });
});

describe('デスクトップ版の platform（Tauri のウィンドウとダイアログは偽物）', () => {
  it('タイトルは document.title とウィンドウのタイトルの両方に出す（● も含めて）', () => {
    const fake = fakeDesktopWindow();
    desktopWith(fake.appWindow).showWindowTitle('● deck.html - Slide Studio');
    expect(document.title).toBe('● deck.html - Slide Studio');
    expect(fake.titles).toEqual(['● deck.html - Slide Studio']);
  });

  it('ウィンドウのタイトルを変えられなくても落ちず、理由をコンソールに出す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const appWindow: DesktopWindow = { ...fakeDesktopWindow().appWindow, setTitle: () => Promise.reject(new Error('not allowed')) };
    desktopWith(appWindow).showWindowTitle('a');
    await flushPromises();
    expect(document.title).toBe('a');
    expect(warn).toHaveBeenCalled();
  });

  it('確かめる・知らせるは Tauri のダイアログで行い、window.confirm と window.alert は使わない（dialog プラグインが非同期に差し替えるため）', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const alert = vi.spyOn(window, 'alert');
    const dialogs = fakeDialogs(false);
    const platform = desktopWith(fakeDesktopWindow().appWindow, dialogs);
    expect(await platform.ask('続けますか？')).toBe(false);
    await platform.tell('できませんでした');
    expect(dialogs.ask).toHaveBeenCalledWith('続けますか？');
    expect(dialogs.tell).toHaveBeenCalledWith('できませんでした');
    expect(confirm).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });

  it('保存していない変更が無ければ、確かめずにそのまま閉じる', async () => {
    const fake = fakeDesktopWindow();
    const dialogs = fakeDialogs();
    guarded(desktopWith(fake.appWindow, dialogs), () => false);
    await flushPromises();
    expect(await fake.requestClose()).toEqual({ closes: true });
    expect(dialogs.ask).not.toHaveBeenCalled();
  });

  it('保存していない変更があれば今の文言で確かめ、キャンセルなら閉じない', async () => {
    const fake = fakeDesktopWindow();
    const dialogs = fakeDialogs(false);
    guarded(desktopWith(fake.appWindow, dialogs), () => true);
    await flushPromises();
    expect(await fake.requestClose()).toEqual({ closes: false });
    expect(dialogs.ask).toHaveBeenCalledWith(DISCARD_UNSAVED_AND_CLOSE_QUESTION);
  });

  it('保存していない変更があっても、OK なら閉じる', async () => {
    const fake = fakeDesktopWindow();
    guarded(desktopWith(fake.appWindow, fakeDialogs(true)), () => true);
    await flushPromises();
    expect(await fake.requestClose()).toEqual({ closes: true });
  });

  it('確かめられなかった（ダイアログが出せなかった）ときは閉じず、理由をコンソールに出す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fake = fakeDesktopWindow();
    const dialogs = { ...fakeDialogs(), ask: () => Promise.reject(new Error('not allowed')) };
    guarded(desktopWith(fake.appWindow, dialogs), () => true);
    await flushPromises();
    expect(await fake.requestClose()).toEqual({ closes: false });
    expect(warn).toHaveBeenCalled();
  });

  it('変更があるかは閉じる瞬間に確かめる（登録したときの値を覚えない）', async () => {
    const fake = fakeDesktopWindow();
    const dialogs = fakeDialogs(false);
    let unsaved = false;
    guarded(desktopWith(fake.appWindow, dialogs), () => unsaved);
    await flushPromises();
    unsaved = true;
    expect(await fake.requestClose()).toEqual({ closes: false });
    expect(dialogs.ask).toHaveBeenCalledTimes(1);
  });

  it('再読み込みでも消えないよう、beforeunload の止め方もブラウザ版と同じに残す', () => {
    const fake = fakeDesktopWindow();
    const stop = guarded(desktopWith(fake.appWindow), () => true);
    expect(beforeUnloadIsCancelled()).toBe(true);
    stop();
    expect(beforeUnloadIsCancelled()).toBe(false);
  });

  it('止めると、閉じるときの確認も外れる（登録が終わる前に止めても外れる）', async () => {
    const fake = fakeDesktopWindow();
    const dialogs = fakeDialogs(false);
    const platform = desktopWith(fake.appWindow, dialogs);
    const stopAfterRegistered = guarded(platform, () => true);
    await flushPromises();
    stopAfterRegistered();
    const stopBeforeRegistered = guarded(platform, () => true);
    stopBeforeRegistered();
    await flushPromises();
    expect(fake.handlers).toHaveLength(0);
    expect(fake.unlistenCount()).toBe(2);
    expect(await fake.requestClose()).toEqual({ closes: true });
    expect(dialogs.ask).not.toHaveBeenCalled();
  });

  it('閉じるときの確認を登録できなくても落ちず、理由をコンソールに出す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const appWindow: DesktopWindow = {
      ...fakeDesktopWindow().appWindow,
      onCloseRequested: () => Promise.reject(new Error('not allowed')),
    };
    const stop = guarded(desktopWith(appWindow), () => true);
    await flushPromises();
    stop();
    expect(warn).toHaveBeenCalled();
  });
});
