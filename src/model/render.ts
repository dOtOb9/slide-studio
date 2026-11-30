import { splitDeclarationsOutsideQuotesAndParens } from './commands';
import { elementAttrs, elementHtml, styleText, type ResolveSrc } from './serialize';
import type { Deck, Rect, Slide, SlideElement } from './types';

export function resolveRect(deck: Deck, slide: Slide, el: SlideElement): Partial<Rect> {
  const ph = findPlaceholder(deck, slide, el);
  return { ...ph?.rect, ...el.rect };
}

function findPlaceholder(deck: Deck, slide: Slide, el: SlideElement) {
  if (!el.ph) return undefined;
  const layout = deck.layouts.find((l) => l.name === slide.layout);
  return layout?.placeholders.find((p) => p.name === el.ph);
}

const RESET_INHERITED_CSS_THAT_CROSSES_SHADOW_DOM_BOUNDARY = ':host { all: initial; display: block; }';

export function baseCss(deck: Deck): string {
  return `
${RESET_INHERITED_CSS_THAT_CROSSES_SHADOW_DOM_BOUNDARY}
section {
  position: relative;
  width: ${deck.width}px;
  height: ${deck.height}px;
  overflow: hidden;
  background: #fff;
}
section > * { position: absolute; box-sizing: border-box; margin: 0; }
`;
}

const ELEMENT_SIZE_VARIABLES = { w: '--el-w', h: '--el-h' } as const satisfies Partial<Record<keyof Rect, string>>;

const SIZE_VARIABLE_NAMES_OWNED_BY_RENDERER: ReadonlySet<string> = new Set(Object.values(ELEMENT_SIZE_VARIABLES));

function declaresSizeVariableOwnedByRenderer(declaration: string): boolean {
  const caseSensitiveCustomPropertyName = declaration.split(':')[0].trim();
  return SIZE_VARIABLE_NAMES_OWNED_BY_RENDERER.has(caseSensitiveCustomPropertyName);
}

function withoutSizeVariablesWrittenInFile(style: string): string {
  const declarations = splitDeclarationsOutsideQuotesAndParens(style);
  const kept = declarations.filter((d) => !declaresSizeVariableOwnedByRenderer(d));
  return kept.length === declarations.length ? style : kept.join(';').trim();
}

const IMPORTANT_SO_NO_EARLIER_DECLARATION_WINS_HOWEVER_IT_IS_SPELLED = '!important';

function sizeVariablesKnownFromRect(rect: Partial<Rect>): string {
  const parts: string[] = [];
  for (const [key, name] of Object.entries(ELEMENT_SIZE_VARIABLES) as [keyof Rect, string][]) {
    const v = rect[key];
    if (v !== undefined) parts.push(`${name}:${v}px ${IMPORTANT_SO_NO_EARLIER_DECLARATION_WINS_HOWEVER_IT_IS_SPELLED}`);
  }
  return parts.join('; ');
}

export function renderSlideHtml(deck: Deck, slide: Slide, resolveSrc?: ResolveSrc): string {
  const parts = slide.elements.map((el) => {
    const ph = findPlaceholder(deck, slide, el);
    const rect = resolveRect(deck, slide, el);
    const layoutStyleThenSlideStyleSoSlideWins = [ph?.style ?? '', el.style]
      .map(withoutSizeVariablesWrittenInFile)
      .filter(Boolean)
      .join('; ');
    const importantSizeVariablesLastSoTheyWinAmongImportant = sizeVariablesKnownFromRect(rect);
    const style = [styleText(rect, layoutStyleThenSlideStyleSoSlideWins), importantSizeVariablesLastSoTheyWinAmongImportant]
      .filter(Boolean)
      .join('; ');
    const attrs: Record<string, string> = { ...elementAttrs(el, resolveSrc), 'data-id': el.id };
    if (el.ph) attrs['data-ph'] = el.ph;
    return elementHtml(el.tag, attrs, style, el.html);
  });
  return `<section data-layout="${slide.layout}">${parts.join('')}</section>`;
}
