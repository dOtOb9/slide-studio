import type { FileAccess } from '../io/fileAccess';

export type StopGuarding = () => void;

export interface AvailableUpdate {
  version: string;
  currentVersion: string;
  download(onProgress: (percent: number | null) => void): Promise<void>;
  installAndRestart(): Promise<void>;
}

export interface Platform {
  kind: 'browser' | 'desktop';
  files: FileAccess;
  ask(question: string): Promise<boolean>;
  tell(message: string): Promise<void>;
  appVersionShownInTitle: string | null;
  showWindowTitle(title: string): void;
  guardCloseWhileUnsaved(hasUnsavedChanges: () => boolean): StopGuarding;
  checkForUpdate(): Promise<AvailableUpdate | null>;
}
