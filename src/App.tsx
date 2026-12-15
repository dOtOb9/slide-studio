import { useModel } from './app/store';
import { NotesPane } from './components/NotesPane';
import { Stage } from './components/Stage';
import { ThumbnailList } from './components/ThumbnailList';
import { Toolbar } from './components/Toolbar';
import { useKeyboard } from './hooks/useKeyboard';
import { useUnsavedGuard } from './hooks/useUnsavedGuard';

export default function App() {
  useKeyboard();
  useUnsavedGuard();
  const quittingToInstallUpdate = useModel((m) => m.appUpdate.phase === 'installing');
  return (
    <div className="app" inert={quittingToInstallUpdate}>
      <Toolbar />
      <ThumbnailList />
      <div className="main-column">
        <Stage />
        <NotesPane />
      </div>
    </div>
  );
}
