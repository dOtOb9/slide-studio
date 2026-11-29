export type StopGuarding = () => void;

export interface Platform {
  kind: 'browser' | 'desktop';
  showWindowTitle(title: string): void;
  guardCloseWhileUnsaved(hasUnsavedChanges: () => boolean): StopGuarding;
}
