import type { Plugin } from '../../plugin-api';
import { reactView } from '../../plugin-api/react';
import { SearchToolbar } from './SearchToolbar';
import { updateSearch, type SearchMsg } from './update';

export type { SearchMsg };

export const search: Plugin<SearchMsg> = {
  name: 'search',
  apiVersion: '1.6',
  title: '検索と置換',
  description: 'すべてのスライドの要素の文字と発表者ノートから探し、置き換える（大文字と小文字は区別する）',
  update: updateSearch,
  toolbar: reactView(SearchToolbar),
};
