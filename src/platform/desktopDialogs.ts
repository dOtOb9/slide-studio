import { ask, message } from '@tauri-apps/plugin-dialog';
import type { DesktopDialogs } from './desktop';

const DIALOG_TITLE = 'Slide Studio';

export const tauriDialogs: DesktopDialogs = {
  ask: (question) => ask(question, { title: DIALOG_TITLE, kind: 'warning', okLabel: 'OK', cancelLabel: 'キャンセル' }),
  tell: async (text) => {
    await message(text, { title: DIALOG_TITLE, kind: 'info', okLabel: 'OK' });
  },
};
