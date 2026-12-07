import { listGames } from './api.js';
import { createAutocomplete } from './autocomplete.js';
import { syncSelect } from './select.js';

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

function defaultDirection(field) {
  return field === 'added' || field === 'date' ? 'desc' : 'asc';
}

function oppositeDirection(direction) {
  return direction === 'asc' ? 'desc' : 'asc';
}

function gameRow(game) {
  const item = document.createElement('li');
  const link = document.createElement('a');
  link.className = 'game-row game-link';
  link.href = `#/game/${game.id}`;

  for (const field of ['white', 'black', 'event', 'date', 'result']) {
    const cell = document.createElement('span');
    cell.className = `game-${field}`;
    cell.textContent = game[field];
    link.append(cell);
  }

  item.append(link);
  return item;
}

export function createCatalog(screen, onTotal) {
  const search = screen.querySelector('#search-form');
  const clear = screen.querySelector('#clear-search');
  const activeFilters = screen.querySelector('#active-filters');
  const filterToggle = screen.querySelector('#filter-toggle');
  const filterPanel = screen.querySelector('#search-filters');
  const searchFooter = screen.querySelector('#search-footer');
  const conditions = screen.querySelector('#search-conditions');
  const apply = screen.querySelector('#apply-search');
  const autocompletes = Array.from(search.querySelectorAll('[data-suggestions]'), createAutocomplete);
  const sortField = screen.querySelector('#game-sort');
  const sortDirection = screen.querySelector('#sort-direction');
  const sortColumns = screen.querySelectorAll('[data-sort-field]');
  const searchedTotal = screen.querySelector('#search-total');
  const results = screen.querySelector('#catalog-results');
  const yearError = screen.querySelector('#year-error');
  const yearInputs = [search.elements.yearFrom, search.elements.yearTo];
  const message = screen.querySelector('#catalog-message');
  const games = screen.querySelector('#games');
  const pagination = screen.querySelector('#pagination');
  const previous = screen.querySelector('#previous-page');
  const next = screen.querySelector('#next-page');
  const pageCount = screen.querySelector('#page-count');
  let filters = {};
  let direction = defaultDirection(sortField.value);
  let page = 1;
  let pending;
  let sortTimer;
  let returnTo;
  let expandedConditions = false;
  let totalText = '';

  async function load(targetPage = page, focusResults = false) {
    clearTimeout(sortTimer);
    sortTimer = undefined;
    pending?.abort();
    const request = new AbortController();
    pending = request;
    const filtered = Object.keys(filters).length > 0;
    searchedTotal.textContent = 'Загрузка…';
    results.setAttribute('aria-busy', 'true');
    previous.setAttribute('aria-disabled', 'true');
    next.setAttribute('aria-disabled', 'true');
    message.hidden = true;

    try {
      const field = sortField.value;
      const sort = field === 'added' && direction === 'desc' ? 'added' : `${field}-${direction}`;
      const result = await listGames({ ...filters, sort }, targetPage, 20, request.signal);
      if (request.signal.aborted) return;
      if (!filtered) {
        onTotal(result.total);
      }
      const pages = Math.max(1, Math.ceil(result.total / result.limit));
      if (targetPage > pages) {
        await load(pages, focusResults);
        return;
      }
      page = targetPage;
      if (filtered) {
        searchedTotal.textContent = `Найдено ${result.total.toLocaleString('ru-RU')}`;
      } else if (result.items.length > 0) {
        const first = (page - 1) * result.limit + 1;
        const last = first + result.items.length - 1;
        searchedTotal.textContent = `${first.toLocaleString('ru-RU')}–${last.toLocaleString('ru-RU')} из ${result.total.toLocaleString('ru-RU')}`;
      } else {
        searchedTotal.textContent = '';
      }
      totalText = searchedTotal.textContent;
      games.replaceChildren(...result.items.map(gameRow));
      pagination.hidden = pages === 1;
      previous.disabled = page === 1;
      next.disabled = page === pages;
      pageCount.textContent = `${page} / ${pages}`;
      if (result.total === 0) {
        message.classList.remove('message-error');
        message.textContent = filtered ? 'По этому запросу партий нет.' : 'В базе пока нет партий.';
        message.hidden = false;
      }
      if (returnTo) {
        const { hash, scroll } = returnTo;
        returnTo = undefined;
        games.querySelector(`a[href="${hash}"]`)?.focus({ preventScroll: true });
        window.scrollTo(0, scroll);
      } else if (focusResults) {
        results.focus({ preventScroll: true });
        results.scrollIntoView({ block: 'start' });
      }
    } catch (error) {
      if (!request.signal.aborted) {
        searchedTotal.textContent = totalText;
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Повторить';
        retry.addEventListener('click', () => load(targetPage, focusResults));
        message.classList.add('message-error');
        const text = games.children.length ? `${error.message} Показана предыдущая выдача.` : error.message;
        message.replaceChildren(text, retry);
        message.hidden = false;
      }
    } finally {
      if (pending === request) {
        pending = undefined;
        results.removeAttribute('aria-busy');
        previous.removeAttribute('aria-disabled');
        next.removeAttribute('aria-disabled');
      }
    }
  }

  function showSort() {
    const reverse = oppositeDirection(direction);
    sortDirection.dataset.direction = direction;
    sortDirection.title = `Сортировать ${directionLabels[reverse]}`;
    sortDirection.setAttribute('aria-label', `Порядок ${directionLabels[direction]}. ${sortDirection.title}`);
    for (const column of sortColumns) {
      const field = column.dataset.sortField;
      const active = sortField.value === field;
      const next = active ? reverse : defaultDirection(field);
      const current = active ? `, ${directionLabels[direction]}` : '';
      if (active) {
        column.dataset.direction = direction;
      } else {
        delete column.dataset.direction;
      }
      column.setAttribute('aria-label', `${column.textContent}${current}. Сортировать ${directionLabels[next]}`);
    }
  }

  function changeSort(field, order) {
    sortField.value = field;
    syncSelect(sortField);
    direction = order;
    showSort();
    pending?.abort();
    clearTimeout(sortTimer);
    sortTimer = setTimeout(() => load(1), 120);
  }

  function showFilters() {
    const entries = Object.entries(filters);
    const count = entries.filter(([name]) => name !== 'player').length;
    activeFilters.textContent = count;
    activeFilters.hidden = count === 0;
    filterToggle.setAttribute('aria-expanded', String(!filterPanel.hidden));
    apply.hidden = filterPanel.hidden;
    searchFooter.hidden = filterPanel.hidden && entries.length === 0;
    conditions.classList.toggle('conditions-expanded', expandedConditions);
    const items = entries.map(([name, value]) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      const text = document.createElement('span');
      const label = name === 'result'
        ? Array.from(search.elements.result.options).find((option) => option.value === value).textContent
        : value;
      text.textContent = `${filterLabels[name]}: ${label}`;
      const cross = document.createElement('span');
      cross.textContent = '×';
      cross.setAttribute('aria-hidden', 'true');
      button.type = 'button';
      button.dataset.filter = name;
      button.setAttribute('aria-label', `Убрать условие «${text.textContent}»`);
      button.append(text, cross);
      item.append(button);
      return item;
    });
    if (items.length > 1) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      item.className = 'conditions-toggle';
      button.type = 'button';
      button.textContent = expandedConditions ? 'Свернуть' : `Ещё ${items.length - 1}`;
      button.setAttribute('aria-expanded', String(expandedConditions));
      item.append(button);
      items.push(item);
    }
    conditions.replaceChildren(...items);
  }

  function searchFromStart() {
    autocompletes.forEach((close) => close());
    showFilters();
    load(1);
  }

  function showYearError(input = null, text = '') {
    yearError.textContent = text;
    yearError.hidden = !input;
    for (const year of yearInputs) {
      if (year === input) {
        year.setAttribute('aria-invalid', 'true');
        year.setAttribute('aria-describedby', yearError.id);
      } else {
        year.removeAttribute('aria-invalid');
        year.removeAttribute('aria-describedby');
      }
    }
  }

  function applyFilters() {
    autocompletes.forEach((close) => close());
    const values = Object.fromEntries([...new FormData(search)].flatMap(([name, value]) => {
      const trimmed = value.trim();
      return trimmed ? [[name, trimmed]] : [];
    }));
    const invalid = yearInputs.find(({ name }) => values[name] && (!/^[0-9]{1,4}$/.test(values[name]) || Number(values[name]) < 1));
    const reversed = Number(values.yearFrom) > Number(values.yearTo);
    const problem = invalid ?? (reversed ? yearInputs[1] : null);
    if (problem) {
      filterPanel.hidden = false;
      showFilters();
      showYearError(problem, invalid ? 'Укажите год от 1 до 9999.' : 'Конечный год должен быть не меньше начального.');
      problem.focus();
      return;
    }
    showYearError();
    if ([...new Set([...Object.keys(filters), ...Object.keys(values)])].every((name) => values[name] === filters[name])) return;
    filters = values;
    expandedConditions = false;
    searchFromStart();
  }

  search.addEventListener('submit', (event) => {
    event.preventDefault();
    applyFilters();
  });
  filterToggle.addEventListener('click', () => {
    autocompletes.forEach((close) => close());
    filterPanel.hidden = !filterPanel.hidden;
    showFilters();
  });
  conditions.addEventListener('click', (event) => {
    if (event.target.closest('.conditions-toggle button')) {
      expandedConditions = !expandedConditions;
      showFilters();
      conditions.querySelector('.conditions-toggle button')?.focus();
      return;
    }
    const button = event.target.closest('[data-filter]');
    if (button) {
      const name = button.dataset.filter;
      const input = search.elements.namedItem(name);
      const position = Object.keys(filters).indexOf(name);
      if (input.value.trim() === filters[name]) {
        input.value = '';
        if (input instanceof HTMLSelectElement) syncSelect(input);
      }
      delete filters[name];
      searchFromStart();
      const visible = Array.from(conditions.querySelectorAll('button')).filter((item) => item.getClientRects().length);
      (visible[Math.min(position, visible.length - 1)] ?? filterToggle).focus();
    }
  });
  for (const year of yearInputs) year.addEventListener('input', () => showYearError());
  clear.addEventListener('click', () => {
    search.reset();
    syncSelect(search.elements.result);
    showYearError();
    const changed = Object.keys(filters).length > 0;
    filters = {};
    expandedConditions = false;
    search.elements.player.focus();
    if (changed || page !== 1 || pending) searchFromStart();
    else autocompletes.forEach((close) => close());
  });
  sortField.addEventListener('change', () => changeSort(sortField.value, defaultDirection(sortField.value)));
  sortDirection.addEventListener('click', () => changeSort(sortField.value, oppositeDirection(direction)));
  for (const column of sortColumns) {
    column.addEventListener('click', () => {
      const field = column.dataset.sortField;
      changeSort(field, field === sortField.value ? oppositeDirection(direction) : defaultDirection(field));
    });
  }
  previous.addEventListener('click', () => {
    if (!pending && sortTimer === undefined) load(page - 1, true);
  });
  next.addEventListener('click', () => {
    if (!pending && sortTimer === undefined) load(page + 1, true);
  });

  showSort();
  return {
    load,
    remember(link) {
      if (games.contains(link)) returnTo = { hash: link.hash, scroll: window.scrollY };
    },
    close() {
      clearTimeout(sortTimer);
      sortTimer = undefined;
      pending?.abort();
      autocompletes.forEach((close) => close());
    },
    isFiltered: () => Object.keys(filters).length > 0,
  };
}
