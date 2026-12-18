import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { check } from '@tauri-apps/plugin-updater';
import { createBrowserPlatform } from './browser';
import { createDesktopPlatform } from './desktop';
import { tauriDialogs } from './desktopDialogs';
import { tauriFileApis } from './desktopFileApis';
import { createDesktopFileAccess } from './desktopFiles';
import { createDesktopUpdateCheck } from './desktopUpdates';
import type { Platform } from './types';
import { version as appVersionFromPackageJsonWhichTauriAlsoReads } from '../../package.json';

export type { AvailableUpdate, Platform } from './types';

const GIVE_UP_CHECKING_FOR_UPDATE_AFTER_MS = 15_000;

function createPlatformInsideTauri(): Platform {
  const appWindow = getCurrentWindow();
  return createDesktopPlatform(
    appWindow,
    createDesktopFileAccess(tauriFileApis),
    tauriDialogs,
    createDesktopUpdateCheck(
      () => check({ timeout: GIVE_UP_CHECKING_FOR_UPDATE_AFTER_MS }),
      () => appWindow.show(),
    ),
    appVersionFromPackageJsonWhichTauriAlsoReads,
  );
}

export const platform: Platform = isTauri() ? createPlatformInsideTauri() : createBrowserPlatform();
