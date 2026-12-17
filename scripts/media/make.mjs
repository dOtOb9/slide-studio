import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { DECK, ROOT, openDeck, withAppAndBrowser } from './browser.mjs';
import { demoGif } from './demo.mjs';

const OUTPUT = new URL('docs/images/', ROOT);
const dataUri = (type, bytes) => `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
const escapeText = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const colored = (name, text) => `<span class="${name}">${escapeText(text)}</span>`;

function codeOfMiddleCard(deckHtml) {
  const card = deckHtml.match(/<div (data-el data-shape="roundrect") style="([^"]*background:#2a9d8f[^"]*font-size[^"]*)">(.*?)<\/div>/);
  if (!card) throw new Error(`${DECK.pathname} に、表紙の画像に載せる緑の四角が無い`);
  const [, attributes, style, inner] = card;
  const shown = ['left', 'top', 'width', 'height', 'background', 'border-radius'];
  const declarations = style.split(';').map((d) => d.split(':').map((part) => part.trim())).filter(([name]) => shown.includes(name));
  const lines = declarations.map(([name, value]) => `  ${colored('prop', `${name}:`)} ${colored('value', value)}${colored('prop', ';')}`);
  return [colored('tag', `<div ${attributes}`), colored('tag', ' style="'), ...lines, colored('tag', '">'), colored('text', `  ${inner.replace('<br>', '')}`), colored('tag', '</div>')].join('\n');
}

async function editorPng(app) {
  const page = await openDeck(app, { width: 1280, height: 800, scale: 1.5, slide: 1 });
  await page.locator('.editor-canvas .proxy').nth(4).click();
  const png = await page.screenshot();
  await page.context().close();
  return png;
}

async function heroPng({ browser }, editor) {
  const template = await readFile(new URL('hero.html', import.meta.url), 'utf8');
  const html = template
    .replace('__ICON__', dataUri('image/svg+xml', await readFile(new URL('public/icon.svg', ROOT))))
    .replace('__APP__', dataUri('image/png', editor))
    .replace('__CODE__', codeOfMiddleCard(await readFile(DECK, 'utf8')));
  const page = await browser.newPage({ viewport: { width: 1600, height: 860 } });
  await page.setContent(html);
  return page.screenshot();
}

await mkdir(OUTPUT, { recursive: true });
await withAppAndBrowser(async (app) => {
  const files = { 'hero.png': await heroPng(app, await editorPng(app)), 'demo.gif': await demoGif(app) };
  for (const [name, bytes] of Object.entries(files)) {
    await writeFile(new URL(name, OUTPUT), bytes);
    console.log(`docs/images/${name}  ${Math.round(bytes.length / 1024)} KB`);
  }
});
