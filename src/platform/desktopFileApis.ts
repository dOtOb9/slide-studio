import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { exists, mkdir, readFile, readTextFile, stat, writeFile, writeTextFile } from '@tauri-apps/plugin-fs';
import type { DesktopFileApis } from './desktopFiles';

const COMMAND_THAT_ADDS_IMAGES_FOLDER_NEXT_TO_A_PICKED_FILE_TO_FS_SCOPE = 'allow_images_folder_next_to';

export const tauriFileApis: DesktopFileApis = {
  pickFileToOpen: async (filters) => {
    const picked = await open({ multiple: false, directory: false, filters });
    return typeof picked === 'string' ? picked : null;
  },
  pickFileToSave: (defaultPath, filters) => save({ defaultPath, filters }),
  allowImagesFolderNextTo: (deckPath) => invoke(COMMAND_THAT_ADDS_IMAGES_FOLDER_NEXT_TO_A_PICKED_FILE_TO_FS_SCOPE, { deckPath }),
  readTextFile: (path) => readTextFile(path),
  writeTextFile: (path, text) => writeTextFile(path, text),
  fileSize: async (path) => (await stat(path)).size,
  readFile: (path) => readFile(path),
  writeFile: (path, bytes) => writeFile(path, bytes),
  mkdir: (path) => mkdir(path, { recursive: true }),
  exists: (path) => exists(path),
};
