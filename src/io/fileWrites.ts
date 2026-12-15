import { getModel } from '../app/store';

let writesInProgress = 0;

export const fileIsBeingWritten = () => writesInProgress > 0;

export async function writeFileUnlessAppIsQuitting(write: () => Promise<void>): Promise<void> {
  if (getModel().appUpdate.phase === 'installing') return;
  writesInProgress++;
  try {
    await write();
  } finally {
    writesInProgress--;
  }
}
