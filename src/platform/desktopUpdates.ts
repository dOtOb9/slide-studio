import type { AvailableUpdate } from './types';

type DownloadEvent =
  | { event: 'Started'; data: { contentLength?: number } }
  | { event: 'Progress'; data: { chunkLength: number } }
  | { event: 'Finished' };

interface UpdateFromPlugin {
  version: string;
  currentVersion: string;
  download(onEvent: (event: DownloadEvent) => void, options: { timeout: number }): Promise<void>;
  install(): Promise<void>;
}

const MINUTE_MS = 60_000;
const GIVE_UP_WHOLE_DOWNLOAD_AFTER_MS = 10 * MINUTE_MS;

const VERSION_PATTERN = /^\d+\.\d+\.\d+([-+][0-9A-Za-z.+-]+)?$/;
const LONGEST_VERSION_SHOWN = 40;

function isVersion(value: unknown): value is string {
  return typeof value === 'string' && value.length <= LONGEST_VERSION_SHOWN && VERSION_PATTERN.test(value);
}

function reportPercent(onProgress: (percent: number | null) => void): (event: DownloadEvent) => void {
  let total = 0;
  let received = 0;
  return (event) => {
    if (event.event === 'Started') total = event.data.contentLength ?? 0;
    if (event.event !== 'Progress') return;
    received += event.data.chunkLength;
    onProgress(total > 0 ? Math.min(100, Math.floor((received / total) * 100)) : null);
  };
}

export function createDesktopUpdateCheck(
  checkWithPlugin: () => Promise<unknown>,
  showWindowHiddenByPluginBeforeLaunchingInstaller: () => Promise<void>,
): () => Promise<AvailableUpdate | null> {
  return async () => {
    const found = (await checkWithPlugin()) as UpdateFromPlugin | null;
    if (!found) return null;
    const { version, currentVersion } = found;
    if (!isVersion(version)) throw new Error('latest.json の版の形が違います');
    return {
      version,
      currentVersion,
      download: (onProgress) => found.download(reportPercent(onProgress), { timeout: GIVE_UP_WHOLE_DOWNLOAD_AFTER_MS }),
      installAndRestart: async () => {
        try {
          await found.install();
        } catch (e) {
          await showWindowHiddenByPluginBeforeLaunchingInstaller();
          throw e;
        }
      },
    };
  };
}
