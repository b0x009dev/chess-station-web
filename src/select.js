import { createPopup, revealOption } from './popup.js';

const controls = new WeakMap();

export function syncSelect(select) {
  controls.get(select)?.();
}

export function enhanceSelect(select, index) {
  if (!HTMLElement.prototype.showPopover) return;

  const label = select.labels[0];
  const button = document.createElement('button');
  const value = document.createElement('span');
  const list = document.createElement('ul');
  const id = select.id || `select-${index}`;
  const title = label && Array.from(label.childNodes)
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent.trim()).join(' ').trim();
  button.type = 'button';
  button.id = `${id}-trigger`;
  button.className = 'select-trigger';
  button.setAttribute('role', 'combobox');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', `${id}-options`);
  button.append(value);
  list.id = `${id}-options`;
  list.className = 'suggestion-list select-options';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', title || id);
  select.after(button, list);
  select.hidden = true;
  if (label) label.htmlFor = button.id;

  const popup = createPopup(list, button);
  const options = Array.from(select.options, (option, position) => {
    const item = document.createElement('li');
    item.id = `${list.id}-${position}`;
    item.setAttribute('role', 'option');
    item.textContent = option.textContent;
    return item;
  });
  list.replaceChildren(...options);
  let opened = false;
  let active;

  function sync() {
    value.textContent = select.selectedOptions[0]?.textContent ?? '';
    button.setAttribute('aria-label', title ? `${title}, ${value.textContent}` : value.textContent);
    button.disabled = select.disabled;
    button.setAttribute('aria-invalid', String(select.getAttribute('aria-invalid') === 'true'));
    options.forEach((option, position) => option.setAttribute('aria-selected', String(position === select.selectedIndex)));
    if (select.disabled) close();
  }

  function setActive(position) {
    if (active !== undefined) delete options[active].dataset.active;
    active = position;
    const option = options[active];
    option.dataset.active = '';
    button.setAttribute('aria-activedescendant', option.id);
    revealOption(list, option);
  }

  function close() {
    if (!opened) return;
    opened = false;
    popup.close();
    document.removeEventListener('pointerdown', outside);
    button.setAttribute('aria-expanded', 'false');
    button.removeAttribute('aria-activedescendant');
    delete options[active].dataset.active;
    active = undefined;
  }

  function outside(event) {
    if (!button.contains(event.target) && !list.contains(event.target)) close();
  }

  function open() {
    opened = true;
    popup.show();
    button.setAttribute('aria-expanded', 'true');
    setActive(Math.max(0, select.selectedIndex));
    document.addEventListener('pointerdown', outside);
  }

  function choose(position) {
    close();
    if (position !== select.selectedIndex) {
      select.selectedIndex = position;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  button.addEventListener('click', () => opened ? close() : open());
  button.addEventListener('blur', close);
  button.addEventListener('keydown', (event) => {
    const { key } = event;
    if (key === 'Escape' && opened) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      event.preventDefault();
      event.stopPropagation();
      if (!opened) open();
      else if (key === 'Home') setActive(0);
      else if (key === 'End') setActive(options.length - 1);
      else setActive(Math.max(0, Math.min(options.length - 1, active + (key === 'ArrowDown' ? 1 : -1))));
    } else if (opened && (key === 'Enter' || key === ' ')) {
      event.preventDefault();
      choose(active);
    }
  });
  list.addEventListener('mousedown', (event) => event.preventDefault());
  list.addEventListener('click', (event) => {
    const position = options.indexOf(event.target.closest('[role="option"]'));
    if (position >= 0) choose(position);
  });
  select.addEventListener('change', sync);
  controls.set(select, sync);
  sync();
}
