import type { Plugin } from '../plugin-api';
import { registerPlugin } from './host';

import { images } from './images/plugin';
import { shapes } from './shapes/plugin';
import { slideshow } from './slideshow/plugin';
import { arrange } from './arrange/plugin';
import { table } from './table/plugin';
import { format } from './format/plugin';
import { search } from './search/plugin';
import { clipboard } from './clipboard/plugin';

export const builtinPlugins: Plugin[] = [
  shapes,
  images,
  slideshow,
  arrange,
  table,
  format,
  search,
  clipboard,
];

export function registerBuiltinPlugins() {
  for (const plugin of builtinPlugins) registerPlugin(plugin, 'builtin');
}
