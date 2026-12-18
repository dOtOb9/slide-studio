import type { Window as TauriWindow } from '@tauri-apps/api/window';
import type { FileAccess } from '../io/fileAccess';
import { APP_NAME } from './appName';
import { keepPageOpenWhileUnsaved } from './browser';
import type { AvailableUpdate, Platform, StopGuarding } from './types';

export type DesktopWindow = Pick<TauriWindow, 'setTitle' | 'onCloseRequested'>;

export interface DesktopDialogs {
  ask(question: string): Promise<boolean>;
  tell(message: string): Promise<void>;
}

export const DISCARD_UNSAVED_AND_CLOSE_QUESTION = '保存していない変更があります。破棄して閉じますか？';

async function userAgreedToDiscard(dialogs: DesktopDialogs): Promise<boolean> {
  try {
    return await dialogs.ask(DISCARD_UNSAVED_AND_CLOSE_QUESTION);
  } catch (e) {
    console.warn('閉じる前に確かめられなかったので、閉じずに残します', e);
    return false;
  }
}

function askBeforeClosingWindowWhileUnsaved(
  appWindow: DesktopWindow,
  dialogs: DesktopDialogs,
  hasUnsavedChanges: () => boolean,
): StopGuarding {
  let stopListening: (() => void) | null = null;
  let stoppedBeforeListenerWasRegistered = false;
  appWindow
    .onCloseRequested(async (event) => {
      if (hasUnsavedChanges() && !(await userAgreedToDiscard(dialogs))) event.preventDefault();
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

export function createDesktopPlatform(
  appWindow: DesktopWindow,
  files: FileAccess,
  dialogs: DesktopDialogs,
  checkForUpdate: () => Promise<AvailableUpdate | null>,
  appVersion: string,
  page: Window = window,
): Platform {
  return {
    kind: 'desktop',
    files,
    ask: (question) => dialogs.ask(question),
    tell: (message) => dialogs.tell(message),
    appNameInTitle: `${APP_NAME} ${appVersion}`,
    showWindowTitle: (title) => {
      page.document.title = title;
      appWindow.setTitle(title).catch((e: unknown) => console.warn('ウィンドウのタイトルを変えられませんでした', e));
    },
    guardCloseWhileUnsaved: (hasUnsavedChanges) => {
      const stopKeepingPageOnReload = keepPageOpenWhileUnsaved(page, hasUnsavedChanges);
      const stopAskingOnClose = askBeforeClosingWindowWhileUnsaved(appWindow, dialogs, hasUnsavedChanges);
      return () => {
        stopKeepingPageOnReload();
        stopAskingOnClose();
      };
    },
    checkForUpdate,
  };
}
