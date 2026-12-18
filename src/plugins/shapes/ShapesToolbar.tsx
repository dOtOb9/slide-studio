import {
  Circle,
  MessageSquare,
  Minus,
  MoveRight,
  Shapes,
  Square,
  SquareRoundCorner,
  Star,
  Triangle,
  Type,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '../../plugin-api/IconButton';
import type { PluginViewProps } from '../../plugin-api/react';
import type { ShapeKind, ShapesMsg } from './update';

type ShapeButton = { shape: ShapeKind; Icon: LucideIcon; label: string; title: string };

const ALWAYS_SHOWN_BUTTONS: ShapeButton[] = [
  { shape: 'text', Icon: Type, label: 'テキスト', title: 'テキストボックスを挿入' },
  { shape: 'rect', Icon: Square, label: '四角', title: '四角を挿入' },
  { shape: 'ellipse', Icon: Circle, label: '円', title: '円を挿入' },
  { shape: 'arrow', Icon: MoveRight, label: '矢印', title: '矢印を挿入' },
];

const BUTTONS_SHOWN_WHEN_OPEN: ShapeButton[] = [
  { shape: 'roundrect', Icon: SquareRoundCorner, label: '角丸四角', title: '角丸の四角を挿入' },
  { shape: 'triangle', Icon: Triangle, label: '三角形', title: '三角形を挿入' },
  { shape: 'star', Icon: Star, label: '星', title: '星を挿入' },
  { shape: 'callout', Icon: MessageSquare, label: '吹き出し', title: '吹き出しを挿入' },
  { shape: 'line', Icon: Minus, label: '直線', title: '直線を挿入' },
];

export function ShapesToolbar({ model, dispatch }: PluginViewProps) {
  const [open, setOpen] = useState(false);
  const hasSlide = model.deck.slides.length > 0;
  const send = (msg: ShapesMsg) => dispatch(msg);
  const toggleTitle = open ? 'ほかの図形を閉じる' : 'ほかの図形を開く';
  const insertButton = ({ shape, Icon, label, title }: ShapeButton) => (
    <IconButton key={shape} label={label} title={title} disabled={!hasSlide} onClick={() => send({ type: 'shapes/Inserted', shape })}>
      <Icon />
    </IconButton>
  );
  return (
    <>
      {ALWAYS_SHOWN_BUTTONS.map(insertButton)}
      <IconButton label="ほかの図形" title={toggleTitle} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Shapes />
      </IconButton>
      {open && BUTTONS_SHOWN_WHEN_OPEN.map(insertButton)}
    </>
  );
}
