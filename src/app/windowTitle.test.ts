import { describe, expect, it } from 'vitest';
import { windowTitle } from './windowTitle';

describe('ウィンドウのタイトル', () => {
  it('版が無ければ今までどおり「ファイル名 - Slide Studio」', () => {
    expect(windowTitle('deck.html', false, null)).toBe('deck.html - Slide Studio');
  });

  it('版が無くても、保存していない変更があれば先頭に ● を付ける', () => {
    expect(windowTitle('deck.html', true, null)).toBe('● deck.html - Slide Studio');
  });

  it('版があればアプリの名前の後ろに出す', () => {
    expect(windowTitle('deck.html', false, '0.1.1')).toBe('deck.html - Slide Studio 0.1.1');
  });

  it('版があっても ● とファイル名の出し方は変わらない', () => {
    expect(windowTitle('deck.html', true, '0.1.1')).toBe('● deck.html - Slide Studio 0.1.1');
  });
});
