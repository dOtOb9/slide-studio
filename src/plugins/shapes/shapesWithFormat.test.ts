import { shapes } from './plugin';
import { format } from '../format/plugin';

import { describe, expect, it } from 'vitest';
import { initModel } from '../../app/model';
import { update } from '../../app/update';
import { parseDeck } from '../../model/parse';
import sample from '../../samples/sample-deck.html?raw';
import { registerPlugin } from '../host';

registerPlugin(shapes, 'builtin');
registerPlugin(format, 'builtin');

const SHAPES_THAT_TAKE_TEXT = ['rect', 'ellipse', 'roundrect', 'triangle', 'star', 'callout'] as const;

function insertedAndSelected(shape: string) {
  const m0 = update(initModel(parseDeck(sample), 't.html'), { type: 'SlideSelected', index: 1 });
  const m = update(m0, { type: 'shapes/Inserted', shape });
  return { m, id: m.selectedId! };
}

function declarationsOf(style: string, property: string): string[] {
  return style
    .split(';')
    .map((d) => d.trim())
    .filter((d) => d.split(':')[0].trim() === property);
}

function styleOf(m: ReturnType<typeof update>, id: string): string {
  return m.deck.slides[1].elements.find((e) => e.id === id)!.style;
}

describe('挿入した図形の文字を書式で変える', () => {
  it.each(SHAPES_THAT_TAKE_TEXT)('%s の文字の大きさは、書式で既定の値を書き換えて変えられる', (shape) => {
    const { m, id } = insertedAndSelected(shape);
    const resized = update(m, { type: 'format/FontSizeSet', px: 72 });
    expect(declarationsOf(styleOf(resized, id), 'font-size')).toEqual(['font-size:72px']);
  });

  it.each(SHAPES_THAT_TAKE_TEXT)('%s の文字の色は、書式で既定の値を書き換えて変えられる', (shape) => {
    const { m, id } = insertedAndSelected(shape);
    const recolored = update(m, { type: 'format/ColorSet', target: 'text', color: '#ffd43b' });
    expect(declarationsOf(styleOf(recolored, id), 'color')).toEqual(['color:#ffd43b']);
  });
});
