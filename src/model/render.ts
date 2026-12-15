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
const QUOTE_AFTER_CSS_WHITESPACE_MAKES_URL_AN_ORDINARY_FUNCTION = /^[ \t\n\r\f]*["']/;
const CSS_HEX_DIGIT = /^[0-9a-fA-F]$/;
const CSS_WHITESPACE: ReadonlySet<string> = new Set([' ', '\t', '\n', '\r', '\f']);
const MAX_HEX_DIGITS_IN_CSS_ESCAPE = 6;
const LARGEST_UNICODE_CODE_POINT = 0x10ffff;
const REPLACEMENT_CHARACTER = '�';
const FIRST_NON_ASCII_CODE = 0x80;
const CDO_TOKEN_THAT_ENDS_A_NAME_BEFORE_IT_AND_STARTS_NONE = '<!--';
const PREFIXES_THAT_MAKE_A_NAME_AN_AT_KEYWORD_OR_HASH: ReadonlySet<string> = new Set(['@', '#']);

interface InlineStyleScan {
  declarations: string[];
  endsInsideComment: boolean;
  endsInsideQuote: string | null;
  endsRightAfterBackslash: boolean;
  closersOfOpenBrackets: string[];
}

interface NameRun {
  unescaped: string;
  isAtKeywordOrHash: boolean;
}

interface CssEscape {
  raw: string;
  unescaped: string;
}

function isCssNameChar(ch: string): boolean {
  return /^[A-Za-z0-9_-]$/.test(ch) || ch.charCodeAt(0) >= FIRST_NON_ASCII_CODE;
}

function codePointFromHex(hex: string): string {
  const code = parseInt(hex, 16);
  const isSurrogate = code >= 0xd800 && code <= 0xdfff;
  return code === 0 || isSurrogate || code > LARGEST_UNICODE_CODE_POINT ? REPLACEMENT_CHARACTER : String.fromCodePoint(code);
}

function validCssEscapeAt(style: string, backslashIndex: number): CssEscape | null {
  const next = style[backslashIndex + 1];
  if (next === undefined || CSS_NEWLINES.has(next)) return null;
  if (!CSS_HEX_DIGIT.test(next)) {
    const char = String.fromCodePoint(style.codePointAt(backslashIndex + 1)!);
    return { raw: `\\${char}`, unescaped: char };
  }
  let end = backslashIndex + 1;
  while (end < style.length && end - backslashIndex <= MAX_HEX_DIGITS_IN_CSS_ESCAPE && CSS_HEX_DIGIT.test(style[end])) end++;
  const hex = style.slice(backslashIndex + 1, end);
  if (style[end] === '\r' && style[end + 1] === '\n') end += 2;
  else if (CSS_WHITESPACE.has(style[end])) end++;
  return { raw: style.slice(backslashIndex, end), unescaped: codePointFromHex(hex) };
}

function backslashConsumedInsideQuoteOrUrl(style: string, backslashIndex: number, insideQuote: boolean): string | null {
  const next = style[backslashIndex + 1];
  if (next === undefined) return null;
  const escape = validCssEscapeAt(style, backslashIndex);
  if (escape) return escape.raw;
  if (!insideQuote) return '\\';
  const newlineThatContinuesTheQuote = next === '\r' && style[backslashIndex + 2] === '\n' ? '\r\n' : next;
  return `\\${newlineThatContinuesTheQuote}`;
}

function asciiLowercase(text: string): string {
  return text.replace(/[A-Z]/g, (c) => c.toLowerCase());
}

function extendedName(name: NameRun | null, unescaped: string, delimiterBeforeName: string | null): NameRun {
  if (name) return { ...name, unescaped: name.unescaped + unescaped };
  const isAtKeywordOrHash = delimiterBeforeName !== null && PREFIXES_THAT_MAKE_A_NAME_AN_AT_KEYWORD_OR_HASH.has(delimiterBeforeName);
  return { unescaped, isAtKeywordOrHash };
}

function isUrlFunctionName(name: NameRun | null): boolean {
  return name !== null && !name.isAtKeywordOrHash && asciiLowercase(name.unescaped) === 'url';
}

function scanInlineStyleLikeCssParser(style: string): InlineStyleScan {
  const declarations: string[] = [];
  const closersOfOpenBrackets: string[] = [];
  let current = '';
  let inComment = false;
  let inUnquotedUrl = false;
  let quote: string | null = null;
  let escaped = false;
  let name: NameRun | null = null;
  let previousDelimiter: string | null = null;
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
      current += ch;
      i++;
      continue;
    }
    if (quote || inUnquotedUrl) {
      if (ch === '\\') {
        const consumed = backslashConsumedInsideQuoteOrUrl(style, i, quote !== null);
        escaped = consumed === null;
        current += consumed ?? ch;
        i += consumed?.length ?? 1;
        continue;
      }
      if (quote && (ch === quote || CSS_NEWLINES.has(ch))) quote = null;
      else if (inUnquotedUrl && ch === ')') {
        inUnquotedUrl = false;
        closersOfOpenBrackets.pop();
      }
      current += ch;
      i++;
      continue;
    }
    if (style.startsWith(CDO_TOKEN_THAT_ENDS_A_NAME_BEFORE_IT_AND_STARTS_NONE, i)) {
      name = null;
      previousDelimiter = null;
      current += CDO_TOKEN_THAT_ENDS_A_NAME_BEFORE_IT_AND_STARTS_NONE;
      i += CDO_TOKEN_THAT_ENDS_A_NAME_BEFORE_IT_AND_STARTS_NONE.length;
      continue;
    }
    if (ch === '\\') {
      const escape = validCssEscapeAt(style, i);
      if (escape) {
        name = extendedName(name, escape.unescaped, previousDelimiter);
        previousDelimiter = null;
        current += escape.raw;
        i += escape.raw.length;
        continue;
      }
      escaped = i === style.length - 1;
    } else if (isCssNameChar(ch)) {
      name = extendedName(name, ch, previousDelimiter);
      previousDelimiter = null;
      current += ch;
      i++;
      continue;
    }
    const nameJustBefore: NameRun | null = name;
    name = null;
    previousDelimiter = ch;
    if (ch === '/' && style[i + 1] === '*') {
      current += '/*';
      i += 2;
      inComment = true;
      previousDelimiter = null;
      continue;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      previousDelimiter = null;
    } else if (ch in BRACKET_CLOSERS) {
      const rest = style.slice(i + 1);
      inUnquotedUrl = ch === '(' && isUrlFunctionName(nameJustBefore) && !QUOTE_AFTER_CSS_WHITESPACE_MAKES_URL_AN_ORDINARY_FUNCTION.test(rest);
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
