export const panelTitles = {
  game: 'Game',
  board: 'Board',
  analysis: 'Analysis',
  opening: 'Opening',
  moves: 'Moves',
};

const storageKey = 'chess-station-layout';
export const panelIds = Object.keys(panelTitles);

function split(axis, ratio, first, second) {
  return { axis, ratio, first, second };
}

export const defaultTree = split('horizontal', null, 'game',
  split('horizontal', null, 'board',
    split('vertical', null, 'analysis', split('vertical', null, 'opening', 'moves'))));

export function defaultLayout() {
  return { version: 2, tree: defaultTree, hidden: [] };
}

function preset(node) {
  if (node.axis === 'horizontal') {
    if (node.first === 'game') return 'sidebar';
    if (node.first === 'board') return 'board';
  } else {
    if (node.first === 'analysis') return 'analysis';
    if (node.first === 'opening') return 'opening';
  }
  return undefined;
}

export function automaticSize(node) {
  return node.ratio === null ? preset(node) : undefined;
}

const previousRatios = {
  sidebar: [0.19, 0.23],
  board: [0.62, 0.70],
  analysis: [0.39, 0.33, 0.29],
  opening: [0.29, 0.31, 0.20],
};

function upgradeTree(node) {
  if (typeof node === 'string') return node;
  const automatic = previousRatios[preset(node)]?.includes(node.ratio);
  return { ...node, ratio: automatic ? null : node.ratio,
    first: upgradeTree(node.first), second: upgradeTree(node.second) };
}

export function upgradeLayout(layout) {
  if (layout.version === 2) return layout;
  return { ...layout, version: 2, tree: upgradeTree(layout.tree) };
}

export function defaultArrangement(node, reference = defaultTree) {
  if (typeof node === 'string' || typeof reference === 'string') return node === reference;
  return node.axis === reference.axis && defaultArrangement(node.first, reference.first) &&
    defaultArrangement(node.second, reference.second);
}

function validTree(node, seen) {
  if (typeof node === 'string') {
    if (!panelIds.includes(node) || seen.has(node)) return false;
    seen.add(node);
    return true;
  }
  return node && ['horizontal', 'vertical'].includes(node.axis) &&
    (node.ratio === null || (Number.isFinite(node.ratio) && node.ratio >= 0.03 && node.ratio <= 0.97)) &&
    validTree(node.first, seen) && validTree(node.second, seen);
}

export function readLayout() {
  try {
    const layout = JSON.parse(localStorage.getItem(storageKey));
    const seen = new Set();
    if (validTree(layout?.tree, seen) && seen.size === panelIds.length &&
        Array.isArray(layout.hidden) && layout.hidden.every((id) => panelIds.includes(id))) {
      return upgradeLayout(layout);
    }
  } catch {
    return defaultLayout();
  }
  return defaultLayout();
}

export function saveLayout(layout) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(layout));
  } catch {
    return;
  }
}

function removePanel(node, id) {
  if (typeof node === 'string') return node === id ? null : node;
  const first = removePanel(node.first, id);
  const second = removePanel(node.second, id);
  return first && second ? withChildren(node, first, second) : first ?? second;
}

function withChildren(node, first, second) {
  const next = { ...node, first, second };
  if (next.ratio === null && !preset(next)) next.ratio = 0.5;
  return next;
}

export function movePanel(tree, id, target, edge) {
  if (id === target || !panelIds.includes(id) || !panelIds.includes(target) ||
      !['left', 'right', 'top', 'bottom'].includes(edge)) return tree;
  const axis = edge === 'left' || edge === 'right' ? 'horizontal' : 'vertical';
  const before = edge === 'left' || edge === 'top';
  const insert = (node) => {
    if (typeof node === 'string') {
      return node === target ? split(axis, 0.5, before ? id : node, before ? node : id) : node;
    }
    return withChildren(node, insert(node.first), insert(node.second));
  };
  return insert(removePanel(tree, id));
}

export function resizeSplit(node, path, ratio) {
  if (!path.length) return { ...node, ratio: Math.max(0.03, Math.min(0.97, ratio)) };
  const [branch, ...rest] = path;
  return { ...node, [branch]: resizeSplit(node[branch], rest, ratio) };
}
