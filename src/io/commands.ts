import { isDirty } from '../app/model';
import type { Msg } from '../app/msg';
import { getModel, useStore } from '../app/store';
import {
  imagesLostBySave,
  imagesToWrite,
  lostImagesQuestion,
  missingImagePaths,
  missingImagesExportQuestion,
  type SaveDestination,
} from '../model/images';
import { exportFileName } from '../model/exportName';
import { parseDeck } from '../model/parse';
import { runExporter, type ExporterEntry } from '../plugins/host';
import { platform } from '../platform';
import { openFile, readImageFiles, requestFolder, saveExportedFile, saveFile } from './file';
import { writeFileUnlessAppIsQuitting } from './fileWrites';
import { deckHtml } from './images';

const dispatch = (msg: Msg) => useStore.getState().dispatch(msg);

const report = (what: string, e: unknown) =>
  platform.tell(`${what}できませんでした: ${e instanceof Error ? e.message : String(e)}`);

export async function openDeck() {
  if (isDirty(getModel()) && !(await platform.ask('保存していない変更があります。破棄して開きますか？'))) return;
  let result: Awaited<ReturnType<typeof openFile>>;
  try {
    result = await openFile();
    if (!result) return;
    dispatch({ type: 'DeckLoaded', deck: parseDeck(result.html), fileName: result.name, canReadFolder: result.canReadFolder });
  } catch (e) {
    await report('開く', e);
    return;
  }
  if (result.folderAlreadyGranted) await loadMissingImagesOfOpenedDeck();
}

async function loadMissingImagesOfOpenedDeck() {
  try {
    await loadMissingImages();
  } catch (e) {
    await report('画像の読み込みが', e);
  }
}

export async function grantFolderAccess() {
  try {
    if (!(await requestFolder())) return;
    const problems = await loadMissingImages();
    if (problems.length > 0) await platform.tell(`images/ から読めなかった画像が ${problems.length} 件あります（詳しくはコンソール）`);
  } catch (e) {
    await report('画像の読み込みが', e);
  }
}

async function loadMissingImages(): Promise<string[]> {
  const { deck, images } = getModel();
  const result = await readImageFiles(missingImagePaths(deck, images));
  if (result.openedAnotherFileWhileReading) return [];
  if (result.problems.length > 0) console.warn('images/ から読めなかった画像があります', result.problems);
  if (Object.keys(result.images).length > 0) dispatch({ type: 'ImagesAdded', images: result.images });
  return result.problems;
}

export const saveDeck = (saveAs = false) => writeFileUnlessAppIsQuitting(() => writeDeck(saveAs));

async function writeDeck(saveAs: boolean) {
  const { deck: deckAsOfSaveStart, fileName, images, canReadFolder } = getModel();
  try {
    const proceed = async (dest: SaveDestination) => {
      const lost = imagesLostBySave(deckAsOfSaveStart, images, dest);
      return lost.length === 0 || (await platform.ask(lostImagesQuestion(lost.length, canReadFolder)));
    };
    const saved = await saveFile(
      fileName,
      saveAs,
      imagesToWrite(deckAsOfSaveStart, images),
      (imagesWrittenToFolder) => deckHtml(deckAsOfSaveStart, images, imagesWrittenToFolder),
      proceed,
    );
    if (!saved) return;
    dispatch({ type: 'DeckSaved', deck: deckAsOfSaveStart, fileName: saved.name, canReadFolder: saved.canReadFolder });
    if (saved.embedded) await platform.tell('フォルダに書けないので、画像を deck.html の中に入れて保存しました');
  } catch (e) {
    await report('保存', e);
  }
}

export const exportDeck = (entry: ExporterEntry) => writeFileUnlessAppIsQuitting(() => writeExport(entry));

async function writeExport(entry: ExporterEntry) {
  const { deck, fileName, images, canReadFolder } = getModel();
  const missing = missingImagePaths(deck, images).length;
  if (missing > 0 && !(await platform.ask(missingImagesExportQuestion(missing, canReadFolder)))) return;
  const { exporter } = entry;
  try {
    await saveExportedFile(
      exportFileName(fileName, exporter.id, exporter.extension),
      { description: exporter.title, mimeType: exporter.mimeType, extension: exporter.extension },
      () => runExporter(entry, { deck, images: imagesToWrite(deck, images), fileName }),
    );
  } catch (e) {
    await report('書き出し', e);
  }
}
