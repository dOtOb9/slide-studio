import type { Window as TauriWindow } from '@tauri-apps/api/window';
import type { FileAccess } from '../io/fileAccess';
import { keepPageOpenWhileUnsaved } from './browser';
import type { Platform, StopGuarding } from './types';

export type DesktopWindow = Pick<TauriWindow, 'setTitle' | 'onCloseRequested'>;

export const DISCARD_UNSAVED_AND_CLOSE_QUESTION = '保存していない変更があります。破棄して閉じますか？';

function askBeforeClosingWindowWhileUnsaved(
  appWindow: DesktopWindow,
  page: Window,
  hasUnsavedChanges: () => boolean,
): StopGuarding {
  let stopListening: (() => void) | null = null;
  let stoppedBeforeListenerWasRegistered = false;
  appWindow
    .onCloseRequested((event) => {
      if (hasUnsavedChanges() && !page.confirm(DISCARD_UNSAVED_AND_CLOSE_QUESTION)) event.preventDefault();
    })
    .then(
      (unlisten) => {
        if (stoppedBeforeListenerWasRegistered) unlisten();
        else stopListening = unlisten;
      },
      (e: unknown) => console.warn('閉じるときの確認を付けられませんでした', e),
    );
  return () => {
    stoppedBeforeListenerWasRegistered = true;
    stopListening?.();
    stopListening = null;
  };
}

export function createDesktopPlatform(appWindow: DesktopWindow, files: FileAccess, page: Window = window): Platform {
  return {
    kind: 'desktop',
    files,
    showWindowTitle: (title) => {
      page.document.title = title;
      appWindow.setTitle(title).catch((e: unknown) => console.warn('ウィンドウのタイトルを変えられませんでした', e));
    },
    guardCloseWhileUnsaved: (hasUnsavedChanges) => {
      const stopKeepingPageOnReload = keepPageOpenWhileUnsaved(page, hasUnsavedChanges);
      const stopAskingOnClose = askBeforeClosingWindowWhileUnsaved(appWindow, page, hasUnsavedChanges);
      return () => {
        stopKeepingPageOnReload();
        stopAskingOnClose();
      };
    },
  };
}
