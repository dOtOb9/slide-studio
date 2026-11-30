import { table } from './plugin';

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initModel } from '../../app/model';
import { parseDeck } from '../../model/parse';
import sample from '../../samples/sample-deck.html?raw';
import { registerPlugin } from '../host';
import { leftShiftToStayInsideWindow, WINDOW_EDGE_GAP_PX } from './insideWindow';
import { TableToolbar } from './TableToolbar';

registerPlugin(table, 'builtin');

describe('leftShiftToStayInsideWindow（main の合流の確認 #2）', () => {
  it('窓に収まっていれば動かさない', () => {
    expect(leftShiftToStayInsideWindow({ left: 628, width: 201 }, 1280)).toBe(0);
  });

  it('右にはみ出すなら、右端が窓の右端から WINDOW_EDGE_GAP_PX 内側に来るまで左へずらす', () => {
    const shift = leftShiftToStayInsideWindow({ left: 968, width: 201 }, 1100);
    expect(968 - shift + 201).toBe(1100 - WINDOW_EDGE_GAP_PX);
  });

  it('窓より広いパネルは、左端を窓の左端から WINDOW_EDGE_GAP_PX のところで止める（左の外へは出さない）', () => {
    const shift = leftShiftToStayInsideWindow({ left: 100, width: 300 }, 300);
    expect(100 - shift).toBe(WINDOW_EDGE_GAP_PX);
  });

  it('左端がもともと余白より左にあっても、右へは動かさない', () => {
    expect(leftShiftToStayInsideWindow({ left: 4, width: 100 }, 400)).toBe(0);
  });
});

describe('表のピッカーを窓の内側に置く（main の合流の確認 #2）', () => {
  const PICKER_WIDTH = 201;
  const BUTTON_LEFT = 968;
  const WINDOW_WIDTH = 1100;
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('innerWidth', WINDOW_WIDTH);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(BUTTON_LEFT, 40, 34, 34));
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(PICKER_WIDTH);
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

  const picker = () => container.querySelector<HTMLElement>('.table-picker-panel')!;

  it('ボタンが窓の右端に近いと、ピッカーの右端が窓の内側に来るように左へずらして開く', () => {
    act(() => root.render(createElement(TableToolbar, { model: initModel(parseDeck(sample), 't.html'), dispatch: () => {} })));
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label^="表を挿入"]')!.click());
    const expectedShift = BUTTON_LEFT + PICKER_WIDTH - (WINDOW_WIDTH - WINDOW_EDGE_GAP_PX);
    expect(picker().style.left).toBe(`${-expectedShift}px`);
  });

  it('窓の幅が変わったら置き直す', () => {
    act(() => root.render(createElement(TableToolbar, { model: initModel(parseDeck(sample), 't.html'), dispatch: () => {} })));
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label^="表を挿入"]')!.click());
    act(() => {
      vi.stubGlobal('innerWidth', 2000);
      window.dispatchEvent(new Event('resize'));
    });
    expect(picker().style.left).toBe('0px');
  });
});
