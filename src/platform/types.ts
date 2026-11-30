import type { FileAccess } from '../io/fileAccess';

export type StopGuarding = () => void;

export interface Platform {
  kind: 'browser' | 'desktop';
  files: FileAccess;
  showWindowTitle(title: string): void;
  guardCloseWhileUnsaved(hasUnsavedChanges: () => boolean): StopGuarding;
}
