import { Download, RefreshCw } from 'lucide-react';
import type { AppUpdate } from '../app/model';
import { useModel } from '../app/store';
import { updateApp } from '../io/appUpdate';
import { IconButton } from '../plugin-api/IconButton';

type ShownUpdate = Exclude<AppUpdate, { phase: 'none' }>;

function tooltipOf(update: ShownUpdate): string {
  switch (update.phase) {
    case 'available':
    case 'asking':
      return `新しい版 ${update.version} に更新`;
    case 'downloading':
      return `新しい版 ${update.version} をダウンロードしています`;
    case 'ready':
      return `新しい版 ${update.version} の準備ができました（保存してから押すと、更新して開き直す）`;
    case 'installing':
      return `新しい版 ${update.version} に更新しています`;
  }
}

function progressOf(update: ShownUpdate): string | null {
  if (update.phase === 'installing') return '更新中';
  if (update.phase !== 'downloading') return null;
  return update.percent === null ? '…' : `${update.percent}%`;
}

export function AppUpdateButton() {
  const update = useModel((m) => m.appUpdate);
  if (update.phase === 'none') return null;
  const progress = progressOf(update);
  const canPress = update.phase === 'available' || update.phase === 'ready';

  return (
    <div className="app-update">
      <IconButton label="アプリ更新" title={tooltipOf(update)} disabled={!canPress} onClick={() => void updateApp()}>
        {update.phase === 'ready' || update.phase === 'installing' ? <RefreshCw /> : <Download />}
      </IconButton>
      {progress && (
        <span className="app-update-progress" role="status">
          {progress}
        </span>
      )}
    </div>
  );
}
