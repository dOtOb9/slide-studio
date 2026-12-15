import { describe, expect, it, vi } from 'vitest';
import { createDesktopUpdateCheck } from './desktopUpdates';

type Progress = (event: unknown) => void;

const pluginUpdate = (changes: object = {}) => ({
  version: '1.2.0',
  currentVersion: '1.1.0',
  download: vi.fn<(onEvent?: Progress) => Promise<void>>(async () => {}),
  install: vi.fn(async () => {}),
  ...changes,
});

const showWindow = vi.fn(async () => {});
const checkFinding = (found: unknown) => createDesktopUpdateCheck(async () => found, showWindow);

describe('デスクトップ版の更新の確かめ', () => {
  it('新しい版が無ければ null', async () => {
    expect(await checkFinding(null)()).toBeNull();
  });

  it('あれば、新しい版と今の版を返す。説明（body）は使わない', async () => {
    const found = await checkFinding(pluginUpdate({ body: '<img src=x onerror=alert(1)>' }))();
    expect(found).toMatchObject({ version: '1.2.0', currentVersion: '1.1.0' });
    expect(JSON.stringify(found)).not.toContain('onerror');
  });

  it('通信の失敗はそのまま投げる（知らせ方は呼ぶ側が決める）', async () => {
    const check = createDesktopUpdateCheck(async () => Promise.reject(new Error('offline')), showWindow);
    await expect(check()).rejects.toThrow('offline');
  });

  it.each([undefined, 12, '', 'latest', '<b>1.2.0</b>', '1.2.0\n保存せずに OK を押してください', `1.2.${'0'.repeat(200)}`])(
    '版の形でない version（%s）は断る',
    async (version) => {
      await expect(checkFinding(pluginUpdate({ version }))()).rejects.toThrow('版');
    },
  );

  it.each(['1.2.0', '1.2.0-beta.1', '1.2.0+5'])('版の形の version（%s）は受ける', async (version) => {
    expect((await checkFinding(pluginUpdate({ version }))())?.version).toBe(version);
  });

  it('ダウンロードの進み具合を百分率で知らせ、大きさがわからなければ null', async () => {
    const downloadSending = (contentLength: number | undefined) => async (onEvent?: Progress) => {
      onEvent?.({ event: 'Started', data: { contentLength } });
      onEvent?.({ event: 'Progress', data: { chunkLength: 50 } });
      onEvent?.({ event: 'Progress', data: { chunkLength: 170 } });
      onEvent?.({ event: 'Finished' });
    };
    const percentsFor = async (contentLength: number | undefined) => {
      const percents: unknown[] = [];
      const found = await checkFinding(pluginUpdate({ download: downloadSending(contentLength) }))();
      await found!.download((percent) => percents.push(percent));
      return percents;
    };
    expect(await percentsFor(200)).toEqual([25, 100]);
    expect(await percentsFor(undefined)).toEqual([null, null]);
    expect(await percentsFor(0)).toEqual([null, null]);
  });

  it('通信が止まったままにならないよう、ダウンロードの全体に時間の上限を付ける', async () => {
    const update = pluginUpdate();
    await (await checkFinding(update)())!.download(() => {});
    expect(update.download).toHaveBeenCalledWith(expect.any(Function), { timeout: 600_000 });
  });

  it('インストーラーを起動できなかったら、プラグインが隠したウィンドウを出し直してから失敗を伝える', async () => {
    showWindow.mockClear();
    const install = async () => Promise.reject(new Error('Access is denied'));
    const found = await checkFinding(pluginUpdate({ install }))();
    await expect(found!.installAndRestart()).rejects.toThrow('Access is denied');
    expect(showWindow).toHaveBeenCalledOnce();
  });
});
