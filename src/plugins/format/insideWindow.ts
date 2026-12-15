import { useLayoutEffect, useState, type RefObject } from 'react';

export const WINDOW_EDGE_GAP_PX = 12;

type PlacedFromButton = { left: number; width: number };

export function leftShiftToStayInsideWindow({ left, width }: PlacedFromButton, windowWidth: number): number {
  const overflowOnRight = left + width - (windowWidth - WINDOW_EDGE_GAP_PX);
  const roomOnLeft = left - WINDOW_EDGE_GAP_PX;
  return Math.max(0, Math.min(overflowOnRight, roomOnLeft));
}

export function useLeftShiftToStayInsideWindow(panelRef: RefObject<HTMLElement | null>, shown: boolean): number {
  const [shift, setShift] = useState(0);

  useLayoutEffect(() => {
    if (!shown) return;
    const place = () => {
      const panel = panelRef.current;
      const button = panel?.parentElement;
      if (!panel || !button) return;
      const placedFromButton = { left: button.getBoundingClientRect().left, width: panel.offsetWidth };
      setShift(leftShiftToStayInsideWindow(placedFromButton, window.innerWidth));
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [panelRef, shown]);

  return shown ? shift : 0;
}
