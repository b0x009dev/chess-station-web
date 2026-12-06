export function createPopup(element, anchor, maxWidth = Infinity) {
  const viewport = window.visualViewport;
  element.popover = 'manual';
  element.classList.add('floating-popup');

  function place(event) {
    if (event?.type === 'scroll' && event.target instanceof Node && element.contains(event.target)) return;
    const box = (typeof anchor === 'function' ? anchor() : anchor).getBoundingClientRect();
    const x = viewport?.offsetLeft ?? 0;
    const y = viewport?.offsetTop ?? 0;
    const width = viewport?.width ?? document.documentElement.clientWidth;
    const height = viewport?.height ?? document.documentElement.clientHeight;
    const gap = 8;
    if (box.bottom <= y || box.top >= y + height) {
      element.style.visibility = 'hidden';
      return;
    }
    element.style.visibility = '';
    const below = y + height - box.bottom - 2 * gap;
    const above = box.top - y - 2 * gap;
    const popupWidth = Math.min(box.width, width - 2 * gap, maxWidth);
    element.style.width = `${popupWidth}px`;
    element.style.left = `${Math.max(x + gap, Math.min(box.left, x + width - gap - popupWidth))}px`;
    const list = element.querySelector('[role="listbox"]');
    const upwards = below < Math.max(element.scrollHeight, list?.scrollHeight ?? 0) + 2 && above > below;
    element.style.setProperty('--popup-space', `${Math.max(0, upwards ? above : below)}px`);
    const top = upwards ? box.top - gap - element.getBoundingClientRect().height : box.bottom + gap;
    element.style.top = `${top}px`;
  }

  function track(action) {
    window[action]('scroll', place, true);
    window[action]('resize', place);
    viewport?.[action]('resize', place);
    viewport?.[action]('scroll', place);
  }

  return {
    show() {
      if (!element.matches(':popover-open')) {
        element.showPopover();
        track('addEventListener');
      }
      place();
    },
    close() {
      if (element.matches(':popover-open')) {
        element.hidePopover();
        track('removeEventListener');
      }
    },
    place,
  };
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
