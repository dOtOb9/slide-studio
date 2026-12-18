import { Table } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { IconButton } from '../../plugin-api/IconButton';
import type { PluginViewProps } from '../../plugin-api/react';
import { useLeftShiftToStayInsideWindow } from './insideWindow';
import { MAX_COLS, MAX_ROWS, type TableMsg } from './update';
import './style.css';

const TITLE = '表を挿入（行と列の数を選ぶ）';

type Size = { rows: number; cols: number };

const SMALLEST: Size = { rows: 1, cols: 1 };

const counts = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

const sizeLabel = ({ rows, cols }: Size) => `${rows} 行 × ${cols} 列`;

function keepEscapeThatClosedThePickerFromDeselecting(e: KeyboardEvent) {
  e.stopPropagation();
}

function useCloseOnPointerDownOutsideOrEscape(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  setOpen: (open: boolean) => void,
) {
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      keepEscapeThatClosedThePickerFromDeselecting(e);
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [ref, open, setOpen]);
}

export function TableToolbar({ model, dispatch }: PluginViewProps) {
  const [open, setOpen] = useState(false);
  const [pointed, setPointed] = useState<Size>(SMALLEST);
  const rootRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const hasSlide = model.deck.slides.length > 0;

  useCloseOnPointerDownOutsideOrEscape(rootRef, open, setOpen);
  const shiftLeft = useLeftShiftToStayInsideWindow(panelRef, open);

  const insert = (size: Size) => {
    const msg: TableMsg = { type: 'table/Inserted', ...size };
    dispatch(msg);
    setOpen(false);
  };

  return (
    <span className="table-picker" ref={rootRef}>
      <IconButton
        label="表"
        title={TITLE}
        disabled={!hasSlide}
        aria-expanded={open}
        onClick={() => {
          setPointed(SMALLEST);
          setOpen(!open);
        }}
      >
        <Table />
      </IconButton>
      {open && (
        <div
          ref={panelRef}
          className="table-picker-panel"
          style={{ left: -shiftLeft }}
          onPointerLeave={() => setPointed(SMALLEST)}
        >
          <div className="table-picker-grid" style={{ gridTemplateColumns: `repeat(${MAX_COLS}, auto)` }}>
            {counts(MAX_ROWS).flatMap((rows) =>
              counts(MAX_COLS).map((cols) => {
                const size = { rows, cols };
                const inPointedRange = rows <= pointed.rows && cols <= pointed.cols;
                return (
                  <button
                    key={`${rows}x${cols}`}
                    className={inPointedRange ? 'table-picker-cell pointed' : 'table-picker-cell'}
                    data-rows={rows}
                    data-cols={cols}
                    title={sizeLabel(size)}
                    aria-label={`${sizeLabel(size)}の表を挿入`}
                    onPointerEnter={() => setPointed(size)}
                    onFocus={() => setPointed(size)}
                    onClick={() => insert(size)}
                  />
                );
              }),
            )}
          </div>
          <div className="table-picker-size">{sizeLabel(pointed)}</div>
        </div>
      )}
    </span>
  );
}
