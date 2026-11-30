import type { PluginContext } from '../../plugin-api';
import { clipboardTokenOf, type ClipboardMsg } from './update';

export const CLIPBOARD_MARK_TYPE = 'application/x-slide-studio-element';

const INPUT_TYPES_WHERE_NO_TEXT_CAN_BE_TYPED = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'image', 'file', 'range', 'color', 'hidden']);

function isTextTarget(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return !INPUT_TYPES_WHERE_NO_TEXT_CAN_BE_TYPED.has(target.type);
  return target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable);
}

function hasImageFile(data: DataTransfer): boolean {
  const files = Array.from(data.files ?? []);
  const items = Array.from(data.items ?? []);
  return files.some((f) => f.type.startsWith('image/')) || items.some((i) => i.kind === 'file' && i.type.startsWith('image/'));
}

export function listenCopyCutPaste(ctx: PluginContext, newToken: () => string = () => crypto.randomUUID()): () => void {
  const leaveToBrowser = (e: ClipboardEvent) => ctx.getModel().editingId !== null || isTextTarget(e.target) || !e.clipboardData;

  const userSelectedTextOutsideSlides = () => {
    const selection = getSelection();
    const area = ctx.slideArea();
    const insideSlideArea = !!area && !!selection?.anchorNode && area.contains(selection.anchorNode);
    return !!selection && !selection.isCollapsed && !insideSlideArea;
  };

  const copyOrCut = (type: 'clipboard/Copied' | 'clipboard/Cut') => (e: ClipboardEvent) => {
    if (leaveToBrowser(e) || userSelectedTextOutsideSlides()) return;
    const token = newToken();
    const msg: ClipboardMsg = { type, token };
    ctx.dispatch(msg);
    const nothingSelectedSoBrowserCopiesAsUsual = clipboardTokenOf(ctx.getModel()) !== token;
    if (nothingSelectedSoBrowserCopiesAsUsual) return;
    e.preventDefault();
    e.clipboardData!.setData(CLIPBOARD_MARK_TYPE, token);
  };

  const onPaste = (e: ClipboardEvent) => {
    if (leaveToBrowser(e)) return;
    const data = e.clipboardData!;
    const imageWinsSoImagesPluginInsertsIt = hasImageFile(data);
    if (imageWinsSoImagesPluginInsertsIt) return;
    const markWrittenByLatestCopyInThisWindow = data.getData(CLIPBOARD_MARK_TYPE);
    if (!markWrittenByLatestCopyInThisWindow) return;
    const before = ctx.getModel();
    const msg: ClipboardMsg = { type: 'clipboard/Pasted', token: markWrittenByLatestCopyInThisWindow };
    ctx.dispatch(msg);
    if (ctx.getModel() !== before) e.preventDefault();
  };

  const onCopy = copyOrCut('clipboard/Copied');
  const onCut = copyOrCut('clipboard/Cut');
  window.addEventListener('copy', onCopy);
  window.addEventListener('cut', onCut);
  window.addEventListener('paste', onPaste);
  return () => {
    window.removeEventListener('copy', onCopy);
    window.removeEventListener('cut', onCut);
    window.removeEventListener('paste', onPaste);
  };
}
