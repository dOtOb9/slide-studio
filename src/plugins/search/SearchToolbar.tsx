import { ArrowDown, Replace, ReplaceAll, Search, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { IconButton } from '../../plugin-api/IconButton';
import type { PluginViewProps } from '../../plugin-api/react';
import { LABELS, statusText, TEXT_INPUT_TYPE_THAT_TURNS_APP_SHORTCUTS_OFF, TITLES } from './panel';
import { searchStatusOf, type SearchMsg } from './update';
import './style.css';

function keepEscapeThatClosedThePanelFromDeselecting(e: KeyboardEvent) {
  e.stopPropagation();
}

export function SearchToolbar({ model, dispatch }: PluginViewProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const toggleRef = useRef<HTMLButtonElement>(null);
  const queryRef = useRef<HTMLInputElement>(null);
  const { deck, plugins } = model;
  const status = useMemo(() => (open ? searchStatusOf(deck, plugins, query) : null), [open, deck, plugins, query]);
  const nothingToSearch = query === '';
  const send = (msg: SearchMsg) => dispatch(msg);
  const findNext = () => send({ type: 'search/NextRequested', query });
  const replaceOne = () => send({ type: 'search/Replaced', query, replacement });
  const replaceAll = () => send({ type: 'search/AllReplaced', query, replacement });

  useEffect(() => {
    if (open) queryRef.current?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    toggleRef.current?.focus();
  };

  const onPanelKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    keepEscapeThatClosedThePanelFromDeselecting(e);
    close();
  };

  const onEnter = (action: () => void) => (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || nothingToSearch) return;
    e.preventDefault();
    action();
  };

  const iconButton = (label: string, title: string, Icon: LucideIcon, onClick: () => void) => (
    <IconButton label={label} title={title} disabled={nothingToSearch} onClick={onClick}>
      <Icon />
    </IconButton>
  );

  return (
    <span className="search">
      <IconButton ref={toggleRef} label={LABELS.toggle} title={TITLES.toggle} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Search />
      </IconButton>
      {open && (
        <div className="search-panel" role="search" onKeyDown={onPanelKeyDown}>
          <div className="search-row">
            <input
              ref={queryRef}
              className="search-input"
              type={TEXT_INPUT_TYPE_THAT_TURNS_APP_SHORTCUTS_OFF}
              placeholder={LABELS.query}
              aria-label={LABELS.query}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onEnter(findNext)}
            />
            {iconButton(LABELS.next, TITLES.next, ArrowDown, findNext)}
            <span className="search-status" role="status">
              {status && statusText(query, status)}
            </span>
          </div>
          <div className="search-row">
            <input
              className="search-input"
              type={TEXT_INPUT_TYPE_THAT_TURNS_APP_SHORTCUTS_OFF}
              placeholder={LABELS.replacement}
              aria-label={LABELS.replacement}
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
              onKeyDown={onEnter(replaceOne)}
            />
            {iconButton(LABELS.replace, TITLES.replace, Replace, replaceOne)}
            {iconButton(LABELS.replaceAll, TITLES.replaceAll, ReplaceAll, replaceAll)}
          </div>
        </div>
      )}
    </span>
  );
}
