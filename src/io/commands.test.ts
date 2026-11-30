import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileAccess } from './fileAccess';

const fake = vi.hoisted(() => {
  const files = {
    openFile: vi.fn(),
    requestFolder: vi.fn(),
    readImageFiles: vi.fn(),
    saveFile: vi.fn(),
    saveExportedFile: vi.fn(),
  };
  const platform = {
    kind: 'desktop',
    files,
    ask: vi.fn(),
    tell: vi.fn(),
    showWindowTitle: vi.fn(),
    guardCloseWhileUnsaved: vi.fn(),
  };
  return { files, platform };
});

vi.mock('../platform', () => ({ platform: fake.platform }));

const { openDeck, saveDeck, exportDeck } = await import('./commands');
const { getModel, useStore } = await import('../app/store');
const { parseDeck } = await import('../model/parse');
const { missingImagesExportQuestion, lostImagesQuestion } = await import('../model/images');

const DECK_USING_AN_IMAGE_NOT_LOADED_YET = `<!doctype html><html><head><meta name="slide-size" content="1920x1080"></head><body>
<template data-layout="blank"></template>
<section data-layout="blank"><img data-el src="images/aaaa.png" style="left:0px; top:0px; width:10px; height:10px"></section>
</body></html>`;

function loadDeck(fileName = 'a.html') {
  useStore.getState().dispatch({ type: 'DeckLoaded', deck: parseDeck(DECK_USING_AN_IMAGE_NOT_LOADED_YET), fileName, canReadFolder: false });
}

function makeUnsavedChange() {
  useStore.getState().dispatch({ type: 'SlideDuplicated', index: 0 });
}

const exporterEntry = {
  plugin: 'p',
  exporter: { id: 'txt', title: 'テキスト', extension: 'txt', mimeType: 'text/plain', export: () => new Blob(['x']) },
} as unknown as Parameters<typeof exportDeck>[0];

beforeEach(() => {
  vi.clearAllMocks();
  fake.platform.tell.mockResolvedValue(undefined);
  loadDeck();
});

describe('確かめる・知らせるは platform を通し、答えが Promise でも取り違えない（デスクトップ版の dialog は非同期）', () => {
  it('保存していない変更があり、破棄して開くかに「いいえ」と答えれば開かない', async () => {
    makeUnsavedChange();
    fake.platform.ask.mockResolvedValue(false);
    await openDeck();
    expect(fake.platform.ask).toHaveBeenCalledWith('保存していない変更があります。破棄して開きますか？');
    expect(fake.files.openFile).not.toHaveBeenCalled();
  });

  it('「はい」なら開く', async () => {
    makeUnsavedChange();
    fake.platform.ask.mockResolvedValue(true);
    fake.files.openFile.mockResolvedValue(null);
    await openDeck();
    expect(fake.files.openFile).toHaveBeenCalled();
  });

  it('保存していない変更が無ければ、確かめずに開く', async () => {
    fake.files.openFile.mockResolvedValue(null);
    await openDeck();
    expect(fake.platform.ask).not.toHaveBeenCalled();
    expect(fake.files.openFile).toHaveBeenCalled();
  });

  it('読み込めていない画像が別の場所では表示されなくなる保存は、確かめて「いいえ」ならやめる', async () => {
    fake.platform.ask.mockResolvedValue(false);
    const saveFile: FileAccess['saveFile'] = async (name, _saveAs, _images, _html, proceed) =>
      (await proceed({ overwritesOpenedFile: false, directlyInGrantedFolder: false })) ? { name, canReadFolder: false, embedded: false } : null;
    fake.files.saveFile.mockImplementation(saveFile);
    await saveDeck(true);
    expect(fake.platform.ask).toHaveBeenCalledWith(lostImagesQuestion(1, false));
    expect(getModel().fileName).toBe('a.html');
  });

  it('「はい」なら保存する', async () => {
    fake.platform.ask.mockResolvedValue(true);
    const saveFile: FileAccess['saveFile'] = async (_name, _saveAs, _images, _html, proceed) =>
      (await proceed({ overwritesOpenedFile: false, directlyInGrantedFolder: false })) ? { name: 'b.html', canReadFolder: false, embedded: false } : null;
    fake.files.saveFile.mockImplementation(saveFile);
    await saveDeck(true);
    expect(getModel().fileName).toBe('b.html');
  });

  it('画像を埋め込んで保存したことは platform で知らせる', async () => {
    fake.files.saveFile.mockResolvedValue({ name: 'a.html', canReadFolder: false, embedded: true });
    await saveDeck();
    expect(fake.platform.tell).toHaveBeenCalledWith('フォルダに書けないので、画像を deck.html の中に入れて保存しました');
  });

  it('読み込めていない画像がある書き出しは、確かめて「いいえ」ならやめる', async () => {
    fake.platform.ask.mockResolvedValue(false);
    await exportDeck(exporterEntry);
    expect(fake.platform.ask).toHaveBeenCalledWith(missingImagesExportQuestion(1, false));
    expect(fake.files.saveExportedFile).not.toHaveBeenCalled();
  });

  it('開けなかった理由は platform で知らせる', async () => {
    fake.files.openFile.mockRejectedValue(new Error('forbidden path'));
    await openDeck();
    expect(fake.platform.tell).toHaveBeenCalledWith('開くできませんでした: forbidden path');
  });

  it('開いた後で images/ を読めなくても、ファイルは開いたまま「画像の読み込みができませんでした」と知らせる（開けなかったとは言わない。audit-1 #2）', async () => {
    fake.files.openFile.mockResolvedValue({ html: DECK_USING_AN_IMAGE_NOT_LOADED_YET, name: 'b.html', canReadFolder: false, folderAlreadyGranted: true });
    fake.files.readImageFiles.mockRejectedValue(new Error('forbidden path'));
    await openDeck();
    expect(getModel().fileName).toBe('b.html');
    expect(fake.platform.tell).toHaveBeenCalledWith('画像の読み込みができませんでした: forbidden path');
    expect(fake.platform.tell).not.toHaveBeenCalledWith(expect.stringContaining('開くできませんでした'));
  });

  it('window.confirm と window.alert は使わない', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const alert = vi.spyOn(window, 'alert');
    makeUnsavedChange();
    fake.platform.ask.mockResolvedValue(true);
    fake.files.openFile.mockRejectedValue(new Error('x'));
    await openDeck();
    expect(confirm).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });
});
