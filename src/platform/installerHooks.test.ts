import { describe, expect, it } from 'vitest';

const files = import.meta.glob<string>(['/src-tauri/tauri.conf.json', '/src-tauri/installer/*.nsh'], { query: '?raw', import: 'default', eager: true });

const HOOKS = 'installer/hooks.nsh';
const ASK_UNTIL_CLOSED = 'SLIDE_STUDIO_GO_ON_ONLY_AFTER_USER_CLOSED_EVERY_WINDOW';

describe('インストーラーは、ほかに開いている Slide Studio を黙って終わらせない（release audit-1 #1）', () => {
  it('インストーラーに、自分たちの hook を読み込ませる', () => {
    const config = JSON.parse(files['/src-tauri/tauri.conf.json']) as { bundle: { windows: { nsis: { installerHooks: string } } } };
    expect(config.bundle.windows.nsis.installerHooks).toBe(HOOKS);
  });

  it.each(['NSIS_HOOK_PREINSTALL', 'NSIS_HOOK_PREUNINSTALL'])('%s で、すべて閉じられるまで待つ（テンプレートの強制終了はこの後に走る）', (hook) => {
    const body = new RegExp(`!macro ${hook}\\r?\\n([\\s\\S]*?)!macroend`).exec(files[`/src-tauri/${HOOKS}`])?.[1];
    expect(body).toContain(`!insertmacro ${ASK_UNTIL_CLOSED}`);
  });
});
