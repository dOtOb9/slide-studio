import { slideshow } from './plugin';

import ts from 'typescript';
import { afterEach, describe, expect, it } from 'vitest';
import { parseDeck } from '../../model/parse';
import { dataUriSrc, renderSlideHtml, type Deck } from '../../plugin-api';
import sample from '../../samples/sample-deck.html?raw';
import { exportersOf, listPlugins, registerPlugin, runExporter } from '../host';

registerPlugin(slideshow, 'builtin');

const PNG = `images/${'a'.repeat(64)}.png`;
const SVG = `images/${'b'.repeat(64)}.svg`;
const pngBlob = new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], { type: 'image/png' });
const svgBlob = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><rect width="4" height="3" fill="red"/></svg>'], {
  type: 'image/svg+xml',
});

const deckWithImages = (): Deck => {
  const deck = parseDeck(sample);
  const withImages = parseDeck(`<body><section data-layout="blank">
    <img data-el src="${PNG}" style="left:10px; top:20px; width:300px; height:200px">
    <img data-el src="${SVG}" style="left:400px; top:20px; width:300px; height:200px">
    <aside data-notes>画像のスライドのノート
2行目 &lt;/script&gt; &amp; &lt;b&gt;</aside>
  </section></body>`);
  return { ...deck, slides: [...deck.slides, ...withImages.slides] };
};

const images = { [PNG]: pngBlob, [SVG]: svgBlob };
const IMAGE_SLIDE_AFTER_FOUR_SAMPLE_SLIDES = 4;

const exporter = () => exportersOf(listPlugins()).find((e) => e.pluginName === 'slideshow')!;

const exportHtml = async (deck = deckWithImages(), fileName = 'talk.html') =>
  (await runExporter(exporter(), { deck, images, fileName })).text();

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

interface SlideshowData {
  title: string;
  width: number;
  height: number;
  css: string;
  images: Record<string, string>;
  slides: { html: string; notes: string }[];
}

const dataOf = (doc: Document): SlideshowData => JSON.parse(doc.querySelector('script[type="application/json"]')!.textContent!);

const slidesHtmlWithImagesFromTable = (data: SlideshowData): string[] =>
  data.slides.map((s) =>
    Object.entries(data.images).reduce((html, [key, uri]) => html.split(`src="${key}"`).join(`src="${uri}"`), s.html),
  );

const occurrences = (text: string, part: string) => text.split(part).length - 1;

const bigPng = new Blob([new Uint8Array(30_000).map((_, i) => i % 251)], { type: 'image/png' });

const deckUsingPngOn = (slideCount: number): Deck =>
  parseDeck(
    `<body>${Array.from(
      { length: slideCount },
      () => `<section data-layout="blank"><img data-el src="${PNG}" style="left:10px; top:20px; width:300px; height:200px"></section>`,
    ).join('')}</body>`,
  );
const playerScriptOf = (doc: Document) => doc.querySelector('script:not([type])')!.textContent!;

function commentsInScript(text: string): string[] {
  const source = ts.createSourceFile('player.js', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const found = new Set<string>();
  const visit = (node: ts.Node) => {
    for (const r of ts.getLeadingCommentRanges(text, node.pos) ?? []) found.add(text.slice(r.pos, r.end));
    for (const r of ts.getTrailingCommentRanges(text, node.end) ?? []) found.add(text.slice(r.pos, r.end));
    node.getChildren(source).forEach(visit);
  };
  visit(source);
  return [...found];
}

function rgbaOf(cssColor: string): number[] {
  const hex = cssColor.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((d) => d + d) : hex[1].match(/../g)!;
    return [...digits.map((d) => parseInt(d, 16)), 1];
  }
  const fn = cssColor.match(/^rgba?\(([^)]*)\)$/i);
  if (!fn) throw new Error(`色として読めない: ${cssColor}`);
  const [r, g, b, a = 1] = fn[1].split(',').map(Number);
  return [r, g, b, a];
}

const composite = ([r, g, b, a]: number[], under: number[]) => [r, g, b].map((c, i) => c * a + under[i] * (1 - a));

function relativeLuminance(rgb: number[]): number {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: number[], b: number[]): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('登録', () => {
  it('書き出しの形式「発表用 HTML」を登録している', () => {
    expect(exporter().exporter).toMatchObject({ id: 'slideshow', extension: 'html', mimeType: 'text/html' });
    expect(exporter().exporter.icon).toMatch(/^<svg/);
  });
});

describe('書き出した発表用 HTML', () => {
  it('Blob の型は text/html', async () => {
    const blob = await runExporter(exporter(), { deck: deckWithImages(), images, fileName: 'talk.html' });
    expect(blob.type).toBe('text/html');
  });

  it('外のファイルやネットワークを参照しない（link・外部の script・src や href・CSS の url() と @import が data: 以外を指さない）', async () => {
    const html = await exportHtml();
    const doc = parse(html);
    expect(doc.querySelectorAll('link, script[src], iframe, object, embed')).toHaveLength(0);
    const slidesHtml = dataOf(doc).slides.map((s) => s.html).join('');
    const dataScript = doc.querySelector('script[type="application/json"]')!.textContent!;
    const everything = html.replace(dataScript, '') + slidesHtml + dataOf(doc).css;
    const references = [...everything.matchAll(/\b(?:src|href)\s*=\s*["']?([^"'\s>]*)/gi)].map((m) => m[1]);
    expect(references.length).toBeGreaterThan(0);
    expect(references.filter((ref) => !ref.startsWith('data:'))).toEqual([]);
    expect([...everything.matchAll(/url\(\s*["']?([^"')]*)/gi)].map((m) => m[1]).filter((ref) => !ref.startsWith('data:'))).toEqual([]);
    expect(everything).not.toMatch(/@import/i);
  });

  it('images/ の画像を data URI で埋め込み、images/ のパスは残さない', async () => {
    const html = await exportHtml();
    const slide = parse(slidesHtmlWithImagesFromTable(dataOf(parse(html)))[IMAGE_SLIDE_AFTER_FOUR_SAMPLE_SLIDES]);
    const srcs = [...slide.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(srcs).toEqual([`data:image/png;base64,${btoa(String.fromCharCode(137, 80, 78, 71, 1, 2, 3))}`, expect.stringMatching(/^data:image\/svg\+xml;base64,/)]);
    expect(html).not.toContain('images/');
  });

  it('すべてのスライドとノートが順に入っている', async () => {
    const deck = deckWithImages();
    const data = dataOf(parse(await exportHtml(deck)));
    expect(data.slides).toHaveLength(deck.slides.length);
    expect(data.slides.map((s) => s.notes)).toEqual(deck.slides.map((s) => s.notes));
    expect(data.slides[IMAGE_SLIDE_AFTER_FOUR_SAMPLE_SLIDES].notes).toContain('</script> & <b>');
    expect(data).toMatchObject({ width: 1920, height: 1080, title: 'talk' });
  });

  it('スライドの見た目は編集画面と同じ描画（renderSlideHtml に data URI の src）で、テーマ CSS も入る', async () => {
    const deck = deckWithImages();
    const data = dataOf(parse(await exportHtml(deck)));
    const resolve = await dataUriSrc(images);
    expect(slidesHtmlWithImagesFromTable(data)).toEqual(deck.slides.map((s) => renderSlideHtml(deck, s, resolve)));
    expect(data.css).toContain(deck.css);
  });

  it('同じ画像を複数のスライドで使っても、data URI は1回だけ入り、各スライドは画像の表から参照する', async () => {
    const pngUri = (await dataUriSrc({ [PNG]: bigPng }))(PNG);
    const text = await (await runExporter(exporter(), { deck: deckUsingPngOn(3), images: { [PNG]: bigPng }, fileName: 't.html' })).text();
    expect(occurrences(text, pngUri)).toBe(1);
    const data = dataOf(parse(text));
    expect(Object.values(data.images)).toEqual([pngUri]);
    expect(slidesHtmlWithImagesFromTable(data).map((s) => occurrences(s, pngUri))).toEqual([1, 1, 1]);
  });

  it('同じ画像を使うスライドが増えても、ファイルは画像の大きさほどは大きくならない', async () => {
    const exportUsing = async (slideCount: number) =>
      (await runExporter(exporter(), { deck: deckUsingPngOn(slideCount), images: { [PNG]: bigPng }, fileName: 't.html' })).size;
    const pngUriLength = (await dataUriSrc({ [PNG]: bigPng }))(PNG).length;
    const growthForTwoMoreSlides = (await exportUsing(3)) - (await exportUsing(1));
    expect(growthForTwoMoreSlides).toBeLessThan(pngUriLength / 10);
  });

  it('画像の表の鍵は data: で始まる（表示用の JS が差し替える前でも、外のファイルを読みに行かない）', async () => {
    const data = dataOf(parse(await exportHtml()));
    expect(Object.keys(data.images).length).toBe(2);
    for (const key of Object.keys(data.images)) expect(key).toMatch(/^data:/);
  });

  it('読み込めていない画像は、表に入れずパスのまま残す（書き出す前に続けるかを聞いているため）', async () => {
    const data = dataOf(parse(await (await runExporter(exporter(), { deck: deckUsingPngOn(1), images: {}, fileName: 't.html' })).text()));
    expect(data.images).toEqual({});
    expect(data.slides[0].html).toContain(`src="${PNG}"`);
  });

  it('ノートやスライドに </script> があっても、データの script が途中で閉じない', async () => {
    const html = await exportHtml();
    const doc = parse(html);
    expect(doc.querySelectorAll('script')).toHaveLength(2);
    expect(dataOf(doc).slides[IMAGE_SLIDE_AFTER_FOUR_SAMPLE_SLIDES].notes).toBe('画像のスライドのノート\n2行目 </script> & <b>');
  });

  it('タイトルはファイル名から拡張子を外したもので、HTML として安全に入る', async () => {
    const doc = parse(await exportHtml(deckWithImages(), 'a<b>&c.html'));
    expect(doc.title).toBe('a<b>&c');
  });

  it('生成物（JS・CSS・HTML）にコメントを入れない', async () => {
    const html = await exportHtml();
    const doc = parse(html);
    expect(commentsInScript(playerScriptOf(doc))).toEqual([]);
    expect(html).not.toMatch(/<!--/);
    expect([...doc.querySelectorAll('style')].map((s) => s.textContent).join('')).not.toMatch(/\/\*/);
    expect(doc.querySelector('template')!.innerHTML).not.toMatch(/\/\*|<!--/);
  });

  it('右上の操作の案内は、白いスライドの上でも黒いスライドの上でも読める（文字と背景のコントラスト比が 4.5 以上）', async () => {
    const pageCss = parse(await exportHtml()).querySelector('style')!.textContent!;
    const hintRule = pageCss.match(/\.hint\s*\{([^}]*)\}/)![1];
    const declared = (property: string) => hintRule.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`))![1].trim();
    const background = rgbaOf(declared('background'));
    const text = rgbaOf(declared('color'));
    expect(text[3]).toBe(1);
    for (const slideColor of [[255, 255, 255], [0, 0, 0]]) {
      const hintBackground = composite(background, slideColor);
      expect(contrastRatio(text.slice(0, 3), hintBackground)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('表示用の JS は構文として正しい', async () => {
    const script = playerScriptOf(parse(await exportHtml()));
    expect(() => new Function(script)).not.toThrow();
  });
});

const jsdomModuleNameAsStringSinceTypesAreNotInstalled: string = 'jsdom';
interface DomWindow extends Window {
  close(): void;
}
type JsdomCtor = new (html: string, options?: { runScripts?: 'dangerously'; beforeParse?: (window: DomWindow) => void }) => {
  window: DomWindow;
};
const { JSDOM } = (await import(/* @vite-ignore */ jsdomModuleNameAsStringSinceTypesAreNotInstalled)) as { JSDOM: JsdomCtor };

const openedWindows: DomWindow[] = [];
afterEach(() => {
  openedWindows.splice(0).forEach((w) => w.close());
});

interface Player {
  window: DomWindow;
  popup: DomWindow | null;
  openedWindowNames: string[];
  key(key: string, target?: DomWindow): void;
  current(): number;
  shownSlideTitle(): string | undefined;
  passTime(ms: number): void;
}

async function play({
  popupBlocked = false,
  screen = { width: 960, height: 800 },
  deck = deckWithImages(),
  imagesOfDeck = images as Record<string, Blob>,
} = {}): Promise<Player> {
  const html = await (await runExporter(exporter(), { deck, images: imagesOfDeck, fileName: 'talk.html' })).text();
  const popup = popupBlocked ? null : new JSDOM('<!doctype html><html><head></head><body></body></html>').window;
  const clock = { now: 1_000_000 };
  const presenterTicks: (() => void)[] = [];
  if (popup) {
    openedWindows.push(popup);
    Object.assign(popup, {
      setInterval: (tick: () => void) => {
        presenterTicks.push(tick);
        return 0;
      },
    });
  }
  const openedWindowNames: string[] = [];
  const { window } = new JSDOM(html, {
    runScripts: 'dangerously',
    beforeParse(w) {
      (w as unknown as typeof globalThis).Date.now = () => clock.now;
      Object.assign(w, {
        open: (_url: string, name: string) => {
          openedWindowNames.push(name);
          return popup;
        },
      });
      Object.defineProperty((w as unknown as typeof globalThis).HTMLElement.prototype, 'clientWidth', {
        get(this: HTMLElement) {
          return this.classList.contains('screen') ? screen.width : 0;
        },
      });
      Object.defineProperty((w as unknown as typeof globalThis).HTMLElement.prototype, 'clientHeight', {
        get(this: HTMLElement) {
          return this.classList.contains('screen') ? screen.height : 0;
        },
      });
    },
  });
  openedWindows.push(window);
  const doc = window.document;
  return {
    window,
    popup,
    openedWindowNames,
    key(key, target = window) {
      target.document.dispatchEvent(new (target as unknown as typeof globalThis).KeyboardEvent('keydown', { key, bubbles: true }));
    },
    current: () => Number(doc.querySelector<HTMLElement>('.screen')!.dataset.current),
    shownSlideTitle: () => doc.querySelector('.screen .slide')!.shadowRoot?.querySelector('[data-ph="title"]')?.textContent ?? undefined,
    passTime(ms) {
      clock.now += ms;
      presenterTicks.forEach((tick) => tick());
    },
  };
}

describe('発表用 HTML の表示（JS）', () => {
  it('開くと1枚目を、テーマ CSS 付きの Shadow DOM に描く', async () => {
    const p = await play();
    expect(p.current()).toBe(0);
    expect(p.shownSlideTitle()).toBe('Slide Studio');
    const root = p.window.document.querySelector('.screen .slide')!.shadowRoot!;
    expect(root.querySelector('style')!.textContent).toContain('[data-ph="title"]');
  });

  it.each(['ArrowRight', 'ArrowDown', ' ', 'PageDown'])('%s で次へ', async (key) => {
    const p = await play();
    p.key(key);
    expect(p.current()).toBe(1);
    expect(p.shownSlideTitle()).toBe('このファイルの仕組み');
  });

  it.each(['ArrowLeft', 'ArrowUp', 'PageUp'])('%s で前へ', async (key) => {
    const p = await play();
    p.key('End');
    p.key(key);
    expect(p.current()).toBe(3);
  });

  it('クリックで次へ。Home / End で最初 / 最後へ。端より先へは行かない', async () => {
    const p = await play();
    p.window.document.querySelector<HTMLElement>('.screen')!.click();
    expect(p.current()).toBe(1);
    p.key('End');
    expect(p.current()).toBe(4);
    p.key('ArrowRight');
    expect(p.current()).toBe(4);
    p.key('Home');
    expect(p.current()).toBe(0);
    p.key('ArrowLeft');
    expect(p.current()).toBe(0);
  });

  it('画面の大きさに合わせて縦横比を保って拡大縮小し、大きさが変わると合わせ直す', async () => {
    const screen = { width: 960, height: 800 };
    const p = await play({ screen });
    const slide = p.window.document.querySelector<HTMLElement>('.screen .slide')!;
    const frame = p.window.document.querySelector<HTMLElement>('.screen .frame')!;
    expect(slide.style.transform).toBe('scale(0.5)');
    expect([frame.style.width, frame.style.height]).toEqual(['960px', '540px']);
    screen.width = 3000;
    screen.height = 540;
    p.window.dispatchEvent(new (p.window as unknown as typeof globalThis).Event('resize'));
    expect(slide.style.transform).toBe('scale(0.5)');
    screen.height = 1620;
    p.window.dispatchEvent(new (p.window as unknown as typeof globalThis).Event('resize'));
    expect(slide.style.transform).toBe('scale(1.5)');
    expect([frame.style.width, frame.style.height]).toEqual(['2880px', '1620px']);
  });

  it('P で発表者の画面（別ウィンドウ）を開き、今のスライド・次のスライド・ノート・位置・経過時間を出す', async () => {
    const p = await play();
    p.key('ArrowRight');
    p.key('p');
    const doc = p.popup!.document;
    const part = (name: string) => doc.querySelector<HTMLElement>(`[data-presenter="${name}"]`)!;
    expect(part('notes').textContent).toBe('発表者ノートは <aside data-notes> に書く。スライドには表示されない。');
    expect(part('position').textContent).toBe('2 / 5');
    expect(part('elapsed').textContent).toBe('00:00');
    const titleIn = (name: string) => part(name).querySelector('.slide')!.shadowRoot!.querySelector('[data-ph="title"]')?.textContent;
    expect(titleIn('current')).toBe('このファイルの仕組み');
    expect(titleIn('next')).toBe('位置の上書きと自由配置');
  });

  it('発表者の画面は元の画面と同期する（どちらで送っても両方が変わる）', async () => {
    const p = await play();
    p.key('p');
    const doc = p.popup!.document;
    const position = () => doc.querySelector('[data-presenter="position"]')!.textContent;
    p.key('ArrowRight');
    expect(position()).toBe('2 / 5');
    p.key('ArrowRight', p.popup!);
    expect(p.current()).toBe(2);
    expect(position()).toBe('3 / 5');
    p.key('End', p.popup!);
    expect(p.current()).toBe(4);
    expect(doc.querySelector('[data-presenter="notes"]')!.textContent).toBe('画像のスライドのノート\n2行目 </script> & <b>');
    expect(doc.querySelector('[data-presenter="next"] .slide')!.shadowRoot?.innerHTML ?? '').toBe('');
  });

  it('発表者の画面は名前の無い新しいウィンドウ（_blank）で開く（同時に開いた別の発表用 HTML の発表者の画面を使い回さないように。Step 9 audit-1 #3）', async () => {
    const p = await play();
    p.key('p');
    expect(p.openedWindowNames).toEqual(['_blank']);
    p.key('p');
    expect(p.openedWindowNames).toEqual(['_blank']);
  });

  it('別ウィンドウを開けない（ポップアップを止められた）ときは、ノートを元の画面に重ねて出す', async () => {
    const p = await play({ popupBlocked: true });
    const overlay = p.window.document.querySelector<HTMLElement>('.notes-overlay')!;
    expect(overlay.hidden).toBe(true);
    p.key('p');
    expect(overlay.hidden).toBe(false);
  });

  it('N でノートの重ね表示を切り替え、送るとノートも変わる', async () => {
    const p = await play();
    const overlay = p.window.document.querySelector<HTMLElement>('.notes-overlay')!;
    p.key('n');
    expect(overlay.hidden).toBe(false);
    p.key('ArrowRight');
    expect(overlay.textContent).toBe('発表者ノートは <aside data-notes> に書く。スライドには表示されない。');
    p.key('n');
    expect(overlay.hidden).toBe(true);
  });

  it('同じ画像を使うどのスライドにも、画像の表の data URI を src にして描く（元の画面と発表者の画面）', async () => {
    const pngUri = (await dataUriSrc({ [PNG]: bigPng }))(PNG);
    const p = await play({ deck: deckUsingPngOn(2), imagesOfDeck: { [PNG]: bigPng } });
    const srcIn = (host: Element) => host.shadowRoot!.querySelector('img')?.getAttribute('src');
    const main = p.window.document.querySelector('.screen .slide')!;
    expect(srcIn(main)).toBe(pngUri);
    p.key('p');
    const presenterSlide = (part: string) => p.popup!.document.querySelector(`[data-presenter="${part}"] .slide`)!;
    expect(srcIn(presenterSlide('current'))).toBe(pngUri);
    expect(srcIn(presenterSlide('next'))).toBe(pngUri);
    p.key('ArrowRight');
    expect(srcIn(main)).toBe(pngUri);
    expect(srcIn(presenterSlide('current'))).toBe(pngUri);
  });

  it('発表者の画面の経過時間は、開いてからの時間を出す', async () => {
    const p = await play();
    p.key('p');
    p.passTime(65_000);
    expect(p.popup!.document.querySelector('[data-presenter="elapsed"]')!.textContent).toBe('01:05');
  });

  it.each([
    ['発表者の画面', 'presenter'],
    ['元の画面', 'main'],
  ] as const)('%sで R を押すと、経過時間を 0 に戻し、そこから数え直す', async (_, where) => {
    const p = await play();
    p.key('p');
    const elapsed = () => p.popup!.document.querySelector('[data-presenter="elapsed"]')!.textContent;
    p.passTime(65_000);
    p.key('r', where === 'presenter' ? p.popup! : p.window);
    expect(elapsed()).toBe('00:00');
    p.passTime(3_000);
    expect(elapsed()).toBe('00:03');
    p.passTime(10_000);
    p.key('R', p.popup!);
    expect(elapsed()).toBe('00:00');
  });

  it('発表者の画面の経過時間の隣のボタンでも 0 に戻せる（アイコンだけのボタンで、title と aria-label 付き）', async () => {
    const p = await play();
    p.key('p');
    const doc = p.popup!.document;
    p.passTime(65_000);
    const button = doc.querySelector<HTMLButtonElement>('button[data-presenter="reset-elapsed"]')!;
    expect(button.getAttribute('title')).toBeTruthy();
    expect(button.getAttribute('aria-label')).toBe(button.getAttribute('title'));
    expect(button.querySelector('svg')).not.toBeNull();
    button.click();
    expect(doc.querySelector('[data-presenter="elapsed"]')!.textContent).toBe('00:00');
  });

  it('発表者の画面を開いていないときの R は何もしない（落ちない）', async () => {
    const p = await play();
    expect(() => p.key('r')).not.toThrow();
    expect(p.current()).toBe(0);
  });

  it('Ctrl などを押しながらのキーは横取りしない（ブラウザの操作を邪魔しない）', async () => {
    const p = await play();
    p.window.document.dispatchEvent(
      new (p.window as unknown as typeof globalThis).KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true }),
    );
    expect(p.current()).toBe(0);
  });
});
