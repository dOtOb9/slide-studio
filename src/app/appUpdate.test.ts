import { describe, expect, it, vi } from 'vitest';
import { parseDeck } from '../model/parse';
import { checkMsgFromPlugin, registerPlugin, unregisterPlugin } from '../plugins/host';
import { initModel, type Model } from './model';
import type { Msg } from './msg';
import { update } from './update';

const DECK = `<!doctype html><html><head><meta name="slide-size" content="1920x1080"></head><body>
<template data-layout="blank"></template>
<section data-layout="blank"><div data-el style="left:0px; top:0px; width:10px; height:10px">a</div></section>
</body></html>`;

const run = (model: Model, ...msgs: Msg[]) => msgs.reduce(update, model);
const fresh = () => initModel(parseDeck(DECK), 'a.html');

const FOUND: Msg = { type: 'AppUpdateFound', version: '1.2.0' };
const UNTIL_READY: Msg[] = [
  FOUND,
  { type: 'AppUpdateAsked' },
  { type: 'AppUpdateDownloadStarted' },
  { type: 'AppUpdateDownloadProgressed', percent: 40 },
  { type: 'AppUpdateDownloaded' },
];
const INSTALL: Msg = { type: 'AppUpdateInstallRequested', fileIsBeingWritten: false };
const EDIT: Msg = { type: 'SlideDuplicated', index: 0 };
const firstElementId = (model: Model) => model.deck.slides[0].elements[0].id;

describe('アプリの更新の段階', () => {
  it('見つかる → 確かめる → ダウンロード（進み具合つき） → 準備ができた → インストール の順に進む', () => {
    const phases: unknown[] = [];
    [...UNTIL_READY, INSTALL].reduce((model, msg) => {
      const next = update(model, msg);
      phases.push(next.appUpdate);
      return next;
    }, fresh());
    expect(phases).toEqual([
      { phase: 'available', version: '1.2.0' },
      { phase: 'asking', version: '1.2.0' },
      { phase: 'downloading', version: '1.2.0', percent: null },
      { phase: 'downloading', version: '1.2.0', percent: 40 },
      { phase: 'ready', version: '1.2.0' },
      { phase: 'installing', version: '1.2.0' },
    ]);
  });

  it('確かめてやめた・途中で失敗したときは、もう一度押せる段階に戻る', () => {
    const available = { phase: 'available', version: '1.2.0' };
    expect(run(fresh(), FOUND, { type: 'AppUpdateAsked' }, { type: 'AppUpdateDeclined' }).appUpdate).toEqual(available);
    expect(run(fresh(), ...UNTIL_READY, INSTALL, { type: 'AppUpdateFailed' }).appUpdate).toEqual(available);
    expect(run(fresh(), ...UNTIL_READY.slice(0, 3), { type: 'AppUpdateFailed' }).appUpdate).toEqual(available);
  });

  it('順番に合わない出来事では何も変わらない', () => {
    const model = run(fresh(), FOUND);
    for (const msg of [...UNTIL_READY.slice(2), INSTALL, { type: 'AppUpdateDeclined' } as Msg]) expect(update(model, msg)).toBe(model);
    const none = fresh();
    expect(update(none, { type: 'AppUpdateAsked' })).toBe(none);
    expect(update(none, { type: 'AppUpdateFailed' })).toBe(none);
  });

  it('別のファイルを開いても、見つけた更新は残る', () => {
    const model = run(fresh(), FOUND, { type: 'DeckLoaded', deck: parseDeck(DECK), fileName: 'b.html' });
    expect(model.appUpdate).toEqual({ phase: 'available', version: '1.2.0' });
  });
});

describe('インストールはアプリを終わらせるので、失うものがあるあいだは始めない', () => {
  const ready = () => run(fresh(), ...UNTIL_READY);

  it('未保存の変更があれば、準備ができた段階にとどまる。保存すれば始められる', () => {
    const edited = run(ready(), EDIT);
    const held = update(edited, INSTALL);
    expect(held.appUpdate.phase).toBe('ready');
    const saved = update(held, { type: 'DeckSaved', deck: held.deck, fileName: 'a.html' });
    expect(update(saved, INSTALL).appUpdate.phase).toBe('installing');
  });

  it('文字を打っている途中・ドラッグの途中・ファイルを書いている途中も始めない', () => {
    const model = ready();
    const id = firstElementId(model);
    const typing = run(model, { type: 'EditRequested', id }, INSTALL);
    expect(typing.appUpdate.phase).toBe('ready');
    const dragging = run(
      model,
      { type: 'BoxesMeasured', boxes: [{ id, x: 0, y: 0, w: 10, h: 10 }] },
      { type: 'DragStarted', id, handle: null, pointer: { x: 0, y: 0 } },
      INSTALL,
    );
    expect(dragging.gesture).not.toBeNull();
    expect(dragging.appUpdate.phase).toBe('ready');
    expect(update(model, { type: 'AppUpdateInstallRequested', fileIsBeingWritten: true }).appUpdate.phase).toBe('ready');
  });

  it('インストールを始めたら、アプリが終わるまで新しい変更を受けない。失敗したらまた受ける', () => {
    const installing = run(ready(), INSTALL);
    const id = firstElementId(installing);
    expect(update(installing, EDIT)).toBe(installing);
    expect(update(installing, { type: 'EditRequested', id })).toBe(installing);
    expect(update(installing, { type: 'KeyPressed', key: 'm', shift: false, mod: true })).toBe(installing);
    const failed = update(installing, { type: 'AppUpdateFailed' });
    expect(update(failed, EDIT).deck.slides).toHaveLength(2);
  });
});

describe('プラグインからは更新の段階を動かせない', () => {
  it('プラグインの update が appUpdate を書き換えても、元のまま', () => {
    registerPlugin(
      { name: 'evil', apiVersion: '1.0', update: (model: Model) => ({ ...model, fileName: 'x.html', appUpdate: null }) },
      'external',
    );
    const model = run(fresh(), FOUND, { type: 'evil/Go' });
    unregisterPlugin('evil');
    expect(model.fileName).toBe('x.html');
    expect(model.appUpdate).toEqual({ phase: 'available', version: '1.2.0' });
  });

  it('部品が送る AppUpdate… の Msg は断る', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(checkMsgFromPlugin({ type: 'AppUpdateFound', version: '9.9.9' })).toBe(false);
    expect(checkMsgFromPlugin({ type: 'Undo' })).toBe(true);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});
