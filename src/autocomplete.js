import { listSuggestions } from './api.js';
import { createPopup, revealOption } from './popup.js';

function prefixLength(value, prefix) {
  const length = prefix.toLowerCase().length;
  let end = 0;
  for (const character of value) {
    end += character.length;
    if (value.slice(0, end).toLowerCase().length >= length) break;
  }
  return end;
}

export function createAutocomplete(field) {
  const input = field.querySelector('input');
  const label = field.querySelector('label');
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'search-clear';
  clear.textContent = '×';
  clear.setAttribute('aria-label', `Очистить поле «${label.textContent}»`);
  const control = field.querySelector('.search-input');
  control.append(clear);

  const popup = document.createElement('div');
  popup.className = 'suggestion-popup';
  const list = document.createElement('ul');
  list.id = `${input.id}-suggestions`;
  list.className = 'suggestion-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', `Подсказки для поля «${label.textContent}»`);
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  popup.append(list, status);
  field.append(popup);
  const bar = field.closest('.search-bar');
  const floating = createPopup(popup, () => bar && matchMedia('(max-width: 40rem)').matches ? bar : control, 576);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);

  let timer;
  let pending;
  let active;

  function close() {
    clearTimeout(timer);
    timer = undefined;
    pending?.abort();
    pending = undefined;
    active = undefined;
    floating.close();
    list.replaceChildren();
    status.textContent = '';
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    clear.hidden = input.value.length === 0;
  }

  function select(option) {
    input.value = option.textContent;
    close();
  }

  function showMessage(message) {
    list.hidden = true;
    status.className = 'suggestion-status';
    status.textContent = message;
    floating.show();
  }

  async function load(prefix) {
    timer = undefined;
    const request = new AbortController();
    pending = request;
    showMessage('Загрузка подсказок…');
    try {
      const values = await listSuggestions(input.name, prefix, request.signal);
      if (request.signal.aborted) {
        return;
      }
      if (values.length === 0) {
        showMessage('Подсказок нет');
        return;
      }
      const options = values.map((value, index) => {
        const option = document.createElement('li');
        const match = document.createElement('mark');
        const length = prefixLength(value, prefix);
        match.textContent = value.slice(0, length);
        option.id = `${list.id}-${index}`;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.append(match, value.slice(length));
        return option;
      });
      list.replaceChildren(...options);
      list.scrollTop = 0;
      list.hidden = false;
      status.className = 'search-hidden-label';
      status.textContent = `Подсказок: ${values.length}`;
      input.setAttribute('aria-expanded', 'true');
      floating.place();
    } catch {
      if (!request.signal.aborted) {
        showMessage('Подсказки недоступны');
      }
    } finally {
      if (pending === request) {
        pending = undefined;
      }
    }
  }

  function schedule() {
    close();
    const prefix = input.value.trim();
    if (Array.from(prefix).length >= 2 && document.activeElement === input) {
      timer = setTimeout(() => load(prefix), 250);
    }
  }

  input.addEventListener('focus', schedule);
  input.addEventListener('blur', close);
  input.addEventListener('input', (event) => {
    if (event.isComposing) {
      close();
    } else {
      schedule();
    }
  });
  input.addEventListener('compositionend', schedule);
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) {
      return;
    }
    if (event.key === 'Escape' && (popup.matches(':popover-open') || timer !== undefined)) {
      event.preventDefault();
      close();
    } else if (event.key === 'Enter' && active) {
      event.preventDefault();
      select(active);
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key) && list.children.length > 0) {
      event.preventDefault();
      const next = event.key === 'ArrowDown'
        ? active?.nextElementSibling ?? list.firstElementChild
        : active?.previousElementSibling ?? list.lastElementChild;
      active?.setAttribute('aria-selected', 'false');
      active = next;
      active.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', active.id);
      revealOption(list, active);
    } else if (event.key === 'ArrowDown' && !popup.matches(':popover-open') && timer === undefined) {
      schedule();
    }
  });
  list.addEventListener('mousedown', (event) => event.preventDefault());
  list.addEventListener('click', (event) => {
    const option = event.target.closest('[role="option"]');
    if (option) {
      select(option);
    }
  });
  clear.addEventListener('click', () => {
    input.value = '';
    input.focus();
    close();
  });

  close();
  return close;
}
