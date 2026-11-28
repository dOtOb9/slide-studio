import type { Plugin } from '../../plugin-api';
import { updateTable, type TableMsg } from './update';

export type { TableMsg };

export const table: Plugin<TableMsg> = {
  name: 'table',
  apiVersion: '1.0',
  title: '表',
  description: '行と列の数を選んで表を挿入する',
  update: updateTable,
};
