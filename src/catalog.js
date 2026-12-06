import { listGames } from './api.js';

const directionLabels = { asc: 'по возрастанию', desc: 'по убыванию' };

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
  const sortField = screen.querySelector('#game-sort');
  const sortDirection = screen.querySelector('#sort-direction');
  const sortColumns = screen.querySelectorAll('[data-sort-field]');
  const searchedTotal = screen.querySelector('#search-total');
  const message = screen.querySelector('#catalog-message');
  const games = screen.querySelector('#games');
  const pagination = screen.querySelector('#pagination');
  const previous = screen.querySelector('#previous-page');
  const next = screen.querySelector('#next-page');
  const pageCount = screen.querySelector('#page-count');
  let filters = {};
  let direction = defaultDirection(sortField.value);
  let page = 1;
  let revision = 0;

  async function load() {
    const current = ++revision;
    const filtered = Object.keys(filters).length > 0;
    pagination.hidden = true;
    games.replaceChildren();
    message.hidden = false;
    message.classList.remove('message-error');
    message.textContent = 'Загрузка партий…';

    try {
      const field = sortField.value;
      const sort = field === 'added' && direction === 'desc' ? 'added' : `${field}-${direction}`;
      const result = await listGames({ ...filters, sort }, page);
      if (current !== revision) {
        return;
      }
      if (!filtered) {
        onTotal(result.total);
      }
      const pages = Math.max(1, Math.ceil(result.total / result.limit));
      if (page > pages) {
        page = pages;
        await load();
        return;
      }
      if (filtered) {
        searchedTotal.textContent = `Найдено: ${result.total.toLocaleString('ru-RU')}`;
      }
      if (result.total === 0) {
        message.textContent = filtered ? 'По этому запросу партий нет.' : 'В базе пока нет партий.';
        return;
      }
      games.replaceChildren(...result.items.map(gameRow));
      message.hidden = true;
      pagination.hidden = pages === 1;
      previous.disabled = page === 1;
      next.disabled = page === pages;
      pageCount.textContent = `${page} / ${pages}`;
    } catch (error) {
      if (current === revision) {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Повторить';
        retry.addEventListener('click', load);
        message.classList.add('message-error');
        message.replaceChildren(error.message, retry);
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
    direction = order;
    showSort();
    page = 1;
    load();
  }

  function applyFilters() {
    filters = Object.fromEntries([...new FormData(search)].flatMap(([name, value]) => {
      const trimmed = value.trim();
      return trimmed ? [[name, trimmed]] : [];
    }));
    const count = Object.keys(filters).filter((name) => name !== 'player').length;
    activeFilters.textContent = `Фильтров: ${count}`;
    activeFilters.hidden = count === 0;
    searchedTotal.textContent = '';
    page = 1;
    load();
  }

  search.addEventListener('submit', (event) => {
    event.preventDefault();
    applyFilters();
  });
  clear.addEventListener('click', () => {
    search.reset();
    applyFilters();
    search.elements.player.focus();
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
    page -= 1;
    load();
  });
  next.addEventListener('click', () => {
    page += 1;
    load();
  });

  showSort();
  return {
    load,
    close() {
      revision += 1;
    },
    isFiltered: () => Object.keys(filters).length > 0,
  };
}
