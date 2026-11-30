const separatorOf = (path: string) => (path.includes('\\') ? '\\' : '/');

const lastSeparatorIndex = (path: string) => Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));

export function fileNameOf(path: string): string {
  return path.slice(lastSeparatorIndex(path) + 1);
}

export function folderOf(path: string): string {
  const index = lastSeparatorIndex(path);
  const folder = path.slice(0, index);
  const fileIsDirectlyUnderDriveOrRoot = folder === '' || folder.endsWith(':');
  return fileIsDirectlyUnderDriveOrRoot ? path.slice(0, index + 1) : folder;
}

export function childPath(folder: string, name: string): string {
  const separator = separatorOf(folder);
  return folder.endsWith(separator) ? `${folder}${name}` : `${folder}${separator}${name}`;
}
