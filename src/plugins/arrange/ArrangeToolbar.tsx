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
import { IconButton } from '../../plugin-api/IconButton';
import type { PluginViewProps } from '../../plugin-api/react';
import { canAlign, canRestack, type AlignEdge, type ArrangeMsg, type RestackMove } from './update';

const ALIGN_BUTTONS: { edge: AlignEdge; Icon: LucideIcon; label: string; title: string }[] = [
  { edge: 'left', Icon: AlignStartVertical, label: '左端', title: 'スライドの左にそろえる' },
  { edge: 'center', Icon: AlignCenterVertical, label: '左右中央', title: 'スライドの左右中央にそろえる' },
  { edge: 'right', Icon: AlignEndVertical, label: '右端', title: 'スライドの右にそろえる' },
  { edge: 'top', Icon: AlignStartHorizontal, label: '上端', title: 'スライドの上にそろえる' },
  { edge: 'middle', Icon: AlignCenterHorizontal, label: '上下中央', title: 'スライドの上下中央にそろえる' },
  { edge: 'bottom', Icon: AlignEndHorizontal, label: '下端', title: 'スライドの下にそろえる' },
];

const RESTACK_BUTTONS: { to: RestackMove; Icon: LucideIcon; label: string; title: string }[] = [
  { to: 'front', Icon: BringToFront, label: '最前面', title: '最前面へ移動' },
  { to: 'forward', Icon: LayersArrowUp, label: '前面へ', title: '前面へ移動' },
  { to: 'backward', Icon: LayersArrowDown, label: '背面へ', title: '背面へ移動' },
  { to: 'back', Icon: SendToBack, label: '最背面', title: '最背面へ移動' },
];

export function ArrangeToolbar({ model, dispatch }: PluginViewProps) {
  const [open, setOpen] = useState(false);
  const send = (msg: ArrangeMsg) => dispatch(msg);
  const alignable = canAlign(model);
  const toggleTitle = open ? '配置のボタンを閉じる' : '配置のボタンを開く';
  return (
    <>
      <IconButton label="配置" title={toggleTitle} aria-expanded={open} onClick={() => setOpen(!open)}>
        <LayoutGrid />
      </IconButton>
      {open &&
        ALIGN_BUTTONS.map(({ edge, Icon, label, title }) => (
          <IconButton
            key={edge}
            label={label}
            title={title}
            disabled={!alignable}
            onClick={() => send({ type: 'arrange/Aligned', edge })}
          >
            <Icon />
          </IconButton>
        ))}
      {open &&
        RESTACK_BUTTONS.map(({ to, Icon, label, title }) => (
          <IconButton
            key={to}
            label={label}
            title={title}
            disabled={!canRestack(model, to)}
            onClick={() => send({ type: 'arrange/Restacked', to })}
          >
            <Icon />
          </IconButton>
        ))}
    </>
  );
}
