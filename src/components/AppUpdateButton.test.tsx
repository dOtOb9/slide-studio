import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import type { Msg } from '../app/msg';
import { useStore } from '../app/store';
import { AppUpdateButton } from './AppUpdateButton';

const updateApp = vi.hoisted(() => vi.fn());
vi.mock('../io/appUpdate', () => ({ updateApp }));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  useStore.setState(useStore.getInitialState(), true);
  updateApp.mockReset();
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

const send = (...msgs: Msg[]) => act(async () => msgs.forEach((msg) => useStore.getState().dispatch(msg)));
const button = () => container.querySelector('button');

const FOUND: Msg = { type: 'AppUpdateFound', version: '1.2.0' };
const DOWNLOADING: Msg[] = [FOUND, { type: 'AppUpdateAsked' }, { type: 'AppUpdateDownloadStarted' }];

describe('更新のボタン（ツールバー）', () => {
  it('新しい版が無いあいだ（ブラウザ版ではいつも）は何も出さない', async () => {
    await act(async () => root.render(<AppUpdateButton />));
    expect(container.childElementCount).toBe(0);
  });

  it('新しい版があればアイコンを出し、説明に版を書き、押すと更新を始める', async () => {
    await act(async () => root.render(<AppUpdateButton />));
    await send(FOUND);
    expect(button()?.title).toContain('1.2.0');
    expect(button()?.getAttribute('aria-label')).toBe(button()?.title);
    button()?.click();
    expect(updateApp).toHaveBeenCalledOnce();
  });

  it('ダウンロード中は押せず、進み具合を見せる。準備ができたらまた押せる', async () => {
    await act(async () => root.render(<AppUpdateButton />));
    await send(...DOWNLOADING);
    expect(button()?.disabled).toBe(true);
    expect(container.querySelector('[role="status"]')?.textContent).toBe('…');
    await send({ type: 'AppUpdateDownloadProgressed', percent: 42 });
    expect(container.querySelector('[role="status"]')?.textContent).toBe('42%');
    await send({ type: 'AppUpdateDownloaded' });
    expect(button()?.disabled).toBe(false);
    expect(button()?.title).toContain('保存');
  });

  it('インストールを始めたら、アプリの全体を操作できなくする（ノートなどに打った文字が失われないように）', async () => {
    await act(async () => root.render(<App />));
    const app = container.querySelector('.app')!;
    expect(app.hasAttribute('inert')).toBe(false);
    await send(...DOWNLOADING, { type: 'AppUpdateDownloaded' }, { type: 'AppUpdateInstallRequested', fileIsBeingWritten: false });
    expect(app.hasAttribute('inert')).toBe(true);
    await send({ type: 'AppUpdateFailed' });
    expect(app.hasAttribute('inert')).toBe(false);
  });
});
