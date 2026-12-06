import { listGames } from './api.js';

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
  const searchedTotal = screen.querySelector('#search-total');
  const message = screen.querySelector('#catalog-message');
  const columns = screen.querySelector('#catalog-columns');
  const games = screen.querySelector('#games');
  const pagination = screen.querySelector('#pagination');
  const previous = screen.querySelector('#previous-page');
  const next = screen.querySelector('#next-page');
  const pageCount = screen.querySelector('#page-count');
  let filters = {};
  let page = 1;
  let revision = 0;

  async function load() {
    const current = ++revision;
    for (const field of search.querySelectorAll('[name]')) {
      field.value = filters[field.name] ?? '';
    }
    const filtered = Object.keys(filters).length > 0;
    clear.hidden = !filtered;
    searchedTotal.hidden = true;
    pagination.hidden = true;
    columns.hidden = true;
    games.replaceChildren();
    message.hidden = false;
    message.classList.remove('message-error');
    message.textContent = 'Загрузка партий…';

    try {
      const result = await listGames(filters, page);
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
      if (result.total === 0) {
        message.textContent = filtered ? 'По этому запросу партий нет.' : 'В базе пока нет партий.';
        return;
      }
      if (filtered) {
        searchedTotal.textContent = `Найдено: ${result.total.toLocaleString('ru-RU')}`;
        searchedTotal.hidden = false;
      }
      games.replaceChildren(...result.items.map(gameRow));
      columns.hidden = false;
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

  function applyFilters() {
    filters = Object.fromEntries([...new FormData(search)].flatMap(([name, value]) => {
      const trimmed = value.trim();
      return trimmed ? [[name, trimmed]] : [];
    }));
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
  previous.addEventListener('click', () => {
    page -= 1;
    load();
  });
  next.addEventListener('click', () => {
    page += 1;
    load();
  });

  return {
    load,
    close() {
      revision += 1;
    },
    isFiltered: () => Object.keys(filters).length > 0,
  };
}
