import type { Plugin } from '../../plugin-api';
import { reactView } from '../../plugin-api/react';
import { ArrangeToolbar } from './ArrangeToolbar';
import { updateArrange, type ArrangeMsg } from './update';

export type { ArrangeMsg };

export const arrange: Plugin<ArrangeMsg> = {
  name: 'arrange',
  apiVersion: '1.6',
  title: '配置',
  description: '選んだ要素をスライドの端や中央にそろえ、重なり順を変える',
  update: updateArrange,
  toolbar: reactView(ArrangeToolbar),
};
