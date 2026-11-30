import { platform } from '../platform';

export type { ExportFileType } from './fileAccess';

export const { openFile, requestFolder, readImageFiles, saveFile, saveExportedFile } = platform.files;
