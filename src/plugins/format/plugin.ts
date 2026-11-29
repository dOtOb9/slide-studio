import type { Plugin } from '../../plugin-api';
import { updateFormat, type FormatMsg } from './update';

export type { FormatMsg };

export const format: Plugin<FormatMsg> = {
  name: 'format',
  apiVersion: '1.6',
  title: '書式',
  update: updateFormat,
};
