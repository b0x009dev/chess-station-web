import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { listGames } from './api.js';
import { results as gameResults, SearchField, Select, selectLabelFor } from './controls.jsx';

const directionLabels = { asc: 'по возрастанию', desc: 'по убыванию' };
const filterLabels = {
  player: 'Игрок',
  white: 'Белые',
  black: 'Чёрные',
  event: 'Событие',
  yearFrom: 'От',
  yearTo: 'До',
  result: 'Результат',
};
const emptyFilters = { player: '', white: '', black: '', event: '', yearFrom: '', yearTo: '', result: '' };
const filtersResults = [['', 'Любой'], ...gameResults.slice(1), gameResults[0]];
const sortOptions = [['added', 'Дата добавления'], ['date', 'Дата партии']];
const fields = ['white', 'black', 'event', 'date', 'result'];
const number = new Intl.NumberFormat('ru-RU');

function totalLabel(data, filtered) {
  if (!data) return '';
  if (filtered) return 'Найдено ' + number.format(data.total);
  if (!data.items.length) return '';
  const first = (data.page - 1) * data.limit + 1;
  return number.format(first) + '–' + number.format(first + data.items.length - 1) + ' из ' + number.format(data.total);
}

function Conditions({ entries, expanded, onRemove, onExpand, listRef }) {
  return (
    <ul id="search-conditions" className={expanded ? 'search-conditions conditions-expanded' : 'search-conditions'}
      aria-label="Применённые условия" ref={listRef}>
      {entries.map(([name, value], index) => {
        const label = name === 'result' ? filtersResults.find(([key]) => key === value)?.[1] : value;
        const text = filterLabels[name] + ': ' + label;
        return (
          <li key={name}>
            <button type="button" data-filter={name} aria-label={'Убрать условие «' + text + '»'} onClick={() => onRemove(name, index)}>
              <span>{text}</span><span aria-hidden="true">×</span>
            </button>
          </li>
        );
      })}
      {entries.length > 1 && (
        <li className="conditions-toggle">
          <button type="button" aria-expanded={expanded} onClick={onExpand}>{expanded ? 'Свернуть' : 'Ещё ' + (entries.length - 1)}</button>
        </li>
      )}
    </ul>
  );
}

export function Catalog({ visit, onTotal, onImport, onFollow }) {
  const [values, setValues] = useState(emptyFilters);
  const [query, setQuery] = useState({ filters: {}, field: 'added', direction: 'desc', page: 1 });
  const [response, setResponse] = useState(null);
  const [listed, setListed] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [yearError, setYearError] = useState(null);
  const [reset, setReset] = useState(0);
  const resultsRef = useRef(null);
  const searchBar = useRef(null);
  const playerInput = useRef(null);
  const yearFrom = useRef(null);
  const yearTo = useRef(null);
  const filterToggle = useRef(null);
  const conditions = useRef(null);
  const conditionFocus = useRef(null);
  const returnTo = useRef(null);
  const { field, direction, filters } = query;
  const entries = Object.entries(filters);
  const count = entries.filter(([name]) => name !== 'player').length;
  const busy = Boolean(visit && (response?.query !== query || response?.visit !== visit));
  const error = !busy ? response?.error : null;
  const data = listed?.data;
  const errorMessage = error && (data?.items.length ? error + ' Показана предыдущая выдача.' : error);
  const page = data?.page ?? 1;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const opposite = direction === 'asc' ? 'desc' : 'asc';
  const sortTitle = 'Сортировать ' + directionLabels[opposite];
  const dateSortTitle = 'Дата' + (field === 'date' ? ', ' + directionLabels[direction] : '') +
    '. Сортировать ' + directionLabels[field === 'date' ? opposite : 'desc'];
  const resetKey = (visit?.key ?? 'hidden') + ':' + reset;

  useEffect(() => {
    if (!visit) return;
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      const sort = field === 'added' && direction === 'desc' ? 'added' : field + '-' + direction;
      try {
        const request = (page) => listGames({ ...filters, sort }, page, 20, signal);
        let data = await request(query.page);
        const pages = Math.max(1, Math.ceil(data.total / data.limit));
        if (query.page > pages && !signal.aborted) data = await request(pages);
        if (signal.aborted) return;
        const filtered = Object.keys(filters).length > 0;
        onTotal(filtered ? undefined : data.total);
        setListed({ data, filtered, query, visit });
        setResponse({ query, visit });
      } catch (error) {
        if (!signal.aborted) {
          onTotal();
          setResponse({ error: error.message, query, visit });
        }
      }
    }

    const timer = query.delay ? setTimeout(load, query.delay) : undefined;
    if (!timer) load();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [visit, query, field, direction, filters, onTotal]);

  useLayoutEffect(() => {
    if (!visit || listed?.visit !== visit) return;
    const saved = returnTo.current;
    if (saved) {
      returnTo.current = null;
      resultsRef.current.querySelector('a[href="' + saved.hash + '"]')?.focus({ preventScroll: true });
      window.scrollTo(0, saved.scroll);
    } else if (listed.query.focus) {
      resultsRef.current.focus({ preventScroll: true });
      resultsRef.current.scrollIntoView({ block: 'start' });
    }
  }, [listed, visit]);

  useLayoutEffect(() => {
    if (yearError) (yearError.field === 'yearFrom' ? yearFrom : yearTo).current.focus();
  }, [yearError]);

  useLayoutEffect(() => {
    const index = conditionFocus.current;
    if (index === null) return;
    conditionFocus.current = null;
    const visible = Array.from(conditions.current.querySelectorAll('button')).filter((item) => item.getClientRects().length);
    (visible[Math.min(index, visible.length - 1)] ?? filterToggle.current).focus();
  }, [filters]);

  function updateField(name, value) {
    setValues((previous) => ({ ...previous, [name]: value }));
    if (name === 'yearFrom' || name === 'yearTo') setYearError(null);
  }

  function searchFromStart(next) {
    setQuery({ ...query, filters: next, page: 1, delay: 0, focus: false });
  }

  function applyFilters(event) {
    event.preventDefault();
    setReset((key) => key + 1);
    const next = Object.fromEntries(Object.entries(values).flatMap(([name, value]) => value.trim() ? [[name, value.trim()]] : []));
    const invalid = ['yearFrom', 'yearTo'].find((name) => next[name] && (!/^[0-9]{1,4}$/.test(next[name]) || Number(next[name]) < 1));
    const reversed = Number(next.yearFrom) > Number(next.yearTo);
    if (invalid || reversed) {
      setFilterOpen(true);
      setYearError({
        field: invalid ?? 'yearTo',
        message: invalid ? 'Укажите год от 1 до 9999.' : 'Конечный год должен быть не меньше начального.',
      });
      return;
    }
    setYearError(null);
    if ([...new Set([...Object.keys(filters), ...Object.keys(next)])].every((key) => next[key] === filters[key])) return;
    setExpanded(false);
    searchFromStart(next);
  }

  function removeFilter(name, index) {
    if (values[name].trim() === filters[name]) updateField(name, '');
    const next = { ...filters };
    delete next[name];
    conditionFocus.current = index;
    setReset((key) => key + 1);
    searchFromStart(next);
  }

  function clearSearch() {
    setValues(emptyFilters);
    setExpanded(false);
    setYearError(null);
    setReset((key) => key + 1);
    playerInput.current.focus();
    if (entries.length || page !== 1 || busy) searchFromStart({});
  }

  function changeSort(field, direction) {
    setQuery({ ...query, field, direction, page: 1, delay: 120, focus: false });
  }

  function turnPage(page) {
    if (!busy) setQuery({ ...query, page, delay: 0, focus: true });
  }

  return (
    <section id="catalog" hidden={!visit}>
      <div className="catalog-heading">
        <h1 className="page-title">Партии</h1>
        <div className="actions">
          <button type="button" onClick={onImport}>Импорт PGN</button>
          <a className="primary-link" href="#/new" onClick={onFollow}>Новая партия</a>
        </div>
      </div>
      <form id="search-form" className="panel search-form" role="search" aria-label="Поиск партий" onSubmit={applyFilters}>
        <div className="search-bar" ref={searchBar}>
          <SearchField id="player" name="player" label="Имя игрока" quick value={values.player} onChange={(value) => updateField('player', value)}
            reset={resetKey} barRef={searchBar} inputRef={playerInput} />
          <button type="submit" className="primary-link search-submit">Найти</button>
          <button type="button" className="filter-toggle" id="filter-toggle" aria-expanded={filterOpen} aria-controls="search-filters"
            ref={filterToggle} onClick={() => { setReset((key) => key + 1); setFilterOpen(!filterOpen); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M6 12h12m-9 6h6" /><path d="M8 3v6m8 0v6m-4 0v6" /></svg>
            <span>Фильтры</span>
            <span id="active-filters" className="active-filters" hidden={!count}>{count}</span>
          </button>
        </div>
        <div id="search-filters" className="search-filters" hidden={!filterOpen}>
          {['white', 'black', 'event'].map((name) => (
            <SearchField key={name} id={'filter-' + name} name={name} label={filterLabels[name]}
              value={values[name]} onChange={(value) => updateField(name, value)} reset={resetKey} />
          ))}
          <fieldset className="search-years">
            <legend>Годы</legend>
            {[['yearFrom', 'year-from', 'С', yearFrom], ['yearTo', 'year-to', 'По', yearTo]].map(([name, id, label, ref]) => (
              <label key={name} htmlFor={id}>{label}{' '}
                <input id={id} name={name} inputMode="numeric" maxLength="4" value={values[name]} ref={ref}
                  aria-invalid={yearError?.field === name ? true : undefined}
                  aria-describedby={yearError?.field === name ? 'year-error' : undefined}
                  onChange={(event) => updateField(name, event.target.value)} />
              </label>
            ))}
          </fieldset>
          <div className="search-field">
            <label htmlFor={selectLabelFor('filter-result')}>Результат</label>
            <Select name="result" id="filter-result" label="Результат" options={filtersResults}
              value={values.result} onChange={(value) => updateField('result', value)} />
          </div>
          <p id="year-error" className="search-error" role="alert" hidden={!yearError}>{yearError?.message}</p>
        </div>
        <div id="search-footer" className="search-footer" hidden={!filterOpen && !entries.length}>
          <Conditions entries={entries} expanded={expanded} onRemove={removeFilter} onExpand={() => setExpanded(!expanded)} listRef={conditions} />
          <div className="search-actions">
            <button type="button" id="clear-search" className="search-reset" onClick={clearSearch}>Сбросить</button>
            <button type="submit" id="apply-search" hidden={!filterOpen}>Применить</button>
          </div>
        </div>
      </form>
      <div ref={resultsRef} id="catalog-results" className="panel catalog-results" role="region" aria-label="Список партий"
        tabIndex="-1" aria-busy={busy || undefined}>
        <div className="catalog-toolbar">
          <p id="search-total" className="search-total" role="status">{busy ? 'Загрузка…' : totalLabel(data, listed?.filtered)}</p>
          <div className="catalog-sort">
            <label htmlFor={selectLabelFor('game-sort')}>Сортировка</label>
            <div className="catalog-sort-controls">
              <Select id="game-sort" label="Сортировка" options={sortOptions} value={field} onChange={(field) => changeSort(field, 'desc')} />
              <button type="button" className="sort-direction" id="sort-direction" title={sortTitle} data-direction={direction}
                aria-label={'Порядок ' + directionLabels[direction] + '. ' + sortTitle} onClick={() => changeSort(field, opposite)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m-5 5 5-5 5 5" /></svg>
              </button>
            </div>
          </div>
        </div>
        <div id="catalog-columns" className="game-row panel-heading" role="group" aria-label="Столбцы каталога">
          <span>Белые</span>
          <span>Чёрные</span>
          <span>Событие</span>
          <button type="button" className="column-sort" id="sort-by-date" aria-label={dateSortTitle}
            data-direction={field === 'date' ? direction : undefined}
            onClick={() => changeSort('date', field === 'date' ? opposite : 'desc')}>Дата</button>
          <span>Результат</span>
        </div>
        <p id="catalog-message" className={error ? 'message message-error' : 'message'} role="status" hidden={busy || (!error && data?.total !== 0)}>
          {error ? <>{errorMessage}<button type="button"
            onClick={() => setQuery({ ...query, delay: 0 })}>Повторить</button></> :
            data?.total === 0 && (listed.filtered ? 'По этому запросу партий нет.' : 'В базе пока нет партий.')}
        </p>
        <ul id="games" className="games">
          {data?.items.map((game) => (
            <li key={game.id}>
              <a className="game-row game-link" href={'#/game/' + game.id} onClick={(event) => {
                const previous = { hash: event.currentTarget.hash, scroll: window.scrollY };
                if (onFollow(event)) returnTo.current = previous;
              }}>
                {fields.map((field) => <span className={'game-' + field} key={field}>{game[field]}</span>)}
              </a>
            </li>
          ))}
        </ul>
      </div>
      <nav id="pagination" className="pagination" aria-label="Страницы списка" hidden={pages === 1}>
        <button type="button" id="previous-page" aria-label="Предыдущая страница" disabled={page === 1}
          aria-disabled={busy || undefined} onClick={() => turnPage(page - 1)}>←</button>
        <span id="page-count">{page} / {pages}</span>
        <button type="button" id="next-page" aria-label="Следующая страница" disabled={page === pages}
          aria-disabled={busy || undefined} onClick={() => turnPage(page + 1)}>→</button>
      </nav>
    </section>
  );
}
