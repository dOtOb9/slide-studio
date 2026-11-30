import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_IMAGE_BYTES, type SaveDestination } from '../model/images';
import { createDesktopFileAccess, type DesktopFileApis, type DialogFilter } from './desktopFiles';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const IMG_A = 'images/aaaa.png';
const IMG_B = 'images/bbbb.png';

function fakeDesktop() {
  const files = new Map<string, Uint8Array>();
  const folders = new Set<string>();
  const allowedFiles = new Set<string>();
  const allowedFolders = new Set<string>();
  const log: string[] = [];
  const openAnswers: (string | null)[] = [];
  const saveAnswers: (string | null)[] = [];
  const saveRequests: { defaultPath: string; filters: DialogFilter[] }[] = [];
  const openRequests: DialogFilter[][] = [];

  const isAllowed = (path: string) =>
    allowedFiles.has(path) || [...allowedFolders].some((folder) => path === folder || path.startsWith(`${folder}\\`));
  const forbidUnlessAllowed = (path: string) => {
    if (!isAllowed(path)) throw new Error(`forbidden path: ${path}`);
  };

  const apis: DesktopFileApis = {
    pickFileToOpen: async (filters) => {
      openRequests.push(filters);
      const path = openAnswers.shift() ?? null;
      if (path) allowedFiles.add(path);
      return path;
    },
    pickFileToSave: async (defaultPath, filters) => {
      saveRequests.push({ defaultPath, filters });
      const path = saveAnswers.shift() ?? null;
      if (path) allowedFiles.add(path);
      return path;
    },
    allowImagesFolderNextTo: async (deckPath) => {
      if (!allowedFiles.has(deckPath)) throw new Error(`not picked: ${deckPath}`);
      allowedFolders.add(`${deckPath.slice(0, deckPath.lastIndexOf('\\'))}\\images`);
      log.push(`allow ${deckPath}`);
    },
    readTextFile: async (path) => {
      forbidUnlessAllowed(path);
      const bytes = files.get(path);
      if (!bytes) throw new Error(`not found: ${path}`);
      return new TextDecoder().decode(bytes);
    },
    writeTextFile: async (path, text) => {
      forbidUnlessAllowed(path);
      files.set(path, new TextEncoder().encode(text));
      log.push(`write ${path}`);
    },
    fileSize: async (path) => {
      forbidUnlessAllowed(path);
      const bytes = files.get(path);
      if (!bytes) throw new Error(`not found: ${path}`);
      return bytes.length;
    },
    readFile: async (path) => {
      forbidUnlessAllowed(path);
      const bytes = files.get(path);
      if (!bytes) throw new Error(`not found: ${path}`);
      return bytes;
    },
    writeFile: async (path, bytes) => {
      forbidUnlessAllowed(path);
      files.set(path, bytes);
      log.push(`write ${path}`);
    },
    mkdir: async (path) => {
      forbidUnlessAllowed(path);
      folders.add(path);
      log.push(`mkdir ${path}`);
    },
    exists: async (path) => {
      forbidUnlessAllowed(path);
      return files.has(path) || folders.has(path);
    },
  };

  const putDeckWithImages = (folder: string, imageNames: string[]) => {
    files.set(`${folder}\\deck.html`, new TextEncoder().encode('<html>deck</html>'));
    if (imageNames.length > 0) folders.add(`${folder}\\images`);
    for (const name of imageNames) files.set(`${folder}\\images\\${name}`, PNG_BYTES);
  };

  return { apis, files, folders, log, openAnswers, saveAnswers, saveRequests, openRequests, putDeckWithImages };
}

const pngBlob = () => new Blob([PNG_BYTES], { type: 'image/png' });
const html = (imagesWrittenToFolder: boolean) => Promise.resolve(`<html>${imagesWrittenToFolder ? 'linked' : 'embedded'}</html>`);
const textOf = (bytes: Uint8Array | undefined) => (bytes ? new TextDecoder().decode(bytes) : undefined);
const alwaysProceed = async () => true;

async function openedAt(folder: string, imageNames: string[] = []) {
  const desktop = fakeDesktop();
  desktop.putDeckWithImages(folder, imageNames);
  const access = createDesktopFileAccess(desktop.apis);
  desktop.openAnswers.push(`${folder}\\deck.html`);
  const opened = await access.openFile();
  return { desktop, access, opened };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('デスクトップ版のファイルを開く（ダイアログは偽物、選んだファイルだけが fs のスコープに入る）', () => {
  it('選ばなければ何もしない', async () => {
    const desktop = fakeDesktop();
    expect(await createDesktopFileAccess(desktop.apis).openFile()).toBeNull();
  });

  it('HTML だけを選ばせる', async () => {
    const desktop = fakeDesktop();
    await createDesktopFileAccess(desktop.apis).openFile();
    expect(desktop.openRequests).toEqual([[{ name: 'スライド (HTML)', extensions: ['html', 'htm'] }]]);
  });

  it('選んだファイルの中身と名前を返し、フォルダは許可済み（フォルダへのアクセスのボタンを出さない）として返す', async () => {
    const { opened } = await openedAt('C:\\tmp\\a');
    expect(opened).toEqual({ html: '<html>deck</html>', name: 'deck.html', canReadFolder: false, folderAlreadyGranted: true });
  });

  it('開いたファイルの隣の images/ をスコープに入れてもらう', async () => {
    const { desktop } = await openedAt('C:\\tmp\\a');
    expect(desktop.log).toEqual(['allow C:\\tmp\\a\\deck.html']);
  });

  it('images/ をスコープに入れられなくても、ファイルは開き、理由をコンソールに出す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const desktop = fakeDesktop();
    desktop.putDeckWithImages('C:\\tmp\\a', []);
    const access = createDesktopFileAccess({ ...desktop.apis, allowImagesFolderNextTo: () => Promise.reject(new Error('denied')) });
    desktop.openAnswers.push('C:\\tmp\\a\\deck.html');
    expect((await access.openFile())?.name).toBe('deck.html');
    expect(warn).toHaveBeenCalled();
  });

  it('読めなければ例外を出し、前に開いていたファイルを宛先のまま残す', async () => {
    const { desktop, access } = await openedAt('C:\\tmp\\a');
    desktop.openAnswers.push('C:\\tmp\\missing\\deck.html');
    await expect(access.openFile()).rejects.toThrow('not found');
    await access.saveFile('deck.html', false, {}, html, alwaysProceed);
    expect(desktop.saveRequests).toEqual([]);
    expect(textOf(desktop.files.get('C:\\tmp\\a\\deck.html'))).toBe('<html>linked</html>');
  });

  it('フォルダへのアクセスを求められても、開いたファイルがあればもう許可済み', async () => {
    const { access } = await openedAt('C:\\tmp\\a');
    expect(await access.requestFolder()).toBe(true);
  });

  it('まだ何も開いていなければ、フォルダへのアクセスは求められない', async () => {
    await expect(createDesktopFileAccess(fakeDesktop().apis).requestFolder()).rejects.toThrow('開いたファイルの場所がわかりません');
  });
});

describe('デスクトップ版の images/ の読み込み', () => {
  it('開いたファイルの隣の images/ から読み、拡張子から型を付ける', async () => {
    const { access } = await openedAt('C:\\tmp\\a', ['aaaa.png']);
    const result = await access.readImageFiles([IMG_A]);
    expect(result.problems).toEqual([]);
    expect(result.openedAnotherFileWhileReading).toBe(false);
    expect(result.images[IMG_A]).toBeInstanceOf(File);
    expect(result.images[IMG_A].type).toBe('image/png');
    expect(new Uint8Array(await result.images[IMG_A].arrayBuffer())).toEqual(PNG_BYTES);
  });

  it('無い画像は「見つかりません」として、ほかは読む', async () => {
    const { access } = await openedAt('C:\\tmp\\a', ['aaaa.png']);
    const result = await access.readImageFiles([IMG_A, IMG_B]);
    expect(Object.keys(result.images)).toEqual([IMG_A]);
    expect(result.problems).toEqual([`${IMG_B}: 見つかりません`]);
  });

  it('images/ フォルダが無ければ、そう知らせる', async () => {
    const { access } = await openedAt('C:\\tmp\\a');
    expect((await access.readImageFiles([IMG_A])).problems).toEqual(['images/ フォルダがありません']);
  });

  it('空のファイルは読まずに理由を返す（ブラウザ版と同じ checkImageFile で確かめる）', async () => {
    const { desktop, access } = await openedAt('C:\\tmp\\a', ['aaaa.png']);
    desktop.files.set('C:\\tmp\\a\\images\\aaaa.png', new Uint8Array());
    const result = await access.readImageFiles([IMG_A]);
    expect(result.images).toEqual({});
    expect(result.problems).toEqual([`${IMG_A}: 空のファイルです`]);
  });

  it('50MB を超える images/ のファイルは、ブラウザ版と同じく中身を読まずに理由を返す（大きなファイルを IPC で丸ごと運ばない。audit-1 #1）', async () => {
    const desktop = fakeDesktop();
    desktop.putDeckWithImages('C:\\tmp\\a', ['huge.png', 'aaaa.png']);
    const readFile = vi.fn(desktop.apis.readFile);
    const sizeLooksHugeWithoutAllocating50MB = async (path: string) =>
      path.endsWith('huge.png') ? MAX_IMAGE_BYTES + 1 : desktop.apis.fileSize(path);
    const access = createDesktopFileAccess({ ...desktop.apis, readFile, fileSize: sizeLooksHugeWithoutAllocating50MB });
    desktop.openAnswers.push('C:\\tmp\\a\\deck.html');
    await access.openFile();
    const result = await access.readImageFiles(['images/huge.png', IMG_A]);
    expect(Object.keys(result.images)).toEqual([IMG_A]);
    expect(result.problems).toEqual(['images/huge.png: 大きすぎます（50MB まで）']);
    expect(readFile.mock.calls.map(([path]) => path)).toEqual(['C:\\tmp\\a\\images\\aaaa.png']);
  });

  it('ちょうど 50MB までは読む', async () => {
    const desktop = fakeDesktop();
    desktop.putDeckWithImages('C:\\tmp\\a', ['aaaa.png']);
    const access = createDesktopFileAccess({ ...desktop.apis, fileSize: async () => MAX_IMAGE_BYTES });
    desktop.openAnswers.push('C:\\tmp\\a\\deck.html');
    await access.openFile();
    expect(Object.keys((await access.readImageFiles([IMG_A])).images)).toEqual([IMG_A]);
  });

  it('何も開いていない・読む画像が無いときは何も読まない', async () => {
    const desktop = fakeDesktop();
    expect(await createDesktopFileAccess(desktop.apis).readImageFiles([IMG_A])).toEqual({
      images: {},
      problems: [],
      openedAnotherFileWhileReading: false,
    });
  });

  it('読んでいる間に別のファイルを開いたら、そのことを返す', async () => {
    const desktop = fakeDesktop();
    desktop.putDeckWithImages('C:\\tmp\\a', ['aaaa.png']);
    desktop.putDeckWithImages('C:\\tmp\\b', []);
    let releaseRead = () => {};
    const readHeldUntilAnotherFileOpens = new Promise<void>((resolve) => (releaseRead = resolve));
    const access = createDesktopFileAccess({
      ...desktop.apis,
      readFile: async (path) => {
        await readHeldUntilAnotherFileOpens;
        return desktop.apis.readFile(path);
      },
    });
    desktop.openAnswers.push('C:\\tmp\\a\\deck.html', 'C:\\tmp\\b\\deck.html');
    await access.openFile();
    const reading = access.readImageFiles([IMG_A]);
    await access.openFile();
    releaseRead();
    expect((await reading).openedAnotherFileWhileReading).toBe(true);
  });
});

describe('デスクトップ版の保存', () => {
  it('開いたファイルへの上書き保存は、ダイアログを出さず、images/ を作って画像を書き、HTML を最後に書く', async () => {
    const { desktop, access } = await openedAt('C:\\tmp\\a');
    desktop.log.length = 0;
    const saved = await access.saveFile('deck.html', false, { [IMG_A]: pngBlob() }, html, alwaysProceed);
    expect(saved).toEqual({ name: 'deck.html', canReadFolder: false, embedded: false });
    expect(desktop.saveRequests).toEqual([]);
    expect(desktop.log).toEqual([
      'allow C:\\tmp\\a\\deck.html',
      'mkdir C:\\tmp\\a\\images',
      'write C:\\tmp\\a\\images\\aaaa.png',
      'write C:\\tmp\\a\\deck.html',
    ]);
    expect(textOf(desktop.files.get('C:\\tmp\\a\\deck.html'))).toBe('<html>linked</html>');
    expect(desktop.files.get('C:\\tmp\\a\\images\\aaaa.png')).toEqual(PNG_BYTES);
  });

  it('images/ にもうある画像は書き直さない（名前が中身のハッシュなので）', async () => {
    const { desktop, access } = await openedAt('C:\\tmp\\a', ['aaaa.png']);
    desktop.log.length = 0;
    await access.saveFile('deck.html', false, { [IMG_A]: pngBlob() }, html, alwaysProceed);
    expect(desktop.log.filter((line) => line.startsWith('write'))).toEqual(['write C:\\tmp\\a\\deck.html']);
  });

  it('画像が無ければ images/ を作らない', async () => {
    const { desktop, access } = await openedAt('C:\\tmp\\a');
    await access.saveFile('deck.html', false, {}, html, alwaysProceed);
    expect(desktop.folders.has('C:\\tmp\\a\\images')).toBe(false);
  });

  it('上書き保存の行き先は「開いたファイルそのもの」として確かめてもらう', async () => {
    const { access } = await openedAt('C:\\tmp\\a');
    const proceed = vi.fn(async (dest: SaveDestination) => Boolean(dest));
    await access.saveFile('deck.html', false, {}, html, proceed);
    expect(proceed).toHaveBeenCalledWith({ overwritesOpenedFile: true, directlyInGrantedFolder: true });
  });

  it('まだ開いていなければ保存先を選ばせ（提案する名前・HTML だけ）、選んだ場所に保存する', async () => {
    const desktop = fakeDesktop();
    const access = createDesktopFileAccess(desktop.apis);
    desktop.saveAnswers.push('C:\\tmp\\new\\deck.html');
    const saved = await access.saveFile('sample-deck.html', false, {}, html, alwaysProceed);
    expect(desktop.saveRequests).toEqual([
      { defaultPath: 'sample-deck.html', filters: [{ name: 'スライド (HTML)', extensions: ['html', 'htm'] }] },
    ]);
    expect(saved?.name).toBe('deck.html');
    expect(textOf(desktop.files.get('C:\\tmp\\new\\deck.html'))).toBe('<html>linked</html>');
  });

  it('保存先を選ばなければ、確かめずに何もしない', async () => {
    const desktop = fakeDesktop();
    const proceed = vi.fn(async () => true);
    expect(await createDesktopFileAccess(desktop.apis).saveFile('a.html', false, {}, html, proceed)).toBeNull();
    expect(proceed).not.toHaveBeenCalled();
  });

  it('名前を付けて保存は、開いたファイルのフォルダから選ばせる', async () => {
    const { desktop, access } = await openedAt('C:\\tmp\\a');
    await access.saveFile('deck.html', true, {}, html, alwaysProceed);
    expect(desktop.saveRequests[0].defaultPath).toBe('C:\\tmp\\a\\deck.html');
  });

  it('別のフォルダへの名前を付けて保存は、そのとおりに確かめ、やめれば何も書かない', async () => {
    const { desktop, access } = await openedAt('C:\\tmp\\a');
    desktop.saveAnswers.push('C:\\tmp\\c\\copy.html');
    desktop.log.length = 0;
    const proceed = vi.fn(async () => false);
    expect(await access.saveFile('deck.html', true, { [IMG_A]: pngBlob() }, html, proceed)).toBeNull();
    expect(proceed).toHaveBeenCalledWith({ overwritesOpenedFile: false, directlyInGrantedFolder: false });
    expect(desktop.log).toEqual([]);
  });

  it('同じフォルダへの名前を付けて保存は、images/ を共有するので「許可済みのフォルダの直下」として確かめる', async () => {
    const { desktop, access } = await openedAt('C:\\tmp\\a');
    desktop.saveAnswers.push('C:\\tmp\\a\\copy.html');
    const proceed = vi.fn(async () => true);
    await access.saveFile('deck.html', true, {}, html, proceed);
    expect(proceed).toHaveBeenCalledWith({ overwritesOpenedFile: false, directlyInGrantedFolder: true });
  });

  it('名前を付けて保存したあとは、新しい場所が上書き保存の宛先で、images/ もそこから読む', async () => {
    const { desktop, access } = await openedAt('C:\\tmp\\a');
    desktop.saveAnswers.push('C:\\tmp\\c\\copy.html');
    await access.saveFile('deck.html', true, { [IMG_A]: pngBlob() }, html, alwaysProceed);
    await access.saveFile('copy.html', false, {}, html, alwaysProceed);
    expect(desktop.saveRequests).toHaveLength(1);
    expect(desktop.files.get('C:\\tmp\\c\\images\\aaaa.png')).toEqual(PNG_BYTES);
    expect(Object.keys((await access.readImageFiles([IMG_A])).images)).toEqual([IMG_A]);
  });

  it('images/ をスコープに入れられなくても、もう書ける場所なら images/ に書く（理由はコンソールに出す）', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const desktop = fakeDesktop();
    desktop.putDeckWithImages('C:\\tmp\\a', []);
    desktop.openAnswers.push('C:\\tmp\\a\\deck.html');
    const opener = createDesktopFileAccess(desktop.apis);
    await opener.openFile();
    const access = createDesktopFileAccess({ ...desktop.apis, allowImagesFolderNextTo: () => Promise.reject(new Error('denied')) });
    desktop.openAnswers.push('C:\\tmp\\a\\deck.html');
    await access.openFile();
    const saved = await access.saveFile('deck.html', false, { [IMG_A]: pngBlob() }, html, alwaysProceed);
    expect(saved?.embedded).toBe(false);
    expect(desktop.files.get('C:\\tmp\\a\\images\\aaaa.png')).toEqual(PNG_BYTES);
    expect(warn).toHaveBeenCalled();
  });

  it('images/ に書けなければ、画像を HTML に埋め込んで保存し、そのことを返す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const desktop = fakeDesktop();
    desktop.putDeckWithImages('C:\\tmp\\a', []);
    const access = createDesktopFileAccess({ ...desktop.apis, mkdir: () => Promise.reject(new Error('disk full')) });
    desktop.openAnswers.push('C:\\tmp\\a\\deck.html');
    await access.openFile();
    const saved = await access.saveFile('deck.html', false, { [IMG_A]: pngBlob() }, html, alwaysProceed);
    expect(saved?.embedded).toBe(true);
    expect(textOf(desktop.files.get('C:\\tmp\\a\\deck.html'))).toBe('<html>embedded</html>');
    expect(warn).toHaveBeenCalled();
  });

  it('HTML を書けなければ例外を出し、上書き保存の宛先を変えない', async () => {
    const desktop = fakeDesktop();
    desktop.putDeckWithImages('C:\\tmp\\a', []);
    const writeTextFile = vi.fn<DesktopFileApis['writeTextFile']>(() => Promise.reject(new Error('locked')));
    const access = createDesktopFileAccess({ ...desktop.apis, writeTextFile });
    desktop.openAnswers.push('C:\\tmp\\a\\deck.html');
    await access.openFile();
    desktop.saveAnswers.push('C:\\tmp\\c\\copy.html');
    await expect(access.saveFile('deck.html', true, {}, html, alwaysProceed)).rejects.toThrow('locked');
    await expect(access.saveFile('deck.html', false, {}, html, alwaysProceed)).rejects.toThrow('locked');
    expect(desktop.saveRequests).toHaveLength(1);
    expect(writeTextFile.mock.calls.map(([path]) => path)).toEqual(['C:\\tmp\\c\\copy.html', 'C:\\tmp\\a\\deck.html']);
  });
});

describe('デスクトップ版の書き出し（発表用 HTML など）', () => {
  const type = { description: '発表用 HTML', mimeType: 'text/html', extension: 'html' };

  it('保存先を選ばせ（その形式の拡張子だけ）、選んでから中身を作って書く', async () => {
    const { desktop, access } = await openedAt('C:\\tmp\\a');
    desktop.saveAnswers.push('C:\\tmp\\a\\deck-slideshow.html');
    const order: string[] = [];
    const makeBlob = vi.fn(async () => {
      order.push(`make after ${desktop.saveRequests.length} picker`);
      return new Blob(['<html>show</html>'], { type: 'text/html' });
    });
    expect(await access.saveExportedFile('deck-slideshow.html', type, makeBlob)).toBe(true);
    expect(desktop.saveRequests).toEqual([
      { defaultPath: 'C:\\tmp\\a\\deck-slideshow.html', filters: [{ name: '発表用 HTML', extensions: ['html'] }] },
    ]);
    expect(order).toEqual(['make after 1 picker']);
    expect(textOf(desktop.files.get('C:\\tmp\\a\\deck-slideshow.html'))).toBe('<html>show</html>');
  });

  it('選ばなければ中身を作らずにやめる', async () => {
    const desktop = fakeDesktop();
    const makeBlob = vi.fn(async () => new Blob(['x']));
    expect(await createDesktopFileAccess(desktop.apis).saveExportedFile('a.txt', type, makeBlob)).toBe(false);
    expect(makeBlob).not.toHaveBeenCalled();
  });

  it('書き出しは上書き保存の宛先を変えない', async () => {
    const { desktop, access } = await openedAt('C:\\tmp\\a');
    desktop.saveAnswers.push('C:\\tmp\\a\\deck-slideshow.html');
    await access.saveExportedFile('deck-slideshow.html', type, async () => new Blob(['x']));
    await access.saveFile('deck.html', false, {}, html, alwaysProceed);
    expect(textOf(desktop.files.get('C:\\tmp\\a\\deck.html'))).toBe('<html>linked</html>');
  });
});
