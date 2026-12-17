import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

export const ROOT = new URL('../../', import.meta.url);
export const DECK = new URL('examples/showcase/deck.html', ROOT);

const INSTALLED_BROWSERS_SO_NOTHING_IS_DOWNLOADED = ['msedge', 'chrome'];

async function launchInstalledBrowser() {
  for (const channel of INSTALLED_BROWSERS_SO_NOTHING_IS_DOWNLOADED) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch (error) {
      console.log(`${channel} を起動できない: ${String(error).split('\n')[0]}`);
    }
  }
  throw new Error('Edge か Chrome を入れてから、もう一度実行する');
}

export async function withAppAndBrowser(run) {
  const server = await createServer({ root: decodeURIComponent(ROOT.pathname).replace(/^\/([A-Za-z]:)/, '$1'), server: { port: 5390 }, logLevel: 'error' });
  await server.listen();
  const browser = await launchInstalledBrowser();
  try {
    return await run({ browser, url: server.resolvedUrls.local[0] });
  } finally {
    await browser.close();
    await server.close();
  }
}

export async function openDeck({ browser, url }, { width, height, scale, slide }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, locale: 'ja-JP' });
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForSelector('.editor-canvas');
  await page.evaluate(
    async ({ html, index }) => {
      const { useStore } = await import('/src/app/store.ts');
      const { parseDeck } = await import('/src/model/parse.ts');
      useStore.getState().dispatch({ type: 'DeckLoaded', deck: parseDeck(html), fileName: 'deck.html' });
      useStore.getState().dispatch({ type: 'SlideSelected', index });
    },
    { html: await readFile(DECK, 'utf8'), index: slide },
  );
  await page.waitForTimeout(400);
  return page;
}
