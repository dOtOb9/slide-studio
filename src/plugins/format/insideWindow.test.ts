import { format } from './plugin';

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initModel, type Model } from '../../app/model';
import { update } from '../../app/update';
import { parseDeck } from '../../model/parse';
import sample from '../../samples/sample-deck.html?raw';
import { registerPlugin } from '../host';
import { FormatToolbar } from './FormatToolbar';
import { leftShiftToStayInsideWindow, WINDOW_EDGE_GAP_PX } from './insideWindow';

registerPlugin(format, 'builtin');

describe('leftShiftToStayInsideWindow（main の合流の確認 #2）', () => {
  it('窓に収まっていれば動かさない', () => {
    expect(leftShiftToStayInsideWindow({ left: 100, width: 288 }, 1280)).toBe(0);
  });

  it('右にはみ出すなら、右端が窓の右端から WINDOW_EDGE_GAP_PX 内側に来るまで左へずらす', () => {
    const shift = leftShiftToStayInsideWindow({ left: 1231, width: 288 }, 1400);
    expect(1231 - shift + 288).toBe(1400 - WINDOW_EDGE_GAP_PX);
  });

  it('窓より広いパネルは、左端を窓の左端から WINDOW_EDGE_GAP_PX のところで止める（左の外へは出さない）', () => {
    const shift = leftShiftToStayInsideWindow({ left: 200, width: 500 }, 400);
    expect(200 - shift).toBe(WINDOW_EDGE_GAP_PX);
  });

  it('左端がもともと余白より左にあっても、右へは動かさない', () => {
    expect(leftShiftToStayInsideWindow({ left: 4, width: 100 }, 400)).toBe(0);
  });
});

describe('色のパレットを窓の内側に置く（main の合流の確認 #2）', () => {
  const PALETTE_WIDTH = 288;
  const BUTTON_LEFT = 1231;
  const WINDOW_WIDTH = 1400;
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('innerWidth', WINDOW_WIDTH);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(BUTTON_LEFT, 40, 34, 34));
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(PALETTE_WIDTH);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function selectingCircle(): Model {
    const m = update(initModel(parseDeck(sample), 't.html'), { type: 'SlideSelected', index: 2 });
    return update(m, { type: 'ElementSelected', id: m.deck.slides[2].elements[2].id });
  }

  const palette = () => container.querySelector<HTMLElement>('.format-palette')!;

  it('ボタンが窓の右端に近いと、パレットの右端が窓の内側に来るように左へずらして開く', () => {
    act(() => root.render(createElement(FormatToolbar, { model: selectingCircle(), dispatch: () => {} })));
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="文字の色"]')!.click());
    const expectedShift = BUTTON_LEFT + PALETTE_WIDTH - (WINDOW_WIDTH - WINDOW_EDGE_GAP_PX);
    expect(palette().style.left).toBe(`${-expectedShift}px`);
  });

  it('窓の幅が変わったら置き直す', () => {
    act(() => root.render(createElement(FormatToolbar, { model: selectingCircle(), dispatch: () => {} })));
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="塗り"]')!.click());
    act(() => {
      vi.stubGlobal('innerWidth', 2000);
      window.dispatchEvent(new Event('resize'));
    });
    expect(palette().style.left).toBe('0px');
  });
});
