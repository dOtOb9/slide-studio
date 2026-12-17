import { openDeck } from './browser.mjs';
import { gifFrom } from './gif.mjs';

const VIEW = { width: 1120, height: 740, scale: 1, slide: 1 };
const CARD_INDEX_IN_SLIDE = 4;
const MOVE_MS = 50;

async function addCursorAndLiveCode(page) {
  await page.evaluate(async (cardIndex) => {
    const { useStore } = await import('/src/app/store.ts');
    const { styleText } = await import('/src/model/serialize.ts');
    const layer = document.createElement('div');
    layer.innerHTML = `
      <div id="demo-code" style="position:fixed;left:0;right:0;bottom:0;height:132px;box-sizing:border-box;padding:20px 28px;background:#0b1828;color:#cfdbe8;font:20px/1.55 Consolas,Menlo,monospace;z-index:1000;white-space:pre"></div>
      <svg id="demo-cursor" width="26" height="30" viewBox="0 0 26 30" style="position:fixed;left:0;top:0;z-index:1001;pointer-events:none"><path d="M3 2 L3 23 L9 18 L13 27 L17 25 L13 16 L21 16 Z" fill="#111" stroke="#fff" stroke-width="2"/></svg>`;
    document.body.append(layer);
    const cursor = layer.querySelector('#demo-cursor');
    window.addEventListener('pointermove', (e) => { cursor.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; }, true);
    const code = layer.querySelector('#demo-code');
    const before = {};
    const show = () => {
      const { deck, current } = useStore.getState().model;
      const el = deck.slides[current].elements[cardIndex];
      const declarations = Object.fromEntries(styleText(el.rect, el.style).split(';').map((d) => d.split(/:(.*)/s).map((part) => part.trim())));
      const span = (text, color) => { const s = document.createElement('span'); s.textContent = text; s.style.color = color; return s; };
      const parts = [span('<div data-el data-shape="roundrect"\n     style="', '#7fd1c4')];
      for (const name of ['left', 'top', 'width', 'height', 'background']) {
        before[name] ??= declarations[name];
        parts.push(span(`${name}:`, '#cfdbe8'), span(declarations[name], before[name] === declarations[name] ? '#f7b778' : '#ffe14d'), span('; ', '#cfdbe8'));
      }
      const text = document.createElement('div');
      text.innerHTML = el.html;
      parts.push(span('…">\n  ', '#7fd1c4'), span(text.textContent, '#fff'), span('\n', '#fff'));
      code.replaceChildren(...parts);
    };
    useStore.subscribe(show);
    show();
  }, CARD_INDEX_IN_SLIDE);
}

export async function demoGif(app) {
  const page = await openDeck(app, VIEW);
  await addCursorAndLiveCode(page);
  const frames = [];
  let at = { x: 900, y: 560 };

  const shot = async (ms) => frames.push({ png: await page.screenshot(), ms });
  const moveTo = async (to, steps) => {
    const from = at;
    for (let i = 1; i <= steps; i++) {
      const eased = (1 - Math.cos((Math.PI * i) / steps)) / 2;
      at = { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
      await page.mouse.move(at.x, at.y);
      await shot(MOVE_MS);
    }
  };
  const centerOf = async (locator) => {
    const box = await locator.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const clickOn = async (locator) => {
    await moveTo(await centerOf(locator), 12);
    await page.mouse.click(at.x, at.y);
    await shot(350);
  };
  const drag = async (dx, dy) => {
    await page.mouse.down();
    await shot(150);
    await moveTo({ x: at.x + dx, y: at.y + dy }, 14);
    await page.mouse.up();
    await shot(400);
  };

  const card = page.locator('.editor-canvas .proxy').nth(CARD_INDEX_IN_SLIDE);
  await page.mouse.move(at.x, at.y);
  await shot(900);
  await moveTo(await centerOf(card), 12);
  await drag(0, -34);
  await moveTo(await centerOf(page.locator('.handle-s')), 10);
  await drag(0, 56);
  await clickOn(page.locator('button[title^="塗り"]').first());
  await clickOn(page.locator('.format-palette button[title$="紫"]'));
  await moveTo(await centerOf(card), 12);
  await page.mouse.dblclick(at.x, at.y);
  await page.keyboard.press('Control+A');
  await shot(350);
  for (const character of 'ここで仕上げ') {
    await page.keyboard.insertText(character);
    await shot(130);
  }
  await page.keyboard.press('Escape');
  await moveTo({ x: 900, y: 560 }, 12);
  await page.mouse.click(1090, 500);
  await shot(2200);
  await page.context().close();
  return gifFrom(frames);
}
