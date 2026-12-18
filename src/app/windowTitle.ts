export type AppVersionOrNullWhereTitleShowsNoVersion = string | null;

const APP_NAME = 'Slide Studio';

const UNSAVED_MARK = '● ';

export function windowTitle(fileName: string, dirty: boolean, appVersion: AppVersionOrNullWhereTitleShowsNoVersion): string {
  const appNameWithVersion = appVersion === null ? APP_NAME : `${APP_NAME} ${appVersion}`;
  return `${dirty ? UNSAVED_MARK : ''}${fileName} - ${appNameWithVersion}`;
}
