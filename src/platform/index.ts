import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { createBrowserPlatform } from './browser';
import { createDesktopPlatform } from './desktop';
import type { Platform } from './types';

export type { Platform } from './types';

export const platform: Platform = isTauri() ? createDesktopPlatform(getCurrentWindow()) : createBrowserPlatform();
