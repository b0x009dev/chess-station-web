export function placePopup(element, anchor, maxWidth = Infinity, minWidth = 0) {
  const doc = element.ownerDocument;
  const viewport = doc.defaultView.visualViewport;
  const box = anchor.getBoundingClientRect();
  const x = viewport?.offsetLeft ?? 0;
  const y = viewport?.offsetTop ?? 0;
  const width = viewport?.width ?? doc.documentElement.clientWidth;
  const height = viewport?.height ?? doc.documentElement.clientHeight;
  const gap = 8;
  if (box.bottom <= y || box.top >= y + height) {
    element.style.visibility = 'hidden';
    return;
  }
  element.style.visibility = '';
  const below = y + height - box.bottom - 2 * gap;
  const above = box.top - y - 2 * gap;
  const popupWidth = Math.min(Math.max(box.width, minWidth), width - 2 * gap, maxWidth);
  const left = minWidth ? box.right - popupWidth : box.left;
  element.style.width = `${popupWidth}px`;
  element.style.left = `${Math.max(x + gap, Math.min(left, x + width - gap - popupWidth))}px`;
  const list = element.querySelector('[role="listbox"]');
  const upwards = below < Math.max(element.scrollHeight, list?.scrollHeight ?? 0) + 2 && above > below;
  element.style.setProperty('--popup-space', `${Math.max(0, upwards ? above : below)}px`);
  const top = upwards ? box.top - gap - element.getBoundingClientRect().height : box.bottom + gap;
  element.style.top = `${top}px`;
}

export function revealOption(list, option) {
  const area = list.getBoundingClientRect();
  const row = option.getBoundingClientRect();
  if (row.bottom > area.bottom) {
    list.scrollTop += row.bottom - area.bottom;
  } else if (row.top < area.top) {
    list.scrollTop += row.top - area.top;
  }
}
