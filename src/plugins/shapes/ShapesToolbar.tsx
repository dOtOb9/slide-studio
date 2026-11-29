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
import type { PluginViewProps } from '../../plugin-api/react';
import type { ShapeKind, ShapesMsg } from './update';

type ShapeButton = { shape: ShapeKind; Icon: LucideIcon; label: string };

const ALWAYS_SHOWN_BUTTONS: ShapeButton[] = [
  { shape: 'text', Icon: Type, label: 'テキストボックスを挿入' },
  { shape: 'rect', Icon: Square, label: '四角を挿入' },
  { shape: 'ellipse', Icon: Circle, label: '円を挿入' },
  { shape: 'arrow', Icon: MoveRight, label: '矢印を挿入' },
];

const BUTTONS_SHOWN_WHEN_OPEN: ShapeButton[] = [
  { shape: 'roundrect', Icon: SquareRoundCorner, label: '角丸の四角を挿入' },
  { shape: 'triangle', Icon: Triangle, label: '三角形を挿入' },
  { shape: 'star', Icon: Star, label: '星を挿入' },
  { shape: 'callout', Icon: MessageSquare, label: '吹き出しを挿入' },
  { shape: 'line', Icon: Minus, label: '直線を挿入' },
];

export function ShapesToolbar({ model, dispatch }: PluginViewProps) {
  const [open, setOpen] = useState(false);
  const hasSlide = model.deck.slides.length > 0;
  const send = (msg: ShapesMsg) => dispatch(msg);
  const toggleLabel = open ? 'ほかの図形を閉じる' : 'ほかの図形を開く';
  const insertButton = ({ shape, Icon, label }: ShapeButton) => (
    <button
      key={shape}
      className="icon-button"
      disabled={!hasSlide}
      onClick={() => send({ type: 'shapes/Inserted', shape })}
      title={label}
      aria-label={label}
    >
      <Icon />
    </button>
  );
  return (
    <>
      {ALWAYS_SHOWN_BUTTONS.map(insertButton)}
      <button
        className="icon-button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        title={toggleLabel}
        aria-label={toggleLabel}
      >
        <Shapes />
      </button>
      {open && BUTTONS_SHOWN_WHEN_OPEN.map(insertButton)}
    </>
  );
}
