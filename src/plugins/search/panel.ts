import type { SearchStatus } from './update';

export const TEXT_INPUT_TYPE_THAT_TURNS_APP_SHORTCUTS_OFF = 'text';

export const LABELS = {
  toggle: '検索',
  query: '検索する文字',
  replacement: '置き換える文字',
  next: '次へ',
  replace: '置換',
  replaceAll: 'すべて置換',
} as const;

export const TITLES = {
  toggle: '検索と置換',
  next: '次を探す',
  replace: '置換',
  replaceAll: 'すべて置換',
} as const;

export function statusText(query: string, { total, position, replaced }: SearchStatus): string {
  if (query === '') return '';
  if (replaced !== null) return `${replaced} 件を置き換えました`;
  if (total === 0) return '見つかりません';
  if (position !== null) return `${position} / ${total}`;
  return `${total} 件`;
}
