import { ALargeSmall, Ban, Baseline, Bold, Italic, PaintBucket, TextAlignCenter, TextAlignEnd, TextAlignStart, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { IconButton } from '../../plugin-api/IconButton';
import type { PluginViewProps } from '../../plugin-api/react';
import { useLeftShiftToStayInsideWindow } from './insideWindow';
import { currentFormat, formatTarget, type ColorTarget, type CurrentFormat, type FormatMsg, type TextAlign } from './update';
import './style.css';

const FONT_SIZES_PX = [12, 16, 20, 24, 28, 32, 40, 48, 56, 64, 72, 96, 120, 144];
const FONT_SIZE_NOT_WRITTEN = '';
const FONT_SIZE_WRITTEN_NOT_IN_PX = 'written-not-in-px';

const PRESET_COLORS: { color: string; name: string }[] = [
  { color: '#1f2933', name: '黒' },
  { color: '#ffffff', name: '白' },
  { color: '#868e96', name: '灰色' },
  { color: '#e03131', name: '赤' },
  { color: '#f08c00', name: 'オレンジ' },
  { color: '#2f9e44', name: '緑' },
  { color: '#1c7ed6', name: '青' },
  { color: '#7048e8', name: '紫' },
];

const ALIGN_BUTTONS: { align: TextAlign; Icon: LucideIcon; label: string; title: string }[] = [
  { align: 'left', Icon: TextAlignStart, label: '左揃え', title: '文字を左揃え' },
  { align: 'center', Icon: TextAlignCenter, label: '中央揃え', title: '文字を中央揃え' },
  { align: 'right', Icon: TextAlignEnd, label: '右揃え', title: '文字を右揃え' },
];

const COLOR_BUTTONS: { target: ColorTarget; Icon: LucideIcon; label: string; title: string; read: (f: CurrentFormat) => string | null }[] = [
  { target: 'text', Icon: Baseline, label: '文字色', title: '文字の色', read: (f) => f.color },
  { target: 'fill', Icon: PaintBucket, label: '塗り', title: '塗り', read: (f) => f.fill },
];

const NOTHING_SELECTED: CurrentFormat = { fontSize: null, fontSizeNotInPx: null, bold: false, italic: false, align: null, color: null, fill: null };

function sizeOptions(current: number | null): number[] {
  if (current === null || FONT_SIZES_PX.includes(current)) return FONT_SIZES_PX;
  return [...FONT_SIZES_PX, current].sort((a, b) => a - b);
}

function selectedSizeOption(f: CurrentFormat): string {
  if (f.fontSize !== null) return String(f.fontSize);
  return f.fontSizeNotInPx !== null ? FONT_SIZE_WRITTEN_NOT_IN_PX : FONT_SIZE_NOT_WRITTEN;
}

function keepEscapeThatClosedThePaletteFromDeselecting(e: KeyboardEvent) {
  e.stopPropagation();
}

function closeSoItDoesNotReopenWhenEnabledAgain(setOpen: (open: boolean) => void) {
  setOpen(false);
}

function useCloseOnPointerDownOutsideOrEscape(
  ref: RefObject<HTMLElement | null>,
  shown: boolean,
  setOpen: (open: boolean) => void,
) {
  useEffect(() => {
    if (!shown) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      keepEscapeThatClosedThePaletteFromDeselecting(e);
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [ref, shown, setOpen]);
}

function ColorPicker({
  target,
  Icon,
  label,
  title,
  current,
  disabled,
  send,
}: {
  target: ColorTarget;
  Icon: LucideIcon;
  label: string;
  title: string;
  current: string | null;
  disabled: boolean;
  send: (msg: FormatMsg) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const paletteRef = useRef<HTMLSpanElement>(null);
  if (disabled && open) closeSoItDoesNotReopenWhenEnabledAgain(setOpen);
  const shown = open && !disabled;
  useCloseOnPointerDownOutsideOrEscape(rootRef, shown, setOpen);
  const shiftLeft = useLeftShiftToStayInsideWindow(paletteRef, shown);

  const choose = (color: string | null) => {
    send({ type: 'format/ColorSet', target, color });
    setOpen(false);
  };
  const noneTitle = `${title}を指定しない`;

  return (
    <span className="format-color" ref={rootRef}>
      <IconButton
        label={label}
        title={title}
        extraClassName="format-color-button"
        disabled={disabled}
        aria-expanded={shown}
        onClick={() => setOpen(!open)}
      >
        <Icon />
        <span className="format-color-bar" style={{ background: current ?? 'transparent' }} />
      </IconButton>
      {shown && (
        <span ref={paletteRef} className="format-palette" style={{ left: -shiftLeft }} role="group" aria-label={title}>
          {PRESET_COLORS.map(({ color, name }) => (
            <button
              key={color}
              className="format-swatch"
              style={{ background: color }}
              aria-pressed={current === color}
              onClick={() => choose(color)}
              title={`${title}: ${name}`}
              aria-label={`${title}: ${name}`}
            />
          ))}
          <IconButton label="なし" title={noneTitle} aria-pressed={current === null} onClick={() => choose(null)}>
            <Ban />
          </IconButton>
        </span>
      )}
    </span>
  );
}

export function FormatToolbar({ model, dispatch }: PluginViewProps) {
  const send = (msg: FormatMsg) => dispatch(msg);
  const target = formatTarget(model);
  const disabled = target === null;
  const f = target ? currentFormat(target.style) : NOTHING_SELECTED;
  const sizeLabel = '文字サイズ';
  const sizeTitle = '文字の大きさ（px）';

  return (
    <>
      <span className="icon-button select-button format-size" title={sizeTitle} aria-disabled={disabled}>
        <span className="format-size-icon-and-value">
          <ALargeSmall />
          <span className="format-size-value">{f.fontSize ?? f.fontSizeNotInPx ?? ''}</span>
        </span>
        <span className="icon-button-label" aria-hidden="true">{sizeLabel}</span>
        <select
          value={selectedSizeOption(f)}
          disabled={disabled}
          aria-label={`${sizeLabel}（px）`}
          onChange={(e) => send({ type: 'format/FontSizeSet', px: e.target.value === FONT_SIZE_NOT_WRITTEN ? null : Number(e.target.value) })}
        >
          <option value={FONT_SIZE_NOT_WRITTEN}>指定しない</option>
          {f.fontSizeNotInPx !== null && (
            <option value={FONT_SIZE_WRITTEN_NOT_IN_PX} disabled>
              {f.fontSizeNotInPx}
            </option>
          )}
          {sizeOptions(f.fontSize).map((px) => (
            <option key={px} value={String(px)}>
              {px}
            </option>
          ))}
        </select>
      </span>
      <IconButton
        label="太字"
        disabled={disabled}
        aria-pressed={f.bold}
        onClick={() => send({ type: 'format/Toggled', style: 'bold' })}
      >
        <Bold />
      </IconButton>
      <IconButton
        label="斜体"
        disabled={disabled}
        aria-pressed={f.italic}
        onClick={() => send({ type: 'format/Toggled', style: 'italic' })}
      >
        <Italic />
      </IconButton>
      {ALIGN_BUTTONS.map(({ align, Icon, label, title }) => (
        <IconButton
          key={align}
          label={label}
          title={title}
          disabled={disabled}
          aria-pressed={f.align === align}
          onClick={() => send({ type: 'format/AlignSet', align })}
        >
          <Icon />
        </IconButton>
      ))}
      {COLOR_BUTTONS.map(({ target: colorTarget, Icon, label, title, read }) => (
        <ColorPicker
          key={colorTarget}
          target={colorTarget}
          Icon={Icon}
          label={label}
          title={title}
          current={read(f)}
          disabled={disabled}
          send={send}
        />
      ))}
    </>
  );
}
