import { currentSlide, edit, insertElement, isBusy, withNewIds, type Model, type SlideElement } from '../../plugin-api';

export const MAX_ROWS = 8;
export const MAX_COLS = 8;

export type TableMsg = { type: 'table/Inserted'; rows: number; cols: number };

const PREFERRED_COLUMN_WIDTH_PX = 200;
const PREFERRED_ROW_HEIGHT_PX = 80;
const SLIDE_MARGIN_PX = 40;

function cellSizeThatFitsSlide(count: number, preferred: number, slideSide: number): number {
  return Math.min(preferred, Math.floor((slideSide - 2 * SLIDE_MARGIN_PX) / count));
}

const TABLE_STYLE_IN_THE_FORM_PARSE_READS_BACK_SO_SAVING_KEEPS_IT_UNCHANGED =
  'border-collapse: collapse; table-layout: fixed; font-size: 28px; color: rgb(31, 41, 51); background: rgb(255, 255, 255);';
const HEADER_CELL_STYLE =
  'padding: 12px 20px; text-align: left; vertical-align: middle; font-weight: bold; background: #f1f3f5; border-bottom: 2px solid #adb5bd';
const BODY_CELL_STYLE = 'padding: 12px 20px; text-align: left; vertical-align: middle; border-bottom: 1px solid #dee2e6';

function isWholeCountFromOneTo(max: number, value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max;
}

type PercentOfTableHeight = number;

function equalShareSoEmptyRowsGrowLikeFilledOnes(rows: number): PercentOfTableHeight {
  return Number((100 / rows).toFixed(3));
}

function rowHtml(cellTag: 'th' | 'td', cellStyle: string, cols: number, height: PercentOfTableHeight): string {
  const cell = `<${cellTag} style="${cellStyle}"></${cellTag}>`;
  return `<tr style="height: ${height}%">${cell.repeat(cols)}</tr>`;
}

export function tableHtml(rows: number, cols: number): string {
  const height = equalShareSoEmptyRowsGrowLikeFilledOnes(rows);
  const headerRowInSameTbody = rowHtml('th', HEADER_CELL_STYLE, cols, height);
  const bodyRows = rowHtml('td', BODY_CELL_STYLE, cols, height).repeat(rows - 1);
  return `<tbody>${headerRowInSameTbody}${bodyRows}</tbody>`;
}

function tableElement(id: string, model: Model, rows: number, cols: number): SlideElement {
  const w = cols * cellSizeThatFitsSlide(cols, PREFERRED_COLUMN_WIDTH_PX, model.deck.width);
  const h = rows * cellSizeThatFitsSlide(rows, PREFERRED_ROW_HEIGHT_PX, model.deck.height);
  return {
    id,
    tag: 'table',
    attrs: { 'data-table': '' },
    style: TABLE_STYLE_IN_THE_FORM_PARSE_READS_BACK_SO_SAVING_KEEPS_IT_UNCHANGED,
    html: tableHtml(rows, cols),
    rect: { x: Math.round((model.deck.width - w) / 2), y: Math.round((model.deck.height - h) / 2), w, h },
  };
}

export function updateTable(model: Model, msg: TableMsg): Model {
  switch (msg.type) {
    case 'table/Inserted': {
      const slide = currentSlide(model);
      if (!slide || isBusy(model)) return model;
      if (!isWholeCountFromOneTo(MAX_ROWS, msg.rows) || !isWholeCountFromOneTo(MAX_COLS, msg.cols)) return model;
      const { result: element, nextId } = withNewIds(model, (newId) => tableElement(newId(), model, msg.rows, msg.cols));
      const next = edit(model, insertElement(model.deck, slide.id, element));
      return { ...next, nextId, selectedId: element.id };
    }
  }
}
