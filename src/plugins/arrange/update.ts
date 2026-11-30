import { currentSlide, edit, findElement, isBusy, moveElement, updateElement, type Model, type Rect } from '../../plugin-api';

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export type RestackMove = 'front' | 'forward' | 'backward' | 'back';

export type ArrangeMsg = { type: 'arrange/Aligned'; edge: AlignEdge } | { type: 'arrange/Restacked'; to: RestackMove };

type MeasuredAfterRender = Rect;
type SlideSize = { width: number; height: number };

function measuredBoxOfSelection(model: Model): MeasuredAfterRender | null {
  if (isBusy(model) || !model.selectedId) return null;
  if (!findElement(model, model.selectedId)) return null;
  return model.boxes.find((b) => b.id === model.selectedId) ?? null;
}

export function canAlign(model: Model): boolean {
  return measuredBoxOfSelection(model) !== null;
}

function alignedPosition(edge: AlignEdge, box: MeasuredAfterRender, slide: SlideSize): Partial<Rect> | null {
  switch (edge) {
    case 'left':
      return { x: 0 };
    case 'center':
      return { x: Math.round((slide.width - box.w) / 2) };
    case 'right':
      return { x: slide.width - box.w };
    case 'top':
      return { y: 0 };
    case 'middle':
      return { y: Math.round((slide.height - box.h) / 2) };
    case 'bottom':
      return { y: slide.height - box.h };
    default:
      return null;
  }
}

function alreadyThere(box: MeasuredAfterRender, target: Partial<Rect>): boolean {
  return (target.x ?? box.x) === box.x && (target.y ?? box.y) === box.y;
}

type IndexFromBackmost = number;

function restackedIndex(to: unknown, from: IndexFromBackmost, count: number): IndexFromBackmost | null {
  switch (to) {
    case 'front':
      return count - 1;
    case 'forward':
      return Math.min(from + 1, count - 1);
    case 'backward':
      return Math.max(from - 1, 0);
    case 'back':
      return 0;
    default:
      return null;
  }
}

type Restack = { slideId: string; elementId: string; toIndexAfterRemoval: IndexFromBackmost };

function restackOfSelection(model: Model, to: unknown): Restack | null {
  const slide = currentSlide(model);
  if (isBusy(model) || !model.selectedId || !slide) return null;
  const from = slide.elements.findIndex((e) => e.id === model.selectedId);
  if (from < 0) return null;
  const target = restackedIndex(to, from, slide.elements.length);
  if (target === null || target === from) return null;
  return { slideId: slide.id, elementId: model.selectedId, toIndexAfterRemoval: target };
}

export function canRestack(model: Model, to: unknown): boolean {
  return restackOfSelection(model, to) !== null;
}

export function updateArrange(model: Model, msg: ArrangeMsg): Model {
  switch (msg.type) {
    case 'arrange/Aligned': {
      const box = measuredBoxOfSelection(model);
      const slide = currentSlide(model);
      if (!box || !slide || !model.selectedId) return model;
      const target = alignedPosition(msg.edge, box, model.deck);
      if (!target || alreadyThere(box, target)) return model;
      return edit(model, updateElement(model.deck, slide.id, model.selectedId, { rect: target }));
    }
    case 'arrange/Restacked': {
      const restack = restackOfSelection(model, msg.to);
      if (!restack) return model;
      return edit(model, moveElement(model.deck, restack.slideId, restack.elementId, restack.toIndexAfterRemoval));
    }
  }
}
