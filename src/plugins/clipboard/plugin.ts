import type { Plugin } from '../../plugin-api';
import { listenCopyCutPaste } from './events';
import { updateClipboard, type ClipboardMsg } from './update';

export type { ClipboardMsg };

export const clipboard: Plugin<ClipboardMsg> = {
  name: 'clipboard',
  apiVersion: '1.6',
  title: 'コピーと貼り付け',
  description: '選んだ要素をコピー・切り取りし、同じスライドや別のスライドに貼り付ける（Ctrl+C・Ctrl+X・Ctrl+V）',
  update: updateClipboard,
  toolbar: {
    mount(_container, ctx) {
      return listenCopyCutPaste(ctx);
    },
  },
};
