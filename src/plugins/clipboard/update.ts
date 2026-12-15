import {
  currentSlide,
  deleteElement,
  edit,
  findElement,
  getPluginState,
  insertElement,
  isBusy,
  setPluginState,
  withNewIds,
  type Model,
  type Rect,
  type SlideElement,
} from '../../plugin-api';

export type ClipboardToken = string;

export type ClipboardMsg =
  | { type: 'clipboard/Copied'; token: ClipboardToken }
  | { type: 'clipboard/Cut'; token: ClipboardToken }
  | { type: 'clipboard/Pasted'; token: ClipboardToken };

type CopiedElementWithMeasuredRect = SlideElement;
type PastesSinceCopyBySlideId = Record<string, number>;
type FalseAfterCut = boolean;

interface ClipboardState {
  token: ClipboardToken;
  element: CopiedElementWithMeasuredRect;
  sourceSlideId: string;
  originalStaysOnSourceSlide: FalseAfterCut;
  pastesBySlide: PastesSinceCopyBySlideId;
}

const PLUGIN_NAME = 'clipboard';
const PASTE_SHIFT_PX = 40;

function isTokenString(value: unknown): value is ClipboardToken {
  return typeof value === 'string' && value !== '';
}

function isRecordOf(value: unknown, isField: (field: unknown) => boolean): boolean {
  return typeof value === 'object' && value !== null && Object.values(value).every(isField);
}

const isFiniteNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const isString = (value: unknown) => typeof value === 'string';
const isCount = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0;

function looksLikeElementEnoughToPaste(value: unknown): value is SlideElement {
  if (typeof value !== 'object' || value === null) return false;
  const el = value as Record<string, unknown>;
  return (
    typeof el.tag === 'string' &&
    (el.ph === undefined || typeof el.ph === 'string') &&
    isRecordOf(el.rect, isFiniteNumber) &&
    isRecordOf(el.attrs, isString) &&
    typeof el.style === 'string' &&
    typeof el.html === 'string'
  );
}

function clipboardStateOf(model: Model): ClipboardState | null {
  const state = getPluginState<unknown>(model, PLUGIN_NAME);
  if (typeof state !== 'object' || state === null) return null;
  const s = state as Record<string, unknown>;
  const fieldsOk =
    isTokenString(s.token) &&
    typeof s.sourceSlideId === 'string' &&
    typeof s.originalStaysOnSourceSlide === 'boolean' &&
    isRecordOf(s.pastesBySlide, isCount) &&
    looksLikeElementEnoughToPaste(s.element);
  return fieldsOk ? (state as ClipboardState) : null;
}

export function clipboardTokenOf(model: Model): ClipboardToken | null {
  return clipboardStateOf(model)?.token ?? null;
}

function measuredRectOrAsWritten(model: Model, el: SlideElement): Partial<Rect> {
  const box = model.boxes.find((b) => b.id === el.id);
  if (!box) return el.rect;
  return { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) };
}

function remember(model: Model, token: unknown, originalStaysOnSourceSlide: FalseAfterCut): Model | null {
  if (isBusy(model) || !isTokenString(token) || !model.selectedId) return null;
  const el = findElement(model, model.selectedId);
  if (!el) return null;
  const state: ClipboardState = {
    token,
    element: { ...el, rect: measuredRectOrAsWritten(model, el) },
    sourceSlideId: currentSlide(model).id,
    originalStaysOnSourceSlide,
    pastesBySlide: {},
  };
  return setPluginState(model, PLUGIN_NAME, state);
}

function pastesSoFarOn(state: ClipboardState, slideId: string): number {
  return Object.prototype.hasOwnProperty.call(state.pastesBySlide, slideId) ? state.pastesBySlide[slideId] : 0;
}

function shiftStepsToAvoidCoveringCopies(state: ClipboardState, slideId: string): number {
  const originalIsUnderneath = state.originalStaysOnSourceSlide && slideId === state.sourceSlideId;
  return pastesSoFarOn(state, slideId) + (originalIsUnderneath ? 1 : 0);
}

function shiftedButNotPastSlideEdge(origin: number | undefined, size: number | undefined, slideSize: number, by: number): number {
  const start = origin ?? 0;
  const lastStartKeepingWholeElementOnSlide = Math.max(start, slideSize - (size ?? 0));
  return Math.min(start + by, lastStartKeepingWholeElementOnSlide);
}

function shiftedInsideSlide(model: Model, rect: Partial<Rect>, steps: number): Partial<Rect> {
  const by = PASTE_SHIFT_PX * steps;
  return {
    ...rect,
    x: shiftedButNotPastSlideEdge(rect.x, rect.w, model.deck.width, by),
    y: shiftedButNotPastSlideEdge(rect.y, rect.h, model.deck.height, by),
  };
}

function paste(model: Model, token: unknown): Model {
  const state = clipboardStateOf(model);
  const slide = currentSlide(model);
  if (isBusy(model) || !state || !slide || token !== state.token) return model;
  const steps = shiftStepsToAvoidCoveringCopies(state, slide.id);
  const { result: element, nextId } = withNewIds(model, (newId) => ({
    ...state.element,
    id: newId(),
    rect: shiftedInsideSlide(model, state.element.rect, steps),
  }));
  const next = edit(model, insertElement(model.deck, slide.id, element));
  const pastesBySlide = { ...state.pastesBySlide, [slide.id]: pastesSoFarOn(state, slide.id) + 1 };
  return setPluginState({ ...next, nextId, selectedId: element.id }, PLUGIN_NAME, { ...state, pastesBySlide });
}

export function updateClipboard(model: Model, msg: ClipboardMsg): Model {
  switch (msg.type) {
    case 'clipboard/Copied':
      return remember(model, msg.token, true) ?? model;
    case 'clipboard/Cut': {
      const remembered = remember(model, msg.token, false);
      if (!remembered || !model.selectedId) return model;
      const removed = edit(remembered, deleteElement(model.deck, currentSlide(model).id, model.selectedId));
      return { ...removed, selectedId: null };
    }
    case 'clipboard/Pasted':
      return paste(model, msg.token);
  }
}
