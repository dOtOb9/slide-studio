import type { FileAccess } from '../io/fileAccess';

export type StopGuarding = () => void;

export interface Platform {
  kind: 'browser' | 'desktop';
  files: FileAccess;
  ask(question: string): Promise<boolean>;
  tell(message: string): Promise<void>;
  showWindowTitle(title: string): void;
  guardCloseWhileUnsaved(hasUnsavedChanges: () => boolean): StopGuarding;
}
