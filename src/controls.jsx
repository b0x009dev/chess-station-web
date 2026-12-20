import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { listSuggestions } from './api.js';
import { placePopup, revealOption } from './popup.js';

const isEnhanced = typeof HTMLElement !== 'undefined' && Boolean(HTMLElement.prototype.showPopover);

export function selectLabelFor(id) {
  return isEnhanced ? id + '-trigger' : id;
}

function positionPopup(element, anchor, maxWidth, minWidth, compactAnchor) {
  const target = compactAnchor?.current && element.ownerDocument.defaultView.matchMedia('(max-width: 40rem)').matches
    ? compactAnchor.current : anchor.current;
  if (target) placePopup(element, target, maxWidth, minWidth);
}

function usePopup(open, popup, anchor, maxWidth, minWidth, compactAnchor) {
  useLayoutEffect(() => {
    if (!open) return;
    const element = popup.current;
    const view = element.ownerDocument.defaultView;
    const viewport = view.visualViewport;
    const controller = new view.AbortController();
    const { signal } = controller;
    const place = (event) => {
      if (event?.type === 'scroll' && event.target instanceof view.Node && element.contains(event.target)) return;
      positionPopup(element, anchor, maxWidth, minWidth, compactAnchor);
    };

    if (isEnhanced) element.showPopover();
    place();
    view.addEventListener('scroll', place, { capture: true, signal });
    view.addEventListener('resize', place, { signal });
    viewport?.addEventListener('resize', place, { signal });
    viewport?.addEventListener('scroll', place, { signal });
    return () => {
      controller.abort();
      if (isEnhanced && element.matches(':popover-open')) element.hidePopover();
    };
  }, [open, popup, anchor, maxWidth, minWidth, compactAnchor]);

  useLayoutEffect(() => {
    if (open) positionPopup(popup.current, anchor, maxWidth, minWidth, compactAnchor);
  });
}

function useActiveOption(list, active) {
  useLayoutEffect(() => {
    const option = list.current?.children[active];
    if (option) revealOption(list.current, option);
  }, [list, active]);
}

export function Select({ id, name, label, options, value, onChange, disabled, invalid, triggerRef, icon }) {
  const button = useRef(null);
  const list = useRef(null);
  const [active, setActive] = useState(null);
  const selected = options.findIndex(([key]) => key === value);
  const text = options[selected]?.[1] ?? '';
  const opened = active !== null && !disabled;
  const listId = id + '-options';
  usePopup(opened, list, button, undefined, icon ? 160 : undefined);
  useActiveOption(list, opened ? active : null);

  useEffect(() => {
    if (!opened) return;
    const doc = button.current.ownerDocument;
    function outside(event) {
      if (!button.current?.contains(event.target) && !list.current?.contains(event.target)) setActive(null);
    }
    doc.addEventListener('pointerdown', outside);
    return () => doc.removeEventListener('pointerdown', outside);
  }, [opened]);

  function choose(index) {
    setActive(null);
    if (index !== selected) onChange(options[index][0]);
  }

  function onKeyDown(event) {
    const { key } = event;
    if (key === 'Escape' && opened) {
      event.preventDefault();
      event.stopPropagation();
      setActive(null);
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      event.preventDefault();
      event.stopPropagation();
      if (!opened) setActive(Math.max(0, selected));
      else if (key === 'Home') setActive(0);
      else if (key === 'End') setActive(options.length - 1);
      else setActive(Math.max(0, Math.min(options.length - 1, active + (key === 'ArrowDown' ? 1 : -1))));
    } else if (opened && (key === 'Enter' || key === ' ')) {
      event.preventDefault();
      choose(active);
    }
  }

  return (
    <>
      <select id={id} name={name} hidden={isEnhanced} value={value} onChange={(event) => onChange(event.target.value)}
        aria-label={icon ? label : undefined}
        disabled={disabled} aria-invalid={invalid || undefined} ref={isEnhanced ? undefined : triggerRef}>
        {options.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
      </select>
      {icon && !isEnhanced && <span className="select-icon-fallback" aria-hidden="true">{icon}</span>}
      {isEnhanced && (
        <>
          <button type="button" className={icon ? 'select-trigger select-trigger-icon' : 'select-trigger'} id={selectLabelFor(id)} role="combobox"
            title={icon ? label + ': ' + text : undefined}
            aria-label={label + ', ' + text} aria-invalid={Boolean(invalid)} disabled={disabled}
            aria-expanded={opened} aria-controls={listId} aria-activedescendant={opened ? listId + '-' + active : undefined}
            ref={(element) => { button.current = element; if (triggerRef) triggerRef.current = element; }}
            onClick={() => setActive(opened ? null : Math.max(0, selected))} onBlur={() => setActive(null)} onKeyDown={onKeyDown}>
            {icon ?? <span>{text}</span>}
          </button>
          <ul id={listId} ref={list} className="suggestion-list select-options floating-popup" popover="manual"
            role="listbox" aria-label={label} onMouseDown={(event) => event.preventDefault()}>
            {options.map(([key, title], index) => (
              <li key={key} id={listId + '-' + index} role="option" aria-selected={index === selected}
                data-active={opened && index === active ? '' : undefined} onClick={() => choose(index)}>{title}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function prefixLength(value, prefix) {
  const length = prefix.toLowerCase().length;
  let end = 0;
  for (const character of value) {
    end += character.length;
    if (value.slice(0, end).toLowerCase().length >= length) break;
  }
  return end;
}

export function SearchField({ id, name, label, value, onChange, reset, quick = false, inputRef, barRef }) {
  const fieldAnchor = useRef(null);
  const popup = useRef(null);
  const list = useRef(null);
  const [search, setSearch] = useState(null);
  const [response, setResponse] = useState(null);
  const [active, setActive] = useState(null);
  const query = search?.reset === reset ? search : null;
  const result = response?.query === query ? response : null;
  const items = result?.items ?? [];
  const open = Boolean(result);
  const listId = id + '-suggestions';

  usePopup(open, popup, fieldAnchor, 576, undefined, quick ? barRef : undefined);
  useActiveOption(list, active);
  useLayoutEffect(() => {
    if (result?.items.length) list.current.scrollTop = 0;
  }, [result]);

  useEffect(() => {
    if (!query) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      setResponse({ query, items: [], message: 'Loading suggestions…' });
      try {
        const items = await listSuggestions(name, query.prefix, request.signal);
        if (!request.signal.aborted) setResponse({ query, items, message: items.length ? `${items.length} ${items.length === 1 ? 'suggestion' : 'suggestions'}` : 'No suggestions' });
      } catch {
        if (!request.signal.aborted) setResponse({ query, items: [], message: 'Suggestions unavailable' });
      }
    }, 250);
    return () => { clearTimeout(timer); request.abort(); };
  }, [name, query]);

  function close() {
    setSearch(null);
    setActive(null);
  }

  function schedule(text) {
    const prefix = text.trim();
    setActive(null);
    setSearch(Array.from(prefix).length >= 2 ? { prefix, reset } : null);
  }

  function choose(text) {
    onChange(text);
    close();
  }

  function onKeyDown(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && query) {
      event.preventDefault();
      close();
    } else if (event.key === 'Enter' && active !== null && items[active] !== undefined) {
      event.preventDefault();
      choose(items[active]);
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key) && items.length) {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      setActive(((active ?? (direction > 0 ? -1 : 0)) + direction + items.length) % items.length);
    } else if (event.key === 'ArrowDown' && !query) {
      schedule(value);
    }
  }

  return (
    <div className={quick ? 'search-field search-quick' : 'search-field'}>
      <label className={quick ? 'search-hidden-label' : undefined} htmlFor={id}>{label}</label>
      <div className="search-input" ref={fieldAnchor}>
        {quick && (
          <svg className="search-symbol" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 4 4" />
          </svg>
        )}
        <input id={id} name={name} placeholder={quick ? label : undefined} autoComplete="off" maxLength="255"
          enterKeyHint={quick ? 'search' : undefined} role="combobox" aria-autocomplete="list" aria-controls={listId}
          aria-expanded={items.length > 0} aria-activedescendant={items[active] === undefined ? undefined : listId + '-' + active}
          value={value} ref={inputRef} onFocus={() => schedule(value)} onBlur={close} onKeyDown={onKeyDown}
          onCompositionEnd={(event) => schedule(event.currentTarget.value)}
          onChange={(event) => {
            onChange(event.target.value);
            if (event.nativeEvent.isComposing) close();
            else schedule(event.target.value);
          }} />
        <button type="button" className="search-clear" aria-label={`Clear ${label.toLowerCase()}`} hidden={!value}
          onClick={(event) => { event.currentTarget.previousElementSibling.focus(); choose(''); }}>×</button>
      </div>
      <div ref={popup} className="suggestion-popup floating-popup" popover={isEnhanced ? 'manual' : undefined} hidden={!isEnhanced && !open}>
        <ul ref={list} id={listId} className="suggestion-list" role="listbox" aria-label={`Suggestions for ${label.toLowerCase()}`}
          hidden={open && items.length === 0} onMouseDown={(event) => event.preventDefault()}>
          {items.map((item, index) => {
            const length = prefixLength(item, query.prefix);
            return (
              <li key={item} id={listId + '-' + index} role="option" aria-selected={index === active} onClick={() => choose(item)}>
                <mark>{item.slice(0, length)}</mark>{item.slice(length)}
              </li>
            );
          })}
        </ul>
        <p role="status" className={open ? items.length ? 'search-hidden-label' : 'suggestion-status' : undefined}>{result?.message}</p>
      </div>
    </div>
  );
}

export const results = [
  ['*', 'No result'],
  ['1-0', '1–0 · White wins'],
  ['0-1', '0–1 · Black wins'],
  ['1/2-1/2', '½–½ · Draw'],
];
