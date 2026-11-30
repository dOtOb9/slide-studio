import { describe, expect, it } from 'vitest';
import { childPath, fileNameOf, folderOf } from './desktopPaths';

describe('デスクトップ版のパスの扱い（Windows の \\ と、ほかの OS の / のどちらでも）', () => {
  it('ファイルのあるフォルダ', () => {
    expect(folderOf('C:\\tmp\\a\\deck.html')).toBe('C:\\tmp\\a');
    expect(folderOf('/home/u/a/deck.html')).toBe('/home/u/a');
  });

  it('ファイルの名前', () => {
    expect(fileNameOf('C:\\tmp\\a\\deck.html')).toBe('deck.html');
    expect(fileNameOf('/home/u/a/deck.html')).toBe('deck.html');
  });

  it('フォルダの中の名前は、そのフォルダの区切りでつなぐ', () => {
    expect(childPath('C:\\tmp\\a', 'images')).toBe('C:\\tmp\\a\\images');
    expect(childPath('/home/u/a', 'images')).toBe('/home/u/a/images');
  });

  it('ドライブの直下でも区切りを重ねない', () => {
    expect(folderOf('C:\\deck.html')).toBe('C:\\');
    expect(childPath('C:\\', 'images')).toBe('C:\\images');
    expect(folderOf('/deck.html')).toBe('/');
    expect(childPath('/', 'images')).toBe('/images');
  });
});
