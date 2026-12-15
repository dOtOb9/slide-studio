import type { Msg } from '../app/msg';
import { getModel, useStore } from '../app/store';
import { platform, type AvailableUpdate } from '../platform';
import { fileIsBeingWritten } from './fileWrites';
import { commitFocusedField } from './focusedField';

let updateHandleOutsideModel: AvailableUpdate | null = null;

const dispatch = (msg: Msg) => useStore.getState().dispatch(msg);

const updateQuestion = ({ version, currentVersion }: AvailableUpdate) =>
  `新しい版 ${version} があります（今は ${currentVersion}）。更新しますか？\n\n` +
  'ダウンロードが終わると、アプリを閉じて更新し、開き直します。保存していない変更があれば、閉じずに待ちます。\n' +
  'ほかにも Slide Studio を開いていれば、保存して閉じてください。';

const SAVE_THEN_PRESS_AGAIN =
  '更新の準備ができました。保存していない変更か、途中の作業があるので、まだ更新していません。\n\n保存してから、もう一度更新のボタンを押してください。';

export async function checkForAppUpdate() {
  try {
    updateHandleOutsideModel = await platform.checkForUpdate();
    if (updateHandleOutsideModel) dispatch({ type: 'AppUpdateFound', version: updateHandleOutsideModel.version });
  } catch (e) {
    console.warn('新しい版があるか確かめられませんでした', e);
  }
}

export async function updateApp() {
  const { phase } = getModel().appUpdate;
  try {
    if (phase === 'available') await askAndDownload();
    if (getModel().appUpdate.phase === 'ready') await installIfNothingWouldBeLost();
  } catch (e) {
    updateHandleOutsideModel = null;
    dispatch({ type: 'AppUpdateFailed' });
    await platform.tell(`更新できませんでした: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function heldUpdateOrCheckAgainAfterFailure(): Promise<AvailableUpdate> {
  updateHandleOutsideModel ??= await platform.checkForUpdate();
  if (!updateHandleOutsideModel) throw new Error('新しい版が見つかりません');
  return updateHandleOutsideModel;
}

async function askAndDownload() {
  dispatch({ type: 'AppUpdateAsked' });
  const update = await heldUpdateOrCheckAgainAfterFailure();
  if (!(await platform.ask(updateQuestion(update)))) {
    dispatch({ type: 'AppUpdateDeclined' });
    return;
  }
  dispatch({ type: 'AppUpdateDownloadStarted' });
  await update.download((percent) => dispatch({ type: 'AppUpdateDownloadProgressed', percent }));
  dispatch({ type: 'AppUpdateDownloaded' });
}

async function installIfNothingWouldBeLost() {
  const update = await heldUpdateOrCheckAgainAfterFailure();
  commitFocusedField();
  const alreadyStartedByAnotherPress = getModel().appUpdate.phase !== 'ready';
  if (alreadyStartedByAnotherPress) return;
  dispatch({ type: 'AppUpdateInstallRequested', fileIsBeingWritten: fileIsBeingWritten() });
  if (getModel().appUpdate.phase !== 'installing') {
    await platform.tell(SAVE_THEN_PRESS_AGAIN);
    return;
  }
  await update.installAndRestart();
}
