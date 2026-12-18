import { useEffect } from 'react';
import { isDirty } from '../app/model';
import { getModel, useModel } from '../app/store';
import { windowTitle } from '../app/windowTitle';
import { platform } from '../platform';

export function useUnsavedGuard() {
  const fileName = useModel((m) => m.fileName);
  const dirty = useModel(isDirty);

  useEffect(() => {
    platform.showWindowTitle(windowTitle(fileName, dirty, platform.appVersionShownInTitle));
  }, [fileName, dirty]);

  useEffect(() => platform.guardCloseWhileUnsaved(() => isDirty(getModel())), []);
}
