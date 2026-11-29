import { currentSlide, edit, findElement, isBusy, updateElement, type Model, type SlideElement } from '../../plugin-api';
import { readDeclaration, readLastDeclarationAmong, withDeclaration } from './declarations';

export type TextAlign = 'left' | 'center' | 'right';
export type ColorTarget = 'text' | 'fill';
export type ToggleStyle = 'bold' | 'italic';
export type HexColor = string;
export type FontSizePx = number;

export type FormatMsg =
  | { type: 'format/FontSizeSet'; px: FontSizePx | null }
  | { type: 'format/Toggled'; style: ToggleStyle }
  | { type: 'format/AlignSet'; align: TextAlign }
  | { type: 'format/ColorSet'; target: ColorTarget; color: HexColor | null };

export type FontSizeAsWritten = string;
export type ColorAsSixDigitHexWhenOpaque = string;

export interface CurrentFormat {
  fontSize: FontSizePx | null;
  fontSizeNotInPx: FontSizeAsWritten | null;
  bold: boolean;
  italic: boolean;
  align: TextAlign | null;
  color: ColorAsSixDigitHexWhenOpaque | null;
  fill: ColorAsSixDigitHexWhenOpaque | null;
}

const TAGS_WHOSE_LOOK_IS_NOT_TEXT_OR_BACKGROUND = new Set(['img', 'svg', 'video', 'audio', 'iframe', 'canvas', 'object', 'embed']);
const TEXT_ALIGNS: readonly TextAlign[] = ['left', 'center', 'right'];
const MAX_FONT_SIZE_PX = 1000;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const SINGLE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]+|(rgb|hsl)a?\([^()]*\))$/i;
const BOLD_FROM_NUMERIC_WEIGHT = 600;

export function formatTarget(model: Model): SlideElement | null {
  if (isBusy(model) || !model.selectedId) return null;
  const el = findElement(model, model.selectedId);
  if (!el || TAGS_WHOSE_LOOK_IS_NOT_TEXT_OR_BACKGROUND.has(el.tag)) return null;
  return el;
}

function isBold(weight: string | null): boolean {
  if (weight === null) return false;
  const w = weight.toLowerCase();
  return w === 'bold' || w === 'bolder' || Number(w) >= BOLD_FROM_NUMERIC_WEIGHT;
}

function isItalic(fontStyle: string | null): boolean {
  const s = fontStyle?.toLowerCase();
  return s === 'italic' || s?.startsWith('oblique') === true;
}

function fontSizePx(value: string | null): FontSizePx | null {
  const m = value === null ? null : /^(\d+(?:\.\d+)?)px$/i.exec(value);
  return m ? Number(m[1]) : null;
}

function textAlign(value: string | null): TextAlign | null {
  const v = value?.toLowerCase();
  return TEXT_ALIGNS.find((a) => a === v) ?? null;
}

const SHORT_HEX = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/;
const OPAQUE_RGB = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*1(?:\.0*)?\s*)?\)$/;

function hexByte(n: string): string {
  return Math.min(255, Number(n)).toString(16).padStart(2, '0');
}

function inTheFormPresetsAreWritten(color: string): ColorAsSixDigitHexWhenOpaque {
  const lower = color.toLowerCase();
  const short = SHORT_HEX.exec(lower);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const rgb = OPAQUE_RGB.exec(lower);
  if (rgb) return `#${hexByte(rgb[1])}${hexByte(rgb[2])}${hexByte(rgb[3])}`;
  return lower;
}

function singleColor(value: string | null): ColorAsSixDigitHexWhenOpaque | null {
  return value !== null && SINGLE_COLOR.test(value) ? inTheFormPresetsAreWritten(value) : null;
}

function fillColor(style: string): ColorAsSixDigitHexWhenOpaque | null {
  const writtenLastWinsLikeTheRendering = readLastDeclarationAmong(style, ['background', 'background-color']);
  return singleColor(writtenLastWinsLikeTheRendering);
}

export function currentFormat(style: string): CurrentFormat {
  const writtenFontSize = readDeclaration(style, 'font-size');
  return {
    fontSize: fontSizePx(writtenFontSize),
    fontSizeNotInPx: fontSizePx(writtenFontSize) === null ? writtenFontSize : null,
    bold: isBold(readDeclaration(style, 'font-weight')),
    italic: isItalic(readDeclaration(style, 'font-style')),
    align: textAlign(readDeclaration(style, 'text-align')),
    color: singleColor(readDeclaration(style, 'color')),
    fill: fillColor(style),
  };
}

function isFontSizeOrClear(px: unknown): px is FontSizePx | null {
  return px === null || (Number.isInteger(px) && (px as number) > 0 && (px as number) <= MAX_FONT_SIZE_PX);
}

function isHexColorOrClear(color: unknown): color is HexColor | null {
  return color === null || (typeof color === 'string' && HEX_COLOR.test(color));
}

function withFill(style: string, color: HexColor | null): string {
  const replacesBackgroundWhereItWas = withDeclaration(style, 'background-color', null);
  return withDeclaration(replacesBackgroundWhereItWas, 'background', color);
}

function restyled(style: string, msg: FormatMsg): string | null {
  switch (msg.type) {
    case 'format/FontSizeSet':
      if (!isFontSizeOrClear(msg.px)) return null;
      if (msg.px === null) return withDeclaration(style, 'font-size', null);
      if (msg.px === fontSizePx(readDeclaration(style, 'font-size'))) return style;
      return withDeclaration(style, 'font-size', `${msg.px}px`);
    case 'format/Toggled':
      if (msg.style === 'bold') return withDeclaration(style, 'font-weight', isBold(readDeclaration(style, 'font-weight')) ? 'normal' : 'bold');
      if (msg.style === 'italic') return withDeclaration(style, 'font-style', isItalic(readDeclaration(style, 'font-style')) ? 'normal' : 'italic');
      return null;
    case 'format/AlignSet':
      if (!TEXT_ALIGNS.includes(msg.align)) return null;
      if (msg.align === textAlign(readDeclaration(style, 'text-align'))) return style;
      return withDeclaration(style, 'text-align', msg.align);
    case 'format/ColorSet': {
      if (!isHexColorOrClear(msg.color)) return null;
      const color = msg.color === null ? null : msg.color.toLowerCase();
      if (msg.target === 'text') {
        if (color !== null && color === singleColor(readDeclaration(style, 'color'))) return style;
        return withDeclaration(style, 'color', color);
      }
      if (msg.target === 'fill') {
        if (color !== null && color === fillColor(style)) return style;
        return withFill(style, color);
      }
      return null;
    }
    default:
      return null;
  }
}

export function updateFormat(model: Model, msg: FormatMsg): Model {
  const el = formatTarget(model);
  const slide = currentSlide(model);
  if (!el || !slide) return model;
  const style = restyled(el.style, msg);
  if (style === null || style === el.style) return model;
  return edit(model, updateElement(model.deck, slide.id, el.id, { style }));
}
