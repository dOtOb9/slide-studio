import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  BringToFront,
  LayersArrowDown,
  LayersArrowUp,
  LayoutGrid,
  SendToBack,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import type { PluginViewProps } from '../../plugin-api/react';
import { canAlign, canRestack, type AlignEdge, type ArrangeMsg, type RestackMove } from './update';

const ALIGN_BUTTONS: { edge: AlignEdge; Icon: LucideIcon; label: string }[] = [
  { edge: 'left', Icon: AlignStartVertical, label: 'スライドの左にそろえる' },
  { edge: 'center', Icon: AlignCenterVertical, label: 'スライドの左右中央にそろえる' },
  { edge: 'right', Icon: AlignEndVertical, label: 'スライドの右にそろえる' },
  { edge: 'top', Icon: AlignStartHorizontal, label: 'スライドの上にそろえる' },
  { edge: 'middle', Icon: AlignCenterHorizontal, label: 'スライドの上下中央にそろえる' },
  { edge: 'bottom', Icon: AlignEndHorizontal, label: 'スライドの下にそろえる' },
];

const RESTACK_BUTTONS: { to: RestackMove; Icon: LucideIcon; label: string }[] = [
  { to: 'front', Icon: BringToFront, label: '最前面へ移動' },
  { to: 'forward', Icon: LayersArrowUp, label: '前面へ移動' },
  { to: 'backward', Icon: LayersArrowDown, label: '背面へ移動' },
  { to: 'back', Icon: SendToBack, label: '最背面へ移動' },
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
      {open &&
        RESTACK_BUTTONS.map(({ to, Icon, label }) => (
          <button
            key={to}
            className="icon-button"
            disabled={!canRestack(model, to)}
            onClick={() => send({ type: 'arrange/Restacked', to })}
            title={label}
            aria-label={label}
          >
            <Icon />
          </button>
        ))}
    </>
  );
}
