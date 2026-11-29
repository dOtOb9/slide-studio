import type { Plugin } from '../../plugin-api';
import { reactView } from '../../plugin-api/react';
import { FormatToolbar } from './FormatToolbar';
import { updateFormat, type FormatMsg } from './update';

export type { FormatMsg };

export const format: Plugin<FormatMsg> = {
  name: 'format',
  apiVersion: '1.6',
  title: '書式',
  description: '選んだ要素の文字の大きさ・太字・斜体・文字の色・揃え・塗りを変える',
  update: updateFormat,
  toolbar: reactView(FormatToolbar),
};
