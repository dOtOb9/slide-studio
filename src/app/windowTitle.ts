const UNSAVED_MARK = '● ';

export function windowTitle(fileName: string, dirty: boolean, appNameInTitle: string): string {
  return `${dirty ? UNSAVED_MARK : ''}${fileName} - ${appNameInTitle}`;
}
