import { isBusy } from './helpers';
import { isDirty, type Model } from './model';
import type { AppUpdateMsg, Msg } from './msg';

export const isAppUpdateMsg = (msg: Msg): msg is AppUpdateMsg => msg.type.startsWith('AppUpdate');

export function updateAppUpdate(model: Model, msg: AppUpdateMsg): Model {
  const now = model.appUpdate;
  if (msg.type === 'AppUpdateFound') return { ...model, appUpdate: { phase: 'available', version: msg.version } };
  if (now.phase === 'none') return model;
  const { version } = now;

  switch (msg.type) {
    case 'AppUpdateAsked':
      return now.phase === 'available' ? { ...model, appUpdate: { phase: 'asking', version } } : model;

    case 'AppUpdateDeclined':
      return now.phase === 'asking' ? { ...model, appUpdate: { phase: 'available', version } } : model;

    case 'AppUpdateDownloadStarted':
      return now.phase === 'asking' ? { ...model, appUpdate: { phase: 'downloading', version, percent: null } } : model;

    case 'AppUpdateDownloadProgressed':
      if (now.phase !== 'downloading' || now.percent === msg.percent) return model;
      return { ...model, appUpdate: { phase: 'downloading', version, percent: msg.percent } };

    case 'AppUpdateDownloaded':
      return now.phase === 'downloading' ? { ...model, appUpdate: { phase: 'ready', version } } : model;

    case 'AppUpdateInstallRequested': {
      const quittingWouldLoseWork = isDirty(model) || isBusy(model) || msg.fileIsBeingWritten;
      if (now.phase !== 'ready' || quittingWouldLoseWork) return model;
      return { ...model, appUpdate: { phase: 'installing', version } };
    }

    case 'AppUpdateFailed':
      return now.phase === 'available' ? model : { ...model, appUpdate: { phase: 'available', version } };
  }
}

export function refuseEditsThatQuittingWouldLose(before: Model, after: Model): Model {
  if (after.appUpdate.phase !== 'installing') return after;
  return isDirty(after) || isBusy(after) ? before : after;
}
