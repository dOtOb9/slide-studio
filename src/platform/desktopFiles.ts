import type { FileAccess, ImageFilesRead } from '../io/fileAccess';
import { checkImageFile, IMAGE_DIR, mimeTypeOf, tooLargeImageReason, type SaveDestination } from '../model/images';
import { childPath, fileNameOf, folderOf } from './desktopPaths';

export interface DialogFilter {
  name: string;
  extensions: string[];
}

export interface DesktopFileApis {
  pickFileToOpen(filters: DialogFilter[]): Promise<string | null>;
  pickFileToSave(defaultPath: string, filters: DialogFilter[]): Promise<string | null>;
  allowImagesFolderNextTo(deckPath: string): Promise<void>;
  readTextFile(path: string): Promise<string>;
  writeTextFile(path: string, text: string): Promise<void>;
  fileSize(path: string): Promise<number>;
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, bytes: Uint8Array): Promise<void>;
  mkdir(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
}

const DECK_FILTERS: DialogFilter[] = [{ name: 'スライド (HTML)', extensions: ['html', 'htm'] }];

const fileNameInImageDir = (checkedImagePath: string) => checkedImagePath.slice(IMAGE_DIR.length + 1);

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

export function createDesktopFileAccess(apis: DesktopFileApis): FileAccess {
  let overwriteTargetOutsideModel: string | null = null;

  const imageDirNextTo = (deckPath: string) => childPath(folderOf(deckPath), IMAGE_DIR);

  const suggestedPathNextToOpenedFile = (name: string) =>
    overwriteTargetOutsideModel ? childPath(folderOf(overwriteTargetOutsideModel), name) : name;

  async function widenScopeToImagesFolderNextToButGoOnIfRefused(deckPath: string) {
    try {
      await apis.allowImagesFolderNextTo(deckPath);
    } catch (e) {
      console.warn('ファイルの隣の images/ を読み書きできるようにできませんでした（もう許可されていれば、そのまま読み書きします）', e);
    }
  }

  async function writeImageFilesSkippingExistingSinceNameIsContentHash(deckPath: string, images: Record<string, Blob>) {
    await widenScopeToImagesFolderNextToButGoOnIfRefused(deckPath);
    const imageDir = imageDirNextTo(deckPath);
    await apis.mkdir(imageDir);
    for (const [path, blob] of Object.entries(images)) {
      const filePath = childPath(imageDir, fileNameInImageDir(path));
      if (await apis.exists(filePath)) continue;
      await apis.writeFile(filePath, await bytesOf(blob));
    }
  }

  async function readOneImage(imageDir: string, path: string): Promise<{ image: File } | { problem: string }> {
    const filePath = childPath(imageDir, fileNameInImageDir(path));
    if (!(await apis.exists(filePath))) return { problem: `${path}: 見つかりません` };
    const tooLargeToCarryOverIpc = tooLargeImageReason(await apis.fileSize(filePath));
    if (tooLargeToCarryOverIpc) return { problem: `${path}: ${tooLargeToCarryOverIpc}` };
    const bytes = await apis.readFile(filePath);
    const image = new File([new Uint8Array(bytes)], fileNameInImageDir(path), { type: mimeTypeOf(path) ?? '' });
    const problem = checkImageFile(image);
    return problem ? { problem: `${path}: ${problem}` } : { image };
  }

  return {
    async openFile() {
      const path = await apis.pickFileToOpen(DECK_FILTERS);
      if (!path) return null;
      const html = await apis.readTextFile(path);
      await widenScopeToImagesFolderNextToButGoOnIfRefused(path);
      overwriteTargetOutsideModel = path;
      return { html, name: fileNameOf(path), canReadFolder: false, folderAlreadyGranted: true };
    },

    async requestFolder() {
      if (!overwriteTargetOutsideModel) throw new Error('開いたファイルの場所がわかりません');
      return true;
    },

    async readImageFiles(paths): Promise<ImageFilesRead> {
      const images: Record<string, Blob> = {};
      const problems: string[] = [];
      const deckPath = overwriteTargetOutsideModel;
      const openedAnotherFile = () => overwriteTargetOutsideModel !== deckPath;
      if (!deckPath || paths.length === 0) return { images, problems, openedAnotherFileWhileReading: false };
      const imageDir = imageDirNextTo(deckPath);
      if (!(await apis.exists(imageDir))) {
        return { images, problems: [`${IMAGE_DIR}/ フォルダがありません`], openedAnotherFileWhileReading: openedAnotherFile() };
      }
      for (const path of paths) {
        try {
          const result = await readOneImage(imageDir, path);
          if ('image' in result) images[path] = result.image;
          else problems.push(result.problem);
        } catch (e) {
          problems.push(`${path}: ${String(e)}`);
        }
      }
      return { images, problems, openedAnotherFileWhileReading: openedAnotherFile() };
    },

    async saveFile(name, saveAs, images, html, proceed) {
      const opened = overwriteTargetOutsideModel;
      const showsPicker = saveAs || !opened;
      const target = showsPicker ? await apis.pickFileToSave(suggestedPathNextToOpenedFile(name), DECK_FILTERS) : opened;
      if (!target) return null;
      const destination: SaveDestination = {
        overwritesOpenedFile: target === opened,
        directlyInGrantedFolder: opened !== null && folderOf(target) === folderOf(opened),
      };
      if (!(await proceed(destination))) return null;
      let imagesWrittenToFolder = true;
      if (Object.keys(images).length > 0) {
        try {
          await writeImageFilesSkippingExistingSinceNameIsContentHash(target, images);
        } catch (e) {
          console.warn('images/ に画像を書けなかったので、deck.html に埋め込みます', e);
          imagesWrittenToFolder = false;
        }
      }
      const htmlWrittenLastEvenIfImagesFailed = await html(imagesWrittenToFolder);
      await apis.writeTextFile(target, htmlWrittenLastEvenIfImagesFailed);
      overwriteTargetOutsideModel = target;
      return { name: fileNameOf(target), canReadFolder: false, embedded: !imagesWrittenToFolder };
    },

    async saveExportedFile(suggestedName, type, makeBlobAfterPickerSoUserActivationIsNotSpentOnExporting) {
      const target = await apis.pickFileToSave(suggestedPathNextToOpenedFile(suggestedName), [
        { name: type.description, extensions: [type.extension] },
      ]);
      if (!target) return false;
      const blob = await makeBlobAfterPickerSoUserActivationIsNotSpentOnExporting();
      await apis.writeFile(target, await bytesOf(blob));
      return true;
    },
  };
}
