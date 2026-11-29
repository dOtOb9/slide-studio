import type { Platform, StopGuarding } from './types';

export function keepPageOpenWhileUnsaved(page: Window, hasUnsavedChanges: () => boolean): StopGuarding {
  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (hasUnsavedChanges()) e.preventDefault();
  };
  page.addEventListener('beforeunload', onBeforeUnload);
  return () => page.removeEventListener('beforeunload', onBeforeUnload);
}

export function createBrowserPlatform(page: Window = window): Platform {
  return {
    kind: 'browser',
    showWindowTitle: (title) => {
      page.document.title = title;
    },
    guardCloseWhileUnsaved: (hasUnsavedChanges) => keepPageOpenWhileUnsaved(page, hasUnsavedChanges),
  };
}
