import { currentSlide, edit, insertElement, isBusy, withNewIds, type Model, type SlideElement } from '../../plugin-api';

export type ShapeKind = 'text' | 'rect' | 'ellipse' | 'arrow' | 'roundrect' | 'triangle' | 'star' | 'callout' | 'line';

export type ShapesMsg = { type: 'shapes/Inserted'; shape: ShapeKind };

type Template = Omit<SlideElement, 'id' | 'rect'> & { w: number; h: number };

const FILL = 'background:#4c6ef5';

function filledDiv(shape: ShapeKind, outline: string, w: number, h: number): Template {
  return { tag: 'div', attrs: { 'data-shape': shape }, style: `${FILL}; ${outline}`, html: '', w, h };
}

function polygonInPercentOfSize(points: [number, number][]): string {
  return `clip-path:polygon(${points.map(([x, y]) => `${x}% ${y}%`).join(', ')})`;
}

const TRIANGLE_POINTS: [number, number][] = [
  [50, 0],
  [100, 100],
  [0, 100],
];

const FIVE_POINTED_STAR_POINTS: [number, number][] = [
  [50, 0],
  [61, 35],
  [98, 35],
  [68, 57],
  [79, 91],
  [50, 70],
  [21, 91],
  [32, 57],
  [2, 35],
  [39, 35],
];

const CALLOUT_BODY_BOTTOM = 75;
const CALLOUT_POINTS: [number, number][] = [
  [0, 0],
  [100, 0],
  [100, CALLOUT_BODY_BOTTOM],
  [45, CALLOUT_BODY_BOTTOM],
  [20, 100],
  [25, CALLOUT_BODY_BOTTOM],
  [0, CALLOUT_BODY_BOTTOM],
];

const TEMPLATES: Record<ShapeKind, Template> = {
  text: { tag: 'div', attrs: {}, style: 'font-size:40px', html: 'テキスト', w: 600, h: 80 },
  rect: { tag: 'div', attrs: { 'data-shape': 'rect' }, style: FILL, html: '', w: 400, h: 300 },
  ellipse: filledDiv('ellipse', 'border-radius:50%', 300, 300),
  arrow: {
    tag: 'svg',
    attrs: { 'data-shape': 'arrow', viewBox: '0 0 100 20', preserveAspectRatio: 'none' },
    style: '',
    html: '<path d="M0 10 H88 M80 2 L96 10 L80 18" fill="none" stroke="#1f2933" stroke-width="4" vector-effect="non-scaling-stroke"/>',
    w: 400,
    h: 80,
  },
  roundrect: filledDiv('roundrect', 'border-radius:40px', 400, 300),
  triangle: filledDiv('triangle', polygonInPercentOfSize(TRIANGLE_POINTS), 360, 300),
  star: filledDiv('star', polygonInPercentOfSize(FIVE_POINTED_STAR_POINTS), 320, 320),
  callout: filledDiv('callout', polygonInPercentOfSize(CALLOUT_POINTS), 480, 320),
  line: {
    tag: 'svg',
    attrs: { 'data-shape': 'line', viewBox: '0 0 100 20', preserveAspectRatio: 'none' },
    style: '',
    html: '<path d="M0 10 H100" fill="none" stroke="#1f2933" stroke-width="4" vector-effect="non-scaling-stroke"></path>',
    w: 400,
    h: 40,
  },
};

function isKnownShape(shape: unknown): shape is ShapeKind {
  return typeof shape === 'string' && Object.prototype.hasOwnProperty.call(TEMPLATES, shape);
}

export function updateShapes(model: Model, msg: ShapesMsg): Model {
  switch (msg.type) {
    case 'shapes/Inserted': {
      const slide = currentSlide(model);
      if (!slide || isBusy(model) || !isKnownShape(msg.shape)) return model;
      const { w, h, ...rest } = TEMPLATES[msg.shape];
      const rect = { x: Math.round((model.deck.width - w) / 2), y: Math.round((model.deck.height - h) / 2), w, h };
      const { result: element, nextId } = withNewIds(model, (newId) => ({ ...rest, id: newId(), rect }));
      const next = edit(model, insertElement(model.deck, slide.id, element));
      return { ...next, nextId, selectedId: element.id };
    }
  }
}
