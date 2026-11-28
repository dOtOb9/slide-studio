import type { Plugin } from '../../plugin-api';
import { updateArrange, type ArrangeMsg } from './update';

export type { ArrangeMsg };

export const arrange: Plugin<ArrangeMsg> = {
  name: 'arrange',
  apiVersion: '1.0',
  title: '配置',
  description: '選んだ要素をスライドの端や中央にそろえる',
  update: updateArrange,
};
