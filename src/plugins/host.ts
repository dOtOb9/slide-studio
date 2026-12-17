import type { Model } from '../app/model';
import type { KeyInput, Msg, PluginMsg } from '../app/msg';
import { API_VERSION, isCompatible, type Exporter, type ExportInput, type Plugin, type PluginApi } from '../plugin-api';

export type PluginSource = 'builtin' | 'external';

type ReturnsUnknown<T> = {
  [K in keyof T]: T[K] extends ((...args: infer A) => unknown) | undefined
    ? ((...args: A) => unknown) | undefined
    : T[K];
};

export type ReceivedExporter = Omit<Exporter, 'export'> & { export(input: ExportInput): unknown };

export type ReceivedPlugin = Omit<ReturnsUnknown<Plugin>, 'exporters'> & { exporters?: readonly ReceivedExporter[] };

export interface PluginEntry {
  plugin: ReceivedPlugin;
  source: PluginSource;
  enabled: boolean;
}

let entries: readonly PluginEntry[] = [];
const listeners = new Set<() => void>();

function replaceEntriesWithNewArraySoScreenSeesChange(next: readonly PluginEntry[]) {
  entries = next;
  listeners.forEach((listener) => listener());
}

export function registerPlugin(value: unknown, source: PluginSource): ReceivedPlugin {
  const plugin = validatePlugin(value);
  if (entries.some((e) => e.plugin.name === plugin.name)) {
    throw new Error(`同じ名前のプラグインが既にあります: ${plugin.name}`);
  }
  replaceEntriesWithNewArraySoScreenSeesChange([...entries, { plugin, source, enabled: true }]);
  return plugin;
}

export function unregisterPlugin(name: string) {
  replaceEntriesWithNewArraySoScreenSeesChange(entries.filter((e) => e.plugin.name !== name));
}

export function setPluginEnabled(name: string, enabled: boolean) {
  replaceEntriesWithNewArraySoScreenSeesChange(entries.map((e) => (e.plugin.name === name ? { ...e, enabled } : e)));
}

export function listPlugins(): readonly PluginEntry[] {
  return entries;
}

export function subscribePlugins(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function pluginFromModule(mod: unknown, api: PluginApi): unknown {
  const value = (mod as { default?: unknown } | null)?.default;
  if (typeof value === 'function') return value(api);
  if (value) return value;
  throw new Error('プラグインのファイルに export default がありません');
}

const NAME_PATTERN = /^[a-z][a-z0-9-]*$/;

function validatePlugin(value: unknown): ReceivedPlugin {
  if (!value || typeof value !== 'object') throw new Error('プラグインがオブジェクトではありません');
  const p = value as Record<string, unknown>;
  if (typeof p.name !== 'string' || !NAME_PATTERN.test(p.name)) {
    throw new Error(`プラグイン名は英小文字で始まる英小文字・数字・ハイフンにしてください: ${String(p.name)}`);
  }
  if (typeof p.apiVersion !== 'string' || !isCompatible(p.apiVersion)) {
    throw new Error(`プラグイン ${p.name} の apiVersion（${String(p.apiVersion)}）はこのアプリ（${API_VERSION}）で動きません`);
  }
  for (const key of ['title', 'description'] as const) {
    if (p[key] !== undefined && typeof p[key] !== 'string') {
      throw new Error(`プラグイン ${p.name} の ${key} が文字列ではありません`);
    }
  }
  for (const key of ['update', 'onKey'] as const) {
    if (p[key] !== undefined && typeof p[key] !== 'function') {
      throw new Error(`プラグイン ${p.name} の ${key} が関数ではありません`);
    }
  }
  const toolbar = p.toolbar as { mount?: unknown } | undefined;
  if (toolbar !== undefined && typeof toolbar?.mount !== 'function') {
    throw new Error(`プラグイン ${p.name} の toolbar に mount がありません`);
  }
  validateExporters(p.name, p.exporters);
  return value as ReceivedPlugin;
}

const EXTENSION_PATTERN = /^[a-z0-9]{1,10}$/;
const MIME_TYPE_PATTERN = /^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/i;
const SVG_MARKUP_START = /^\s*<svg[\s>]/i;

function validateExporters(pluginName: string, value: unknown) {
  if (value === undefined) return;
  if (!Array.isArray(value)) throw new Error(`プラグイン ${pluginName} の exporters が配列ではありません`);
  const ids = new Set<string>();
  value.forEach((item: unknown, i) => {
    const where = `プラグイン ${pluginName} の exporters[${i}]`;
    if (!item || typeof item !== 'object') throw new Error(`${where} がオブジェクトではありません`);
    const e = item as Record<string, unknown>;
    if (typeof e.id !== 'string' || !NAME_PATTERN.test(e.id)) {
      throw new Error(`${where} の id は英小文字で始まる英小文字・数字・ハイフンにしてください: ${String(e.id)}`);
    }
    if (ids.has(e.id)) throw new Error(`プラグイン ${pluginName} の exporters の id が重なっています: ${e.id}`);
    ids.add(e.id);
    if (typeof e.title !== 'string' || e.title === '') throw new Error(`${where} の title が空でない文字列ではありません`);
    if (typeof e.extension !== 'string' || !EXTENSION_PATTERN.test(e.extension)) {
      throw new Error(`${where} の extension は英小文字・数字（点を付けない）にしてください: ${String(e.extension)}`);
    }
    if (typeof e.mimeType !== 'string' || !MIME_TYPE_PATTERN.test(e.mimeType)) {
      throw new Error(`${where} の mimeType が MIME 型（例: text/html）ではありません: ${String(e.mimeType)}`);
    }
    if (e.icon !== undefined && !(typeof e.icon === 'string' && SVG_MARKUP_START.test(e.icon))) {
      throw new Error(`${where} の icon が SVG の文字列ではありません`);
    }
    if (typeof e.export !== 'function') throw new Error(`${where} の export が関数ではありません`);
  });
}

export interface ExporterEntry {
  pluginName: string;
  exporter: ReceivedExporter;
}

export function exportersOf(list: readonly PluginEntry[]): ExporterEntry[] {
  return list
    .filter((e) => e.enabled)
    .flatMap(({ plugin }) => (plugin.exporters ?? []).map((exporter) => ({ pluginName: plugin.name, exporter })));
}

export async function runExporter({ pluginName, exporter }: ExporterEntry, input: ExportInput): Promise<Blob> {
  const what = `プラグイン ${pluginName} の書き出し（${exporter.title}）`;
  let result: unknown;
  try {
    result = await exporter.export(input);
  } catch (e) {
    console.error(`${what}でエラーが起きました`, e);
    throw new Error(`${what}でエラーが起きました（詳しくはコンソール）`);
  }
  if (!(result instanceof Blob)) {
    console.error(`${what}が Blob を返しませんでした`, result);
    throw new Error(`${what}が Blob を返しませんでした`);
  }
  return result;
}

export function isPluginMsg(msg: Msg): msg is PluginMsg {
  return msg.type.includes('/');
}

export function updatePlugin(model: Model, msg: PluginMsg): Model {
  const name = msg.type.slice(0, msg.type.indexOf('/'));
  const entry = entries.find((e) => e.plugin.name === name);
  const prefixMismatchesPluginNameOrSentAfterUnregister = !entry;
  if (prefixMismatchesPluginNameOrSentAfterUnregister) {
    console.warn(`登録されていないプラグインの Msg: ${msg.type}`);
    return model;
  }
  const { plugin, enabled } = entry;
  if (!enabled || !plugin.update) return model;
  const next = callPlugin(plugin, () => plugin.update!(model, msg));
  if (next === undefined) return model;
  if (!looksLikeModelEnoughForScreenToRead(next, model)) {
    console.error(`プラグイン ${plugin.name} の update が Model を返しませんでした`);
    return model;
  }
  return withAppUpdateThatPluginsCannotChange(next, model);
}

function withAppUpdateThatPluginsCannotChange(next: Model, before: Model): Model {
  return next.appUpdate === before.appUpdate ? next : { ...next, appUpdate: before.appUpdate };
}

export const MODEL_KEYS: Record<keyof Model, true> = {
  deck: true,
  fileName: true,
  savedDeck: true,
  nextId: true,
  current: true,
  selectedId: true,
  editingId: true,
  boxes: true,
  gesture: true,
  history: true,
  plugins: true,
  images: true,
  canReadFolder: true,
  appUpdate: true,
};

function looksLikeModelEnoughForScreenToRead(value: unknown, before: Model): value is Model {
  if (!value || typeof value !== 'object') return false;
  if (!Object.keys(MODEL_KEYS).every((key) => key in value)) return false;
  const m = value as Partial<Model>;
  return (
    typeof m.deck === 'object' &&
    m.deck !== null &&
    typeof m.history === 'object' &&
    m.history !== null &&
    typeof m.images === 'object' &&
    m.images !== null &&
    imagesAreBlobsSoScreenCanMakeUrls(m.images, before.images)
  );
}

function imagesAreBlobsSoScreenCanMakeUrls(images: object, before: Model['images']): boolean {
  const unchangedSoAlreadyChecked = images === before;
  if (unchangedSoAlreadyChecked) return true;
  return Object.values(images).every((value) => value instanceof Blob);
}

export function pluginKey(model: Model, key: KeyInput, update: (model: Model, msg: Msg) => Model): Model | null {
  for (const { plugin, enabled } of entries) {
    if (!enabled || !plugin.onKey) continue;
    const msg = callPlugin(plugin, () => plugin.onKey!(model, key));
    if (msg === null || msg === undefined) continue;
    const coreMsgWouldLoopUpdateAndPluginKeyForever = looksLikeMsg(msg) && !isPluginMsg(msg);
    if (!looksLikeMsg(msg) || coreMsgWouldLoopUpdateAndPluginKeyForever) {
      console.error(`プラグイン ${plugin.name} の onKey がプラグインの Msg ではないものを返しました`, msg);
      continue;
    }
    return update(model, msg);
  }
  return null;
}

const APP_UPDATE_MSG_PREFIX = 'AppUpdate';

export function checkMsgFromPlugin(value: unknown): value is Msg {
  if (looksLikeMsg(value)) {
    if (!value.type.startsWith(APP_UPDATE_MSG_PREFIX)) return true;
    console.error('プラグインの部品からは、アプリの更新の Msg を送れません', value);
    return false;
  }
  console.error('プラグインの部品が Msg ではないものを dispatch しました', value);
  return false;
}

export function listenerFromPlugin(value: unknown): (() => void) | null {
  if (typeof value !== 'function') {
    console.error('プラグインの部品が ctx.subscribe に関数ではないものを渡しました', value);
    return null;
  }
  return () => {
    try {
      value();
    } catch (e) {
      console.error('プラグインの部品（ctx.subscribe に渡した関数）でエラーが起きました', e);
    }
  };
}

function looksLikeMsg(value: unknown): value is Msg {
  return typeof value === 'object' && value !== null && typeof (value as { type?: unknown }).type === 'string';
}

function callPlugin(plugin: ReceivedPlugin, fn: () => unknown): unknown {
  try {
    return fn();
  } catch (e) {
    console.error(`プラグイン ${plugin.name} でエラーが起きました`, e);
    return undefined;
  }
}
