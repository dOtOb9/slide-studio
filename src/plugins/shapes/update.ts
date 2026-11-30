import { currentSlide, edit, insertElement, isBusy, withNewIds, type Model, type SlideElement } from '../../plugin-api';

export type ShapeKind = 'text' | 'rect' | 'ellipse' | 'arrow' | 'roundrect' | 'triangle' | 'star' | 'callout' | 'line';

export type ShapesMsg = { type: 'shapes/Inserted'; shape: ShapeKind };

type Template = Omit<SlideElement, 'id' | 'rect'> & { w: number; h: number };

const FILL = 'background:#4c6ef5';
const TEXT_READABLE_ON_FILL = 'color:#fff';
const TEXT_BOX_FONT_SIZE_PX = 40;
const NARROW_TEXT_COLUMN_FONT_SIZE_PX = 32;

const fontSize = (px: number) => `font-size:${px}px`;

function filledDiv(shape: ShapeKind, outline: string, textFontSizePx: number, w: number, h: number): Template {
  const style = `${FILL}; ${TEXT_READABLE_ON_FILL}; ${fontSize(textFontSizePx)}; ${outline}`;
  return { tag: 'div', attrs: { 'data-shape': shape }, style, html: '', w, h };
}

type CssPoint = [x: string, y: string];

const percent = (value: number) => `${value}%`;

function percentPoints(points: [number, number][]): CssPoint[] {
  return points.map(([x, y]) => [percent(x), percent(y)]);
}

function clipPathPolygon(points: CssPoint[]): string {
  return `clip-path:polygon(${points.map(([x, y]) => `${x} ${y}`).join(', ')})`;
}

const TEXT_IN_ONE_CENTERED_COLUMN_BECAUSE_CLIP_PATH_ALSO_CUTS_TEXT =
  'display:grid; justify-content:center; text-align:center';

const TEXT_IN_THE_MIDDLE_KEEPING_BOLD_AND_PASTED_SPANS_ON_ONE_LINE = 'align-content:center; text-align:center';

const ROUNDRECT_RADIUS_PX = 40;
const TEXT_CLEAR_OF_EDGES_AND_ROUNDED_CORNERS_PX = Math.ceil(ROUNDRECT_RADIUS_PX * (1 - Math.SQRT1_2));

const RECT_TEXT = `${TEXT_IN_THE_MIDDLE_KEEPING_BOLD_AND_PASTED_SPANS_ON_ONE_LINE}; padding:${TEXT_CLEAR_OF_EDGES_AND_ROUNDED_CORNERS_PX}px`;
const ROUNDRECT_TEXT = RECT_TEXT;

const ELLIPSE_DIAMETER_PX = 300;
const ELLIPSE_SIDE_INSET_TO_INSCRIBED_SQUARE_PX = Math.ceil((ELLIPSE_DIAMETER_PX - ELLIPSE_DIAMETER_PX * Math.SQRT1_2) / 2);
const ELLIPSE_TEXT = `${TEXT_IN_THE_MIDDLE_KEEPING_BOLD_AND_PASTED_SPANS_ON_ONE_LINE}; padding:0 ${ELLIPSE_SIDE_INSET_TO_INSCRIBED_SQUARE_PX}px`;

const TRIANGLE_POINTS = percentPoints([
  [50, 0],
  [100, 100],
  [0, 100],
]);
const TRIANGLE_TEXT_ABOVE_BASE_PX = 24;
const TRIANGLE_TEXT = `grid-template-columns:50%; align-content:end; padding-bottom:${TRIANGLE_TEXT_ABOVE_BASE_PX}px`;

const FIVE_POINTED_STAR_POINTS = percentPoints([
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
]);
const STAR_TEXT = 'grid-template-columns:36%; align-content:center';

const CALLOUT_TAIL_HEIGHT_PX = 80;
const CALLOUT_BODY_BOTTOM = `calc(100% - ${CALLOUT_TAIL_HEIGHT_PX}px)`;
const CALLOUT_POINTS: CssPoint[] = [
  ['0%', '0%'],
  ['100%', '0%'],
  ['100%', CALLOUT_BODY_BOTTOM],
  ['45%', CALLOUT_BODY_BOTTOM],
  ['20%', '100%'],
  ['25%', CALLOUT_BODY_BOTTOM],
  ['0%', CALLOUT_BODY_BOTTOM],
];
const CALLOUT_TEXT_IN_THE_RECTANGULAR_BODY_ABOVE_TAIL = `${TEXT_IN_THE_MIDDLE_KEEPING_BOLD_AND_PASTED_SPANS_ON_ONE_LINE}; padding:${TEXT_CLEAR_OF_EDGES_AND_ROUNDED_CORNERS_PX}px ${TEXT_CLEAR_OF_EDGES_AND_ROUNDED_CORNERS_PX}px ${CALLOUT_TAIL_HEIGHT_PX}px`;

function polygonWithTextInside(points: CssPoint[], textPlacement: string): string {
  return `${clipPathPolygon(points)}; ${TEXT_IN_ONE_CENTERED_COLUMN_BECAUSE_CLIP_PATH_ALSO_CUTS_TEXT}; ${textPlacement}`;
}

function polygonWithTextFlowingAsOneBlock(points: CssPoint[], textPlacement: string): string {
  return `${clipPathPolygon(points)}; ${textPlacement}`;
}

const TEMPLATES: Record<ShapeKind, Template> = {
  text: { tag: 'div', attrs: {}, style: fontSize(TEXT_BOX_FONT_SIZE_PX), html: 'テキスト', w: 600, h: 80 },
  rect: filledDiv('rect', RECT_TEXT, TEXT_BOX_FONT_SIZE_PX, 400, 300),
  ellipse: filledDiv('ellipse', `border-radius:50%; ${ELLIPSE_TEXT}`, TEXT_BOX_FONT_SIZE_PX, ELLIPSE_DIAMETER_PX, ELLIPSE_DIAMETER_PX),
  arrow: {
    tag: 'svg',
    attrs: { 'data-shape': 'arrow', viewBox: '0 0 100 20', preserveAspectRatio: 'none' },
    style: '',
    html: '<path d="M0 10 H88 M80 2 L96 10 L80 18" fill="none" stroke="#1f2933" stroke-width="4" vector-effect="non-scaling-stroke"/>',
    w: 400,
    h: 80,
  },
  roundrect: filledDiv('roundrect', `border-radius:${ROUNDRECT_RADIUS_PX}px; ${ROUNDRECT_TEXT}`, TEXT_BOX_FONT_SIZE_PX, 400, 300),
  triangle: filledDiv('triangle', polygonWithTextInside(TRIANGLE_POINTS, TRIANGLE_TEXT), NARROW_TEXT_COLUMN_FONT_SIZE_PX, 360, 300),
  star: filledDiv('star', polygonWithTextInside(FIVE_POINTED_STAR_POINTS, STAR_TEXT), NARROW_TEXT_COLUMN_FONT_SIZE_PX, 320, 320),
  callout: filledDiv('callout', polygonWithTextFlowingAsOneBlock(CALLOUT_POINTS, CALLOUT_TEXT_IN_THE_RECTANGULAR_BODY_ABOVE_TAIL), TEXT_BOX_FONT_SIZE_PX, 480, 320),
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
