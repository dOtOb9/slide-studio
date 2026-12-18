import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useStore } from './app/store';
import { Toolbar } from './components/Toolbar';
import { api } from './plugin-api';
import { registerBuiltinPlugins } from './plugins/builtin';
import { pluginFromModule, registerPlugin } from './plugins/host';

const cssFiles = import.meta.glob<string>('./**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const viewFiles = import.meta.glob<string>(['./components/**/*.tsx', './plugins/**/*.tsx', './plugin-api/**/*.tsx', '!./**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const THE_ONLY_PLACE_THAT_WRITES_AN_ICON_BUTTON_TAG = './plugin-api/IconButton.tsx';

const BUTTONS_WHOSE_LOOK_IS_THE_CHOICE: Record<string, string> = {
  'format-swatch': '色のパレットの色の見本（色そのものを選ぶ）',
  'table-picker-cell': '表のピッカーのます目（行と列の数を選ぶ）',
};

interface Rule {
  file: string;
  selectors: string[];
  body: string;
}

function splitSelectorsOnlyAtCommasOutsideParens(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) {
      out.push(list.slice(start, i));
      start = i + 1;
    }
  }
  out.push(list.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

function parseFlatRulesWithoutNestedAtRules(file: string, css: string): Rule[] {
  const rules: Rule[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    rules.push({ file, selectors: splitSelectorsOnlyAtCommasOutsideParens(m[1]), body: m[2] });
  }
  return rules;
}

const rules = Object.entries(cssFiles).flatMap(([file, css]) => parseFlatRulesWithoutNestedAtRules(file, css));

const BORDER_EXCEPTIONS: Record<string, string> = {
  './index.css .handle → border: 1.5px solid var(--accent)': 'キャンバス上の選択枠のハンドル（操作の対象を示す）',
};

function borderDeclarations(): string[] {
  const found: string[] = [];
  for (const r of rules) {
    for (const m of r.body.matchAll(/\bborder(-top|-right|-bottom|-left)?\s*:\s*([^;]+)/g)) {
      const value = m[2].trim();
      if (value === 'none' || value === '0') continue;
      found.push(`${r.file} ${r.selectors.join(', ')} → border${m[1] ?? ''}: ${value}`);
    }
  }
  return found;
}

type Layer = 'panel-that-stays-open' | 'panel-that-closes-on-outside-press' | 'highlight-that-lets-pointer-through';

const LAYER_OF_EVERY_Z_INDEX: Record<string, Layer> = {
  './index.css .plugin-panel': 'panel-that-stays-open',
  './plugins/search/style.css .search-panel': 'panel-that-stays-open',
  './plugins/table/style.css .table-picker-panel': 'panel-that-closes-on-outside-press',
  './plugins/format/style.css .format-palette': 'panel-that-closes-on-outside-press',
  './plugins/images/style.css .images-drop-highlight': 'highlight-that-lets-pointer-through',
};

function zIndexes(): Map<string, number> {
  const found = new Map<string, number>();
  for (const r of rules) {
    const m = /\bz-index\s*:\s*(-?\d+)/.exec(r.body);
    if (m) found.set(`${r.file} ${r.selectors.join(', ')}`, Number(m[1]));
  }
  return found;
}

function zIndexesOf(layer: Layer): number[] {
  const all = zIndexes();
  return Object.entries(LAYER_OF_EVERY_Z_INDEX)
    .filter(([, l]) => l === layer)
    .map(([rule]) => all.get(rule)!);
}

const SKIP_ARROWS_INSIDE_ATTRIBUTES_SO_TAG_DOES_NOT_END_EARLY = String.raw`(?:=>|[^>])*?`;
const BUTTON_TAG_WITH_ICON_BUTTON_CLASS = new RegExp(
  String.raw`<button\b` +
    SKIP_ARROWS_INSIDE_ATTRIBUTES_SO_TAG_DOES_NOT_END_EARLY +
    String.raw`className=["'][^"']*\bicon-button\b`,
);

it('確かめる CSS が見つかっている（glob の書き間違いで素通りしないように。Vite の ?raw で読むので node:fs も Node の型も要らない）', () => {
  expect(Object.keys(cssFiles)).toContain('./index.css');
  expect(rules.length).toBeGreaterThan(20);
  expect(Object.keys(viewFiles)).toEqual(
    expect.arrayContaining([THE_ONLY_PLACE_THAT_WRITES_AN_ICON_BUTTON_TAG, './components/Toolbar.tsx', './plugins/shapes/ShapesToolbar.tsx']),
  );
});

it('セレクタは括弧の外の「,」だけで分ける', () => {
  expect(splitSelectorsOnlyAtCommasOutsideParens(':where(.group, .plugin-panel) .button, .a[data-x="1,2"]')).toEqual([
    ':where(.group, .plugin-panel) .button',
    '.a[data-x="1,2"]',
  ]);
});

describe('UI の方針', () => {
  it('色は :root の変数にまとめ、ほかの場所に値を直接書かない（Step 7b audit-1 #4）', () => {
    const literal = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?)\(/i;
    const bad = rules
      .filter((r) => !r.selectors.includes(':root'))
      .filter((r) => literal.test(r.body))
      .map((r) => `${r.file} ${r.selectors.join(', ')}`);
    expect(bad).toEqual([]);
  });

  it('境界を線（border）で作らない。例外はこのテストの BORDER_EXCEPTIONS に、宣言1つごとに場所・値と理由を書く', () => {
    const bad = borderDeclarations().filter((declaration) => !(declaration in BORDER_EXCEPTIONS));
    expect(bad).toEqual([]);
  });

  it('BORDER_EXCEPTIONS には、いま実際に線を使っている場所だけを書く（線を消したら例外も消す）', () => {
    const used = new Set(borderDeclarations());
    expect(Object.keys(BORDER_EXCEPTIONS).filter((declaration) => !used.has(declaration))).toEqual([]);
  });

  it('共通クラス（.button / .icon-button）の背景を場所ごとに上書きするときは :where() で詳細度を上げない（詳細度の高い上書きは、後に書いた hover・無効・押下中の色を消す。Step 7b audit-1 #1）', () => {
    const classAloneOrStateRuleOrWrappedInWhere = (sel: string) =>
      /^\.(icon-)?button$/.test(sel) || /:hover|:disabled|\[aria-/.test(sel) || sel.startsWith(':where(');
    const bad = rules
      .filter((r) => /\bbackground\b/.test(r.body))
      .flatMap((r) => r.selectors.map((sel) => ({ file: r.file, sel })))
      .filter(({ sel }) => /\.(icon-)?button\b/.test(sel) && !classAloneOrStateRuleOrWrappedInWhere(sel))
      .map(({ file, sel }) => `${file} ${sel}`);
    expect(bad).toEqual([]);
  });

  it('アプリの部品と同梱のプラグインのアイコンボタンは、目に見えるラベルを必ず付ける plugin-api/IconButton を使い、<button className="icon-button"> を直に書かない（Step 7b audit-1 #2。ラベルの無いアイコンだけのボタンを作らないため）', () => {
    const bad = Object.entries(viewFiles)
      .filter(([file]) => file !== THE_ONLY_PLACE_THAT_WRITES_AN_ICON_BUTTON_TAG)
      .filter(([, src]) => BUTTON_TAG_WITH_ICON_BUTTON_CLASS.test(src))
      .map(([file]) => file);
    expect(bad).toEqual([]);
  });

  it('ツールバーとパネルの中のボタン（同梱のプラグイン・見本の外部プラグイン・開閉で出るボタンも）は、どれも目に見える文字を持ち、aria-label でその文字と違う名前を付けない。例外は BUTTONS_WHOSE_LOOK_IS_THE_CHOICE だけで、それには aria-label を求める', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    registerBuiltinPlugins();
    const untypedJsPathAsStringSoTsSkipsIt: string = '../examples/sticky-note/plugin.js';
    registerPlugin(pluginFromModule(await import(/* @vite-ignore */ untypedJsPathAsStringSoTsSkipsIt), api), 'external');
    const { dispatch } = useStore.getState();
    dispatch({ type: 'SlideSelected', index: 1 });
    dispatch({ type: 'ElementSelected', id: useStore.getState().model.deck.slides[1].elements[0].id });
    dispatch({ type: 'AppUpdateFound', version: '9.9.9' });
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(createElement(Toolbar)));

    const problems = new Map<Element, string | null>();
    const visibleLabels = new Set<string>();
    const exceptionsSeen = new Set<string>();
    const check = (el: Element): string | null => {
      const what = el.getAttribute('title') ?? el.outerHTML.slice(0, 80);
      const exception = Object.keys(BUTTONS_WHOSE_LOOK_IS_THE_CHOICE).find((name) => el.classList.contains(name));
      if (exception) {
        exceptionsSeen.add(exception);
        return el.getAttribute('aria-label')?.trim() ? null : `${what}: 見た目で選ぶボタンなのに aria-label が無い`;
      }
      const text = (el.matches('button') ? el.textContent : el.querySelector(':scope > .icon-button-label')?.textContent ?? '')?.trim() ?? '';
      if (text === '') return `${what}: 目に見える文字が無い`;
      visibleLabels.add(text);
      const ariaLabel = el.getAttribute('aria-label');
      return ariaLabel !== null && ariaLabel !== text ? `${what}: aria-label「${ariaLabel}」が目に見える文字「${text}」と違う` : null;
    };
    const collect = () => {
      for (const el of container.querySelectorAll('button, .icon-button')) problems.set(el, check(el));
    };
    collect();
    const opened = new Set<Element>();
    for (let toggle = container.querySelector('button[aria-expanded="false"]'); toggle; ) {
      opened.add(toggle);
      await act(async () => (toggle as HTMLButtonElement).click());
      collect();
      toggle = [...container.querySelectorAll('button[aria-expanded="false"]')].find((b) => !opened.has(b)) ?? null;
    }

    expect([...problems.values()].filter(Boolean)).toEqual([]);
    expect([...exceptionsSeen].sort()).toEqual(Object.keys(BUTTONS_WHOSE_LOOK_IS_THE_CHOICE).sort());
    expect(opened.size).toBeGreaterThanOrEqual(6);
    expect(problems.size).toBeGreaterThan(100);
    expect([...visibleLabels]).toEqual(expect.arrayContaining(['開く', '新スライド', '付箋', 'アプリ更新', 'ファイルから', 'なし', '次へ', '取り除く', '文字サイズ']));
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  describe('浮かぶパネルの上下（main の合流の確認 #1。検索を開いたままだと表のピッカーのマスが押せなかった）', () => {
    it('z-index を使うルールは、どれも LAYER_OF_EVERY_Z_INDEX に種類を書く（パネルを足したら、開いたままか・外を押すと閉じるかを表に足す）', () => {
      expect([...zIndexes().keys()].filter((rule) => !(rule in LAYER_OF_EVERY_Z_INDEX))).toEqual([]);
    });

    it('LAYER_OF_EVERY_Z_INDEX には、いま実際に z-index を使っているルールだけを書く', () => {
      const used = zIndexes();
      expect(Object.keys(LAYER_OF_EVERY_Z_INDEX).filter((rule) => !used.has(rule))).toEqual([]);
    });

    it('外を押すと閉じるパネル（表のピッカー・色のパレット）は、開いたままのパネル（検索・プラグインの一覧）より必ず上に描く（下に隠れたところを押すと、外を押した扱いで閉じてしまう）', () => {
      const lowestClosingOnOutsidePress = Math.min(...zIndexesOf('panel-that-closes-on-outside-press'));
      const highestStayingOpen = Math.max(...zIndexesOf('panel-that-stays-open'));
      expect(lowestClosingOnOutsidePress).toBeGreaterThan(highestStayingOpen);
    });

    it('検索のパネルはプラグインの一覧より上にしない（同じ値なら DOM で後にある一覧が上に描かれる。PR #29 pr-audit-1 #2）', () => {
      const all = zIndexes();
      expect(all.get('./plugins/search/style.css .search-panel')).toBeLessThanOrEqual(all.get('./index.css .plugin-panel')!);
    });
  });

  it('IconButton の検査は、属性の中の「=>」でタグが終わったと見なさない（<span class="icon-button"> はボタンでないので対象外）', () => {
    expect(BUTTON_TAG_WITH_ICON_BUTTON_CLASS.test('<button onClick={() => go()} className="icon-button">')).toBe(true);
    expect(BUTTON_TAG_WITH_ICON_BUTTON_CLASS.test('<span className="icon-button select-button">')).toBe(false);
  });
});
