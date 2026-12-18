import { browserFileAccess } from '../io/file.browser';
import type { FileAccess } from '../io/fileAccess';
import { APP_NAME } from './appName';
import type { Platform, StopGuarding } from './types';

export function keepPageOpenWhileUnsaved(page: Window, hasUnsavedChanges: () => boolean): StopGuarding {
  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (hasUnsavedChanges()) e.preventDefault();
  };
  page.addEventListener('beforeunload', onBeforeUnload);
  return () => page.removeEventListener('beforeunload', onBeforeUnload);
}

export function createBrowserPlatform(page: Window = window, files: FileAccess = browserFileAccess): Platform {
  return {
    kind: 'browser',
    files,
    ask: async (question) => page.confirm(question),
    tell: async (message) => page.alert(message),
    appNameInTitle: APP_NAME,
    showWindowTitle: (title) => {
      page.document.title = title;
    },
    guardCloseWhileUnsaved: (hasUnsavedChanges) => keepPageOpenWhileUnsaved(page, hasUnsavedChanges),
    checkForUpdate: async () => null,
  };
}
