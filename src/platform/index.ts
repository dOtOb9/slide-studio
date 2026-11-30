import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { createBrowserPlatform } from './browser';
import { createDesktopPlatform } from './desktop';
import { tauriDialogs } from './desktopDialogs';
import { tauriFileApis } from './desktopFileApis';
import { createDesktopFileAccess } from './desktopFiles';
import type { Platform } from './types';

export type { Platform } from './types';

export const platform: Platform = isTauri()
  ? createDesktopPlatform(getCurrentWindow(), createDesktopFileAccess(tauriFileApis), tauriDialogs)
  : createBrowserPlatform();
