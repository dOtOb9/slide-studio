export type CssPropertyName = string;

interface Declaration {
  property: CssPropertyName;
  text: string;
  value: string;
}

function splitOutsideQuotesAndParens(style: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quote: string | null = null;
  let escaped = false;
  let parenDepth = 0;
  for (const ch of style) {
    if (escaped) escaped = false;
    else if (ch === '\\') escaped = true;
    else if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === ';' && parenDepth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return parts;
}

function declarationsOf(style: string): Declaration[] {
  return splitOutsideQuotesAndParens(style)
    .map((part) => part.trim())
    .filter((text) => text !== '')
    .map((text) => {
      const colon = text.indexOf(':');
      const property = (colon < 0 ? text : text.slice(0, colon)).trim().toLowerCase();
      const value = colon < 0 ? '' : text.slice(colon + 1).trim();
      return { property, text, value };
    });
}

export function readDeclaration(style: string, property: CssPropertyName): string | null {
  return readLastDeclarationAmong(style, [property]);
}

export function withDeclaration(style: string, property: CssPropertyName, value: string | null): string {
  const declarations = declarationsOf(style);
  const matching = declarations.filter((d) => d.property === property);
  const nothingToRemove = value === null && matching.length === 0;
  const alreadyTheOnlyValue = value !== null && matching.length === 1 && matching[0].value === value;
  if (nothingToRemove || alreadyTheOnlyValue) return style;

  const replacement = value === null ? null : `${property}:${value}`;
  const texts: string[] = [];
  let placed = false;
  for (const d of declarations) {
    if (d.property !== property) texts.push(d.text);
    else if (!placed && replacement !== null) {
      texts.push(replacement);
      placed = true;
    }
  }
  if (!placed && replacement !== null) texts.push(replacement);
  return texts.join('; ');
}

export function readLastDeclarationAmong(style: string, properties: CssPropertyName[]): string | null {
  const matching = declarationsOf(style).filter((d) => properties.includes(d.property));
  return matching.length > 0 ? matching[matching.length - 1].value : null;
}
