import { edit, getPluginState, isBusy, setNotes, setPluginState, updateElement, type Deck, type Model } from '../../plugin-api';
import {
  EVERY_OCCURRENCE,
  occurrencesInHtml,
  occurrencesInText,
  replacedInHtml,
  replacedInText,
  type OffsetInText,
  type TextNodeIndex,
} from './text';

export type SearchMsg =
  | { type: 'search/NextRequested'; query: string }
  | { type: 'search/Replaced'; query: string; replacement: string }
  | { type: 'search/AllReplaced'; query: string; replacement: string };

const PLUGIN_NAME = 'search';

export type ElementIdOrNullForNotes = string | null;
const IN_NOTES: ElementIdOrNullForNotes = null;
const NOTES_HAVE_ONE_TEXT_NODE: TextNodeIndex = 0;

export interface MatchAt {
  slideId: string;
  part: ElementIdOrNullForNotes;
  node: TextNodeIndex;
  offset: OffsetInText;
}

type OrderInDeck = [slide: number, part: number, node: TextNodeIndex, offset: OffsetInText];

interface Match extends MatchAt {
  order: OrderInDeck;
}

export type OneBasedPosition = number;

export interface SearchStatus {
  total: number;
  position: OneBasedPosition | null;
  replaced: number | null;
}

interface SearchState {
  query: string;
  at: MatchAt | null;
  replacedAll: { count: number; deck: Deck } | null;
}

function allMatches(deck: Deck, query: string): Match[] {
  if (query === '') return [];
  return deck.slides.flatMap((slide, s) => {
    const inElements = slide.elements.flatMap((el, p) =>
      occurrencesInHtml(el.tag, el.html, query).map(({ node, offset }): Match => ({
        slideId: slide.id,
        part: el.id,
        node,
        offset,
        order: [s, p, node, offset],
      })),
    );
    const notesComeAfterEveryElement = slide.elements.length;
    const inNotes = occurrencesInText(slide.notes, query).map(
      (offset): Match => ({
        slideId: slide.id,
        part: IN_NOTES,
        node: NOTES_HAVE_ONE_TEXT_NODE,
        offset,
        order: [s, notesComeAfterEveryElement, NOTES_HAVE_ONE_TEXT_NODE, offset],
      }),
    );
    return [...inElements, ...inNotes];
  });
}

function compareOrder(a: OrderInDeck, b: OrderInDeck): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

function orderOf(deck: Deck, at: MatchAt): OrderInDeck | null {
  const s = deck.slides.findIndex((slide) => slide.id === at.slideId);
  if (s < 0) return null;
  const elements = deck.slides[s].elements;
  const p = at.part === IN_NOTES ? elements.length : elements.findIndex((el) => el.id === at.part);
  if (p < 0) return null;
  return [s, p, at.node, at.offset];
}

const sameMatch = (a: MatchAt, b: MatchAt) =>
  a.slideId === b.slideId && a.part === b.part && a.node === b.node && a.offset === b.offset;

function firstFrom(matches: Match[], from: OrderInDeck, includeFrom: boolean): Match | null {
  const after = matches.find((m) => {
    const c = compareOrder(m.order, from);
    return includeFrom ? c >= 0 : c > 0;
  });
  return after ?? matches[0] ?? null;
}

const startOfShownSlide = (model: Model): OrderInDeck => [model.current, 0, 0, 0];

function stateOf(model: Model): SearchState | undefined {
  return getPluginState<SearchState>(model, PLUGIN_NAME);
}

export type PluginStates = Model['plugins'];

function chosenMatchFor(model: Model, query: string): MatchAt | null {
  const state = stateOf(model);
  return state && state.query === query ? state.at : null;
}

function showMatch(model: Model, query: string, match: Match | null): Model {
  const state: SearchState = { query, at: match && toMatchAt(match), replacedAll: null };
  const withState = setPluginState(model, PLUGIN_NAME, state);
  if (!match) return withState;
  return { ...withState, current: match.order[0], selectedId: match.part };
}

function toMatchAt({ slideId, part, node, offset }: Match): MatchAt {
  return { slideId, part, node, offset };
}

function findNext(model: Model, query: string): Model {
  const matches = allMatches(model.deck, query);
  if (matches.length === 0) return model;
  const chosen = chosenMatchFor(model, query);
  const chosenOrder = chosen && orderOf(model.deck, chosen);
  const match = chosenOrder ? firstFrom(matches, chosenOrder, false) : firstFrom(matches, startOfShownSlide(model), true);
  return showMatch(model, query, match);
}

function trimmedLikeOpeningTheFileReadsNotes(notes: string): string {
  return notes.trim();
}

function deckWithOneReplaced(deck: Deck, at: MatchAt, query: string, replacement: string): Deck {
  const slide = deck.slides.find((s) => s.id === at.slideId);
  if (!slide) return deck;
  if (at.part === IN_NOTES) {
    const { text } = replacedInText(slide.notes, query, replacement, at.offset);
    return setNotes(deck, slide.id, trimmedLikeOpeningTheFileReadsNotes(text));
  }
  const el = slide.elements.find((e) => e.id === at.part);
  if (!el) return deck;
  const { html } = replacedInHtml(el.tag, el.html, query, replacement, { node: at.node, offset: at.offset });
  return updateElement(deck, slide.id, el.id, { html });
}

function replaceChosen(model: Model, query: string, replacement: string): Model {
  const matches = allMatches(model.deck, query);
  const chosen = chosenMatchFor(model, query);
  const current = chosen && matches.find((m) => sameMatch(m, chosen));
  if (!current) return findNext(model, query);
  const { order } = current;
  const deck = deckWithOneReplaced(model.deck, current, query, replacement);
  const replaced = edit(model, deck);
  const rightAfterReplacement: OrderInDeck = [order[0], order[1], order[2], order[3] + replacement.length];
  const nextMatch = firstFrom(allMatches(deck, query), rightAfterReplacement, true);
  if (nextMatch) return showMatch(replaced, query, nextMatch);
  return setPluginState(replaced, PLUGIN_NAME, { query, at: null, replacedAll: null } satisfies SearchState);
}

function deckWithEveryReplaced(deck: Deck, query: string, replacement: string): { deck: Deck; count: number } {
  let count = 0;
  let next = deck;
  for (const slide of deck.slides) {
    for (const el of slide.elements) {
      const replaced = replacedInHtml(el.tag, el.html, query, replacement, EVERY_OCCURRENCE);
      if (replaced.count === 0) continue;
      count += replaced.count;
      next = updateElement(next, slide.id, el.id, { html: replaced.html });
    }
    const notes = replacedInText(slide.notes, query, replacement, EVERY_OCCURRENCE);
    if (notes.count === 0) continue;
    count += notes.count;
    next = setNotes(next, slide.id, trimmedLikeOpeningTheFileReadsNotes(notes.text));
  }
  return { deck: next, count };
}

function replaceAll(model: Model, query: string, replacement: string): Model {
  const { deck, count } = deckWithEveryReplaced(model.deck, query, replacement);
  if (count === 0) return model;
  const replaced = edit(model, deck);
  const state: SearchState = { query, at: null, replacedAll: { count, deck: replaced.deck } };
  return setPluginState(replaced, PLUGIN_NAME, state);
}

function isSearchText(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function isReplacementText(value: unknown): value is string {
  return typeof value === 'string';
}

export function updateSearch(model: Model, msg: SearchMsg): Model {
  if (isBusy(model) || !isSearchText(msg.query)) return model;
  switch (msg.type) {
    case 'search/NextRequested':
      return findNext(model, msg.query);
    case 'search/Replaced':
      if (!isReplacementText(msg.replacement)) return model;
      return replaceChosen(model, msg.query, msg.replacement);
    case 'search/AllReplaced':
      if (!isReplacementText(msg.replacement)) return model;
      return replaceAll(model, msg.query, msg.replacement);
    default:
      return model;
  }
}

export function searchStatus(model: Model, query: string): SearchStatus {
  return searchStatusOf(model.deck, model.plugins, query);
}

export function searchStatusOf(deck: Deck, plugins: PluginStates, query: string): SearchStatus {
  const matches = allMatches(deck, query);
  const state = plugins[PLUGIN_NAME] as SearchState | undefined;
  const sameQuery = state !== undefined && state.query === query;
  const replaced = sameQuery && state.replacedAll && state.replacedAll.deck === deck ? state.replacedAll.count : null;
  const chosen = sameQuery ? state.at : null;
  const index = chosen ? matches.findIndex((m) => sameMatch(m, chosen)) : -1;
  return { total: matches.length, position: index >= 0 ? index + 1 : null, replaced };
}
