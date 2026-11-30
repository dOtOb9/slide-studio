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
type PastesSinceCopy = number;

interface ClipboardState {
  token: ClipboardToken;
  element: CopiedElementWithMeasuredRect;
  pastes: PastesSinceCopy;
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
  const pastesIsCount = typeof s.pastes === 'number' && Number.isInteger(s.pastes) && s.pastes >= 0;
  if (!isTokenString(s.token) || !pastesIsCount || !looksLikeElementEnoughToPaste(s.element)) return null;
  return state as ClipboardState;
}

export function clipboardTokenOf(model: Model): ClipboardToken | null {
  return clipboardStateOf(model)?.token ?? null;
}

function measuredRectOrAsWritten(model: Model, el: SlideElement): Partial<Rect> {
  const box = model.boxes.find((b) => b.id === el.id);
  if (!box) return el.rect;
  return { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) };
}

function remember(model: Model, token: unknown): Model | null {
  if (isBusy(model) || !isTokenString(token) || !model.selectedId) return null;
  const el = findElement(model, model.selectedId);
  if (!el) return null;
  const state: ClipboardState = { token, element: { ...el, rect: measuredRectOrAsWritten(model, el) }, pastes: 0 };
  return setPluginState(model, PLUGIN_NAME, state);
}

function shifted(rect: Partial<Rect>, times: number): Partial<Rect> {
  const by = PASTE_SHIFT_PX * times;
  return { ...rect, x: (rect.x ?? 0) + by, y: (rect.y ?? 0) + by };
}

function paste(model: Model, token: unknown): Model {
  const state = clipboardStateOf(model);
  const slide = currentSlide(model);
  if (isBusy(model) || !state || !slide || token !== state.token) return model;
  const pastes = state.pastes + 1;
  const { result: element, nextId } = withNewIds(model, (newId) => ({
    ...state.element,
    id: newId(),
    rect: shifted(state.element.rect, pastes),
  }));
  const next = edit(model, insertElement(model.deck, slide.id, element));
  return setPluginState({ ...next, nextId, selectedId: element.id }, PLUGIN_NAME, { ...state, pastes });
}

export function updateClipboard(model: Model, msg: ClipboardMsg): Model {
  switch (msg.type) {
    case 'clipboard/Copied':
      return remember(model, msg.token) ?? model;
    case 'clipboard/Cut': {
      const remembered = remember(model, msg.token);
      if (!remembered || !model.selectedId) return model;
      const removed = edit(remembered, deleteElement(model.deck, currentSlide(model).id, model.selectedId));
      return { ...removed, selectedId: null };
    }
    case 'clipboard/Pasted':
      return paste(model, msg.token);
  }
}
