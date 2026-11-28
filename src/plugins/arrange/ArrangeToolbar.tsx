import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  LayoutGrid,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import type { PluginViewProps } from '../../plugin-api/react';
import { canAlign, type AlignEdge, type ArrangeMsg } from './update';

const ALIGN_BUTTONS: { edge: AlignEdge; Icon: LucideIcon; label: string }[] = [
  { edge: 'left', Icon: AlignStartVertical, label: 'スライドの左にそろえる' },
  { edge: 'center', Icon: AlignCenterVertical, label: 'スライドの左右中央にそろえる' },
  { edge: 'right', Icon: AlignEndVertical, label: 'スライドの右にそろえる' },
  { edge: 'top', Icon: AlignStartHorizontal, label: 'スライドの上にそろえる' },
  { edge: 'middle', Icon: AlignCenterHorizontal, label: 'スライドの上下中央にそろえる' },
  { edge: 'bottom', Icon: AlignEndHorizontal, label: 'スライドの下にそろえる' },
];

export function ArrangeToolbar({ model, dispatch }: PluginViewProps) {
  const [open, setOpen] = useState(false);
  const send = (msg: ArrangeMsg) => dispatch(msg);
  const alignable = canAlign(model);
  const toggleLabel = open ? '配置のボタンを閉じる' : '配置のボタンを開く';
  return (
    <>
      <button
        className="icon-button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        title={toggleLabel}
        aria-label={toggleLabel}
      >
        <LayoutGrid />
      </button>
      {open &&
        ALIGN_BUTTONS.map(({ edge, Icon, label }) => (
          <button
            key={edge}
            className="icon-button"
            disabled={!alignable}
            onClick={() => send({ type: 'arrange/Aligned', edge })}
            title={label}
            aria-label={label}
          >
            <Icon />
          </button>
        ))}
    </>
  );
}
