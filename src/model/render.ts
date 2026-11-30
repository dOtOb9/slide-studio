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

const BRACKET_CLOSERS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };
const CSS_NEWLINES: ReadonlySet<string> = new Set(['\n', '\r', '\f']);
const URL_FUNCTION_NAME_JUST_BEFORE_PAREN = /(^|[^\w\\-])url$/i;
const QUOTE_OR_END_AFTER_SPACES = /^\s*(["']|$)/;

interface InlineStyleScan {
  declarations: string[];
  endsInsideComment: boolean;
  endsInsideQuote: string | null;
  endsRightAfterBackslash: boolean;
  closersOfOpenBrackets: string[];
}

function startsUnquotedUrl(declarationSoFar: string, rest: string): boolean {
  return URL_FUNCTION_NAME_JUST_BEFORE_PAREN.test(declarationSoFar) && !QUOTE_OR_END_AFTER_SPACES.test(rest);
}

function scanInlineStyleLikeCssParser(style: string): InlineStyleScan {
  const declarations: string[] = [];
  const closersOfOpenBrackets: string[] = [];
  let current = '';
  let inComment = false;
  let inUnquotedUrl = false;
  let quote: string | null = null;
  let escaped = false;
  let i = 0;
  while (i < style.length) {
    const ch = style[i];
    if (inComment) {
      if (ch === '*' && style[i + 1] === '/') {
        current += '*/';
        i += 2;
        inComment = false;
        continue;
      }
    } else if (escaped) {
      escaped = false;
    } else if (ch === '\\') {
      escaped = true;
    } else if (inUnquotedUrl) {
      if (ch === ')') {
        inUnquotedUrl = false;
        closersOfOpenBrackets.pop();
      }
    } else if (quote) {
      if (ch === quote || CSS_NEWLINES.has(ch)) quote = null;
    } else if (ch === '/' && style[i + 1] === '*') {
      current += '/*';
      i += 2;
      inComment = true;
      continue;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch in BRACKET_CLOSERS) {
      inUnquotedUrl = ch === '(' && startsUnquotedUrl(current, style.slice(i + 1));
      closersOfOpenBrackets.push(BRACKET_CLOSERS[ch]);
    } else if (ch === closersOfOpenBrackets[closersOfOpenBrackets.length - 1]) {
      closersOfOpenBrackets.pop();
    } else if (ch === ';' && closersOfOpenBrackets.length === 0) {
      declarations.push(current);
      current = '';
      i++;
      continue;
    }
    current += ch;
    i++;
  }
  declarations.push(current);
  return { declarations, endsInsideComment: inComment, endsInsideQuote: quote, endsRightAfterBackslash: escaped, closersOfOpenBrackets };
}

const BACKSLASH_THEN_NEWLINE_IS_NOT_AN_ESCAPE_SO_NEXT_SEMICOLON_STAYS_A_SEPARATOR = '\n';

function closedLikeCssParserClosesAtEndOfInput(style: string): string {
  const scan = scanInlineStyleLikeCssParser(style);
  let closed = style;
  if (scan.endsInsideComment) closed += '*/';
  if (scan.endsInsideQuote) {
    const backslashBeforeEndOfInputInsideQuoteIsIgnored = scan.endsRightAfterBackslash;
    if (backslashBeforeEndOfInputInsideQuoteIsIgnored) closed = closed.slice(0, -1);
    closed += scan.endsInsideQuote;
  } else if (scan.endsRightAfterBackslash) {
    closed += BACKSLASH_THEN_NEWLINE_IS_NOT_AN_ESCAPE_SO_NEXT_SEMICOLON_STAYS_A_SEPARATOR;
  }
  return closed + [...scan.closersOfOpenBrackets].reverse().join('');
}

function withoutSizeVariablesWrittenInFile(style: string): string {
  const { declarations } = scanInlineStyleLikeCssParser(style);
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
    const layoutStyleThenSlideStyleSoSlideWins = [ph?.style, el.style].filter(Boolean).join('; ');
    const styleAsBefore = styleText(rect, withoutSizeVariablesWrittenInFile(layoutStyleThenSlideStyleSoSlideWins));
    const importantSizeVariablesLastSoTheyWinAmongImportant = sizeVariablesKnownFromRect(rect);
    const style = importantSizeVariablesLastSoTheyWinAmongImportant
      ? `${closedLikeCssParserClosesAtEndOfInput(styleAsBefore)}; ${importantSizeVariablesLastSoTheyWinAmongImportant}`
      : styleAsBefore;
    const attrs: Record<string, string> = { ...elementAttrs(el, resolveSrc), 'data-id': el.id };
    if (el.ph) attrs['data-ph'] = el.ph;
    return elementHtml(el.tag, attrs, style, el.html);
  });
  return `<section data-layout="${slide.layout}">${parts.join('')}</section>`;
}
