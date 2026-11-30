export type TextNodeIndex = number;
export type OffsetInText = number;

export interface TextOccurrence {
  node: TextNodeIndex;
  offset: OffsetInText;
}

export const EVERY_OCCURRENCE = 'every';
export type WhichOccurrences<At> = At | typeof EVERY_OCCURRENCE;

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const FALLBACK_CONTEXT_TAG = 'div';
const ELEMENTS_WHOSE_TEXT_IS_NOT_SHOWN_OR_IS_WRITTEN_WITHOUT_ESCAPING = new Set([
  'style',
  'script',
  'xmp',
  'iframe',
  'noembed',
  'noframes',
  'noscript',
  'plaintext',
]);

export function occurrencesInText(text: string, query: string): OffsetInText[] {
  if (query === '') return [];
  const offsets: OffsetInText[] = [];
  let from = 0;
  for (;;) {
    const at = text.indexOf(query, from);
    if (at < 0) return offsets;
    offsets.push(at);
    from = at + query.length;
  }
}

export function replacedInText(
  text: string,
  query: string,
  replacement: string,
  which: WhichOccurrences<OffsetInText>,
): { text: string; count: number } {
  if (query === '') return { text, count: 0 };
  if (which === EVERY_OCCURRENCE) {
    const pieces = text.split(query);
    return { text: pieces.join(replacement), count: pieces.length - 1 };
  }
  if (!text.startsWith(query, which)) return { text, count: 0 };
  return { text: text.slice(0, which) + replacement + text.slice(which + query.length), count: 1 };
}

let inertDocument: Document | null = null;

function documentThatNeverRunsScriptsOrLoadsImages(): Document {
  inertDocument ??= document.implementation.createHTMLDocument('');
  return inertDocument;
}

function contextElementSoHtmlParsesAsInsideTheRealTag(doc: Document, tag: string): Element {
  if (tag === 'svg') return doc.createElementNS(SVG_NAMESPACE, 'svg');
  try {
    return doc.createElement(tag);
  } catch {
    return doc.createElement(FALLBACK_CONTEXT_TAG);
  }
}

function parsedInside(tag: string, html: string): Element {
  const host = contextElementSoHtmlParsesAsInsideTheRealTag(documentThatNeverRunsScriptsOrLoadsImages(), tag);
  host.innerHTML = html;
  return host;
}

function isInsideNonTextElementIncludingTheSlideElementItself(node: Node, host: Element): boolean {
  for (let p = node.parentElement; p; p = p === host ? null : p.parentElement) {
    if (ELEMENTS_WHOSE_TEXT_IS_NOT_SHOWN_OR_IS_WRITTEN_WITHOUT_ESCAPING.has(p.localName)) return true;
  }
  return false;
}

function textNodesShownOnTheSlide(host: Element): Text[] {
  const walker = host.ownerDocument.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!isInsideNonTextElementIncludingTheSlideElementItself(n, host)) nodes.push(n as Text);
  }
  return nodes;
}

export function occurrencesInHtml(tag: string, html: string, query: string): TextOccurrence[] {
  if (query === '' || html === '') return [];
  return textNodesShownOnTheSlide(parsedInside(tag, html)).flatMap((text, node) =>
    occurrencesInText(text.data, query).map((offset) => ({ node, offset })),
  );
}

export function replacedInHtml(
  tag: string,
  html: string,
  query: string,
  replacement: string,
  which: WhichOccurrences<TextOccurrence>,
): { html: string; count: number } {
  if (query === '' || html === '') return { html, count: 0 };
  const host = parsedInside(tag, html);
  const nodes = textNodesShownOnTheSlide(host);
  let count = 0;
  nodes.forEach((text, node) => {
    if (which !== EVERY_OCCURRENCE && which.node !== node) return;
    const replaced = replacedInText(text.data, query, replacement, which === EVERY_OCCURRENCE ? EVERY_OCCURRENCE : which.offset);
    if (replaced.count === 0) return;
    text.data = replaced.text;
    count += replaced.count;
  });
  if (count === 0) return { html, count };
  const written = host.innerHTML.trim();
  if (!readsBackAsTheSameMarkup(tag, written)) {
    console.error('置き換えた後の html を読み直すと形が変わるので、置き換えませんでした', { tag, html, replacement });
    return { html, count: 0 };
  }
  return { html: written, count };
}

export function readsBackAsTheSameMarkup(tag: string, written: string): boolean {
  return parsedInside(tag, written).innerHTML.trim() === written;
}
