import { describe, expect, it } from 'vitest';
import { windowTitle } from './windowTitle';

describe('ウィンドウのタイトル', () => {
  it('「ファイル名 - アプリの名前」', () => {
    expect(windowTitle('deck.html', false, 'Slide Studio 0.1.1')).toBe('deck.html - Slide Studio 0.1.1');
  });

  it('保存していない変更があれば先頭に ● を付ける', () => {
    expect(windowTitle('deck.html', true, 'Slide Studio 0.1.1')).toBe('● deck.html - Slide Studio 0.1.1');
  });
});
