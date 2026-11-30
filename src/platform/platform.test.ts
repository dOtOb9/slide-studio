import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CloseRequestedEvent } from '@tauri-apps/api/window';
import { createBrowserPlatform } from './browser';
import { createDesktopPlatform, DISCARD_UNSAVED_AND_CLOSE_QUESTION, type DesktopWindow } from './desktop';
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
});

describe('デスクトップ版の platform（Tauri のウィンドウは偽物）', () => {
  it('タイトルは document.title とウィンドウのタイトルの両方に出す（● も含めて）', () => {
    const fake = fakeDesktopWindow();
    createDesktopPlatform(fake.appWindow, filesNotUsedByTheseTests).showWindowTitle('● deck.html - Slide Studio');
    expect(document.title).toBe('● deck.html - Slide Studio');
    expect(fake.titles).toEqual(['● deck.html - Slide Studio']);
  });

  it('ウィンドウのタイトルを変えられなくても落ちず、理由をコンソールに出す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const appWindow: DesktopWindow = { ...fakeDesktopWindow().appWindow, setTitle: () => Promise.reject(new Error('not allowed')) };
    createDesktopPlatform(appWindow, filesNotUsedByTheseTests).showWindowTitle('a');
    await flushPromises();
    expect(document.title).toBe('a');
    expect(warn).toHaveBeenCalled();
  });

  it('保存していない変更が無ければ、確かめずにそのまま閉じる', async () => {
    const fake = fakeDesktopWindow();
    const confirm = vi.spyOn(window, 'confirm');
    guarded(createDesktopPlatform(fake.appWindow, filesNotUsedByTheseTests), () => false);
    await flushPromises();
    expect(await fake.requestClose()).toEqual({ closes: true });
    expect(confirm).not.toHaveBeenCalled();
  });

  it('保存していない変更があれば今の文言で確かめ、キャンセルなら閉じない', async () => {
    const fake = fakeDesktopWindow();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    guarded(createDesktopPlatform(fake.appWindow, filesNotUsedByTheseTests), () => true);
    await flushPromises();
    expect(await fake.requestClose()).toEqual({ closes: false });
    expect(confirm).toHaveBeenCalledWith(DISCARD_UNSAVED_AND_CLOSE_QUESTION);
  });

  it('保存していない変更があっても、OK なら閉じる', async () => {
    const fake = fakeDesktopWindow();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    guarded(createDesktopPlatform(fake.appWindow, filesNotUsedByTheseTests), () => true);
    await flushPromises();
    expect(await fake.requestClose()).toEqual({ closes: true });
  });

  it('変更があるかは閉じる瞬間に確かめる（登録したときの値を覚えない）', async () => {
    const fake = fakeDesktopWindow();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    let unsaved = false;
    guarded(createDesktopPlatform(fake.appWindow, filesNotUsedByTheseTests), () => unsaved);
    await flushPromises();
    unsaved = true;
    expect(await fake.requestClose()).toEqual({ closes: false });
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('再読み込みでも消えないよう、beforeunload の止め方もブラウザ版と同じに残す', () => {
    const fake = fakeDesktopWindow();
    const stop = guarded(createDesktopPlatform(fake.appWindow, filesNotUsedByTheseTests), () => true);
    expect(beforeUnloadIsCancelled()).toBe(true);
    stop();
    expect(beforeUnloadIsCancelled()).toBe(false);
  });

  it('止めると、閉じるときの確認も外れる（登録が終わる前に止めても外れる）', async () => {
    const fake = fakeDesktopWindow();
    const confirm = vi.spyOn(window, 'confirm');
    const platform = createDesktopPlatform(fake.appWindow, filesNotUsedByTheseTests);
    const stopAfterRegistered = guarded(platform, () => true);
    await flushPromises();
    stopAfterRegistered();
    const stopBeforeRegistered = guarded(platform, () => true);
    stopBeforeRegistered();
    await flushPromises();
    expect(fake.handlers).toHaveLength(0);
    expect(fake.unlistenCount()).toBe(2);
    expect(await fake.requestClose()).toEqual({ closes: true });
    expect(confirm).not.toHaveBeenCalled();
  });

  it('閉じるときの確認を登録できなくても落ちず、理由をコンソールに出す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const appWindow: DesktopWindow = {
      ...fakeDesktopWindow().appWindow,
      onCloseRequested: () => Promise.reject(new Error('not allowed')),
    };
    const stop = guarded(createDesktopPlatform(appWindow, filesNotUsedByTheseTests), () => true);
    await flushPromises();
    stop();
    expect(warn).toHaveBeenCalled();
  });
});
