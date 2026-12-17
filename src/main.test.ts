import { act } from 'react';
import { expect, it, vi } from 'vitest';

const checkForAppUpdate = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('./io/appUpdate', () => ({ checkForAppUpdate }));
vi.mock('./App.tsx', () => ({ default: () => null }));

it('起動すると、新しい版があるかを1回だけ確かめる（StrictMode で部品が2回動いても）', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => {
    await import('./main');
  });
  expect(checkForAppUpdate).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});
