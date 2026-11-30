import type { SaveDestination } from '../model/images';

export interface OpenedFile {
  html: string;
  name: string;
  canReadFolder: boolean;
  folderAlreadyGranted: boolean;
}

export interface ImageFilesRead {
  images: Record<string, Blob>;
  problems: string[];
  openedAnotherFileWhileReading: boolean;
}

export interface SavedFile {
  name: string;
  canReadFolder: boolean;
  embedded: boolean;
}

export interface ExportFileType {
  description: string;
  mimeType: string;
  extension: string;
}

export interface FileAccess {
  openFile(): Promise<OpenedFile | null>;
  requestFolder(): Promise<boolean>;
  readImageFiles(paths: string[]): Promise<ImageFilesRead>;
  saveFile(
    name: string,
    saveAs: boolean,
    images: Record<string, Blob>,
    html: (imagesWrittenToFolder: boolean) => Promise<string>,
    proceed: (dest: SaveDestination) => Promise<boolean>,
  ): Promise<SavedFile | null>;
  saveExportedFile(
    suggestedName: string,
    type: ExportFileType,
    makeBlobAfterPickerSoUserActivationIsNotSpentOnExporting: () => Promise<Blob>,
  ): Promise<boolean>;
}
