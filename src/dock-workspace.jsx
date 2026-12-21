import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { automaticSize, defaultArrangement, defaultLayout, movePanel, panelIds, panelTitles, readLayout, resizeSplit, saveLayout } from './dock-layout.js';

const edges = [['left', 'Left of'], ['right', 'Right of'], ['top', 'Above'], ['bottom', 'Below']];
const panelMinimums = {
  game: { width: 176, height: 96 },
  board: { width: 176, height: 152 },
  analysis: { width: 224, height: 96 },
  opening: { width: 192, height: 84 },
  captures: { width: 136, height: 124 },
  moves: { width: 224, height: 152 },
  graph: { width: 192, height: 152 },
};

function openPanelWindow(id) {
  const popup = window.open('', '_blank', 'popup,width=700,height=680');
  if (!popup) return null;
  const doc = popup.document;
  doc.title = panelTitles[id] + ' · ChessStation';
  doc.documentElement.lang = 'en';
  doc.documentElement.dataset.theme = document.documentElement.dataset.theme;
  const base = doc.createElement('base');
  base.href = document.baseURI;
  const viewport = doc.createElement('meta');
  viewport.name = 'viewport';
  viewport.content = 'width=device-width, initial-scale=1';
  doc.head.append(base, viewport);
  for (const style of document.head.querySelectorAll('style, link[rel="stylesheet"], link[rel="icon"]')) {
    const copy = style.cloneNode(true);
    if (style.href) copy.href = style.href;
    doc.head.append(copy);
  }
  doc.body.className = 'dock-window';
  return popup;
}

function dropEdge(event) {
  const rect = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;
  const distances = [x, 1 - x, y, 1 - y];
  return edges[distances.indexOf(Math.min(...distances))][0];
}

function minimumSize(node, visible) {
  if (typeof node === 'string') {
    return visible.includes(node) ? panelMinimums[node] : null;
  }
  const first = minimumSize(node.first, visible);
  const second = minimumSize(node.second, visible);
  if (!first || !second) return first ?? second;
  return node.axis === 'horizontal' ? {
    width: first.width + second.width + 10, height: Math.max(first.height, second.height),
  } : {
    width: Math.max(first.width, second.width), height: first.height + second.height + 10,
  };
}

function DockPanel({ id, content, header, floating, locked, drag, drop, onDrag, onDropTarget, onMove, onWindow, onHide, onKeyDown }) {
  const title = panelTitles[id];
  const activeDrop = drop?.id === id && drag !== id;
  const panel = useRef(null);
  const handleWindowKey = useEffectEvent(onKeyDown);

  useEffect(() => {
    if (!floating) return;
    const view = panel.current.ownerDocument.defaultView;
    const handle = (event) => handleWindowKey(event);
    view.addEventListener('keydown', handle);
    return () => view.removeEventListener('keydown', handle);
  }, [floating]);

  return (
    <section ref={panel} className="dock-panel" data-panel={id} data-drop={activeDrop ? drop.edge : undefined} aria-label={title}
      onDragOver={floating || locked || !drag || drag === id ? undefined : (event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        onDropTarget({ id, edge: dropEdge(event) });
      }}
      onDragLeave={(event) => {
        if (activeDrop && (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget))) onDropTarget(null);
      }}
      onDrop={floating || locked || !drag || drag === id ? undefined : (event) => {
        event.preventDefault();
        onMove(drag, id, dropEdge(event));
        onDrag(null);
      }}>
      <header className="dock-panel-header" draggable={!floating && !locked}
        title={floating ? undefined : 'Drag to dock the panel'}
        onDragStart={(event) => {
          if (floating || locked || event.target.closest('button, input, label')) {
            event.preventDefault();
            return;
          }
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', id);
          onDrag(id);
        }} onDragEnd={() => onDrag(null)}>
        <div className="dock-panel-caption">
          {!floating && <svg className="dock-grip" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3h1m4 0h1M5 8h1m4 0h1M5 13h1m4 0h1" /></svg>}
          <h2 title={title}>{title}</h2>
          {header?.toggle}
        </div>
        <div className="dock-panel-controls">
          {header?.controls}
          <button type="button" className="dock-icon" disabled={locked}
            aria-label={floating ? 'Dock ' + title : 'Open ' + title + ' in new window'}
            title={floating ? 'Return to workspace' : 'Open in new window'} onClick={() => onWindow(id)}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              {floating ? <path d="M16 7v9H4V4h9M16 4l-7 7M9 6v5h5" /> : <path d="M13 4h3v3m0-3-7 7M16 10v6H4V4h6" />}
            </svg>
          </button>
          {!floating && <button type="button" className="dock-icon" disabled={locked} aria-label={'Hide ' + title}
            title={'Hide ' + title} onClick={() => onHide(id)}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" /></svg>
          </button>}
        </div>
      </header>
      <div className="dock-panel-body">{content}</div>
    </section>
  );
}

function Splitter({ axis, ratio, locked, onResize }) {
  const horizontal = axis === 'horizontal';
  function resize(event) {
    const bounds = event.currentTarget.parentElement.getBoundingClientRect();
    const distance = horizontal ? event.clientX - bounds.left : event.clientY - bounds.top;
    onResize((distance - 5) / ((horizontal ? bounds.width : bounds.height) - 10));
  }
  return (
    <div className="dock-splitter" role="separator" aria-label="Resize panels"
      aria-orientation={horizontal ? 'vertical' : 'horizontal'} aria-valuemin={3} aria-valuemax={97}
      aria-valuenow={ratio === null ? undefined : Math.round(ratio * 100)} aria-valuetext={ratio === null ? 'Automatic' : undefined}
      aria-disabled={locked} tabIndex={locked ? -1 : 0}
      onPointerDown={(event) => {
        if (locked || event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!locked && event.currentTarget.hasPointerCapture(event.pointerId)) resize(event);
      }}
      onKeyDown={(event) => {
        const keys = horizontal ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
        if (locked || !keys.includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const bounds = event.currentTarget.parentElement.getBoundingClientRect();
        const first = event.currentTarget.previousElementSibling.getBoundingClientRect();
        const dimension = horizontal ? 'width' : 'height';
        onResize(first[dimension] / (bounds[dimension] - 10) + (event.key === keys[0] ? -0.05 : 0.05));
      }} />
  );
}

function LayoutControls({ visible, hidden, windows, locked, onShow, onHide, onMove, onWindow, onReset }) {
  const [source, setSource] = useState('board');
  const [target, setTarget] = useState('moves');
  const [edge, setEdge] = useState('left');
  const sourceId = visible.includes(source) ? source : visible[0];
  const others = visible.filter((id) => id !== sourceId);
  const targetId = others.includes(target) ? target : others[0];

  return (
    <div className="dock-options">
      <fieldset disabled={locked} className="dock-visibility">
        <legend>Panels</legend>
        {panelIds.map((id) => (
          <div className="dock-visibility-item" key={id}>
            <label><input type="checkbox" checked={!hidden.includes(id)} onChange={(event) => {
              if (event.target.checked) onShow(id);
              else onHide(id);
            }} />{panelTitles[id]}</label>
            {windows[id] && <button type="button" onClick={() => onWindow(id)} title="Return to workspace">Dock</button>}
          </div>
        ))}
      </fieldset>
      <fieldset disabled={locked || visible.length < 2} className="dock-move">
        <legend>Move panel</legend>
        <div><label htmlFor="dock-source">Panel</label><select id="dock-source" value={sourceId ?? ''} onChange={(event) => setSource(event.target.value)}>
          {visible.map((id) => <option key={id} value={id}>{panelTitles[id]}</option>)}
        </select></div>
        <div><label htmlFor="dock-edge">Position</label><select id="dock-edge" value={edge} onChange={(event) => setEdge(event.target.value)}>
          {edges.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select></div>
        <div><label htmlFor="dock-target">Relative to</label><select id="dock-target" value={targetId ?? ''} onChange={(event) => setTarget(event.target.value)}>
          {others.map((id) => <option key={id} value={id}>{panelTitles[id]}</option>)}
        </select></div>
        <button type="button" onClick={() => onMove(sourceId, targetId, edge)}>Move</button>
      </fieldset>
      <button type="button" disabled={locked} onClick={onReset}>Reset layout</button>
    </div>
  );
}

export function DockWorkspace({ panels, headers, locked, onWindowClosed, onWindowKey }) {
  const [layout, setLayout] = useState(readLayout);
  const [windows, setWindows] = useState({});
  const [options, setOptions] = useState(false);
  const [notice, setNotice] = useState('');
  const [drag, setDrag] = useState(null);
  const [drop, setDrop] = useState(null);
  const [workspaceWidth, setWorkspaceWidth] = useState(0);
  const windowsRef = useRef({});
  const layoutControl = useRef(null);
  const workspace = useRef(null);
  const sweepWindows = useEffectEvent(() => {
    for (const [id, popup] of Object.entries(windowsRef.current)) {
      if (popup.closed) returnPanel(id);
    }
  });
  const closeOnPageHide = useEffectEvent(() => {
    for (const id of Object.keys(windowsRef.current)) returnPanel(id);
  });

  useEffect(() => { saveLayout(layout); }, [layout]);

  useLayoutEffect(() => {
    const element = workspace.current;
    const measure = () => setWorkspaceWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(() => flushSync(measure));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!options) return;
    function outside(event) {
      if (!layoutControl.current?.contains(event.target)) setOptions(false);
    }
    function escape(event) {
      if (event.key === 'Escape') {
        setOptions(false);
        layoutControl.current?.querySelector('button')?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [options]);

  useEffect(() => {
    const closeAll = () => {
      const active = windowsRef.current;
      windowsRef.current = {};
      for (const popup of Object.values(active)) popup.close();
    };
    const observer = new MutationObserver(() => {
      for (const popup of Object.values(windowsRef.current)) {
        if (!popup.closed) popup.document.documentElement.dataset.theme = document.documentElement.dataset.theme;
      }
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const timer = setInterval(sweepWindows, 500);
    window.addEventListener('pagehide', closeOnPageHide);
    return () => {
      observer.disconnect();
      clearInterval(timer);
      window.removeEventListener('pagehide', closeOnPageHide);
      closeAll();
    };
  }, []);

  function returnPanel(id) {
    const popup = windowsRef.current[id];
    if (!popup) return;
    delete windowsRef.current[id];
    setWindows({ ...windowsRef.current });
    onWindowClosed(id);
    if (!popup.closed) popup.close();
  }

  function toggleWindow(id) {
    if (windowsRef.current[id]) {
      returnPanel(id);
      return;
    }
    const popup = openPanelWindow(id);
    if (!popup) {
      setNotice('Allow pop-ups in your browser to open another panel window.');
      return;
    }
    windowsRef.current[id] = popup;
    setWindows({ ...windowsRef.current });
    setNotice('');
    popup.addEventListener('pagehide', () => {
      if (windowsRef.current[id] === popup) returnPanel(id);
    }, { once: true });
  }

  function move(id, target, edge) {
    setLayout((current) => ({ ...current, tree: movePanel(current.tree, id, target, edge) }));
    setDrop(null);
  }

  function hide(id) {
    returnPanel(id);
    setLayout((current) => ({ ...current, hidden: [...new Set([...current.hidden, id])] }));
  }

  function show(id) {
    setLayout((current) => ({ ...current, hidden: current.hidden.filter((panel) => panel !== id) }));
  }

  function reset() {
    for (const id of Object.keys(windowsRef.current)) returnPanel(id);
    setLayout(defaultLayout());
    setNotice('');
  }

  const visible = panelIds.filter((id) => !layout.hidden.includes(id) && !windows[id]);
  const minimum = minimumSize(layout.tree, visible);
  const compact = window.matchMedia('(max-width: 64rem)').matches || workspaceWidth < (minimum?.width ?? 0);
  function panel(id, floating = false) {
    return <DockPanel key={id} id={id} content={panels[id]} header={headers[id]} floating={floating} locked={locked}
      drag={drag} drop={drop} onDrag={(next) => { setDrag(next); setDrop(null); }} onDropTarget={setDrop}
      onMove={move} onWindow={toggleWindow} onHide={hide} onKeyDown={onWindowKey} />;
  }

  function render(node, path = []) {
    if (typeof node === 'string') return visible.includes(node) ? panel(node) : null;
    const first = render(node.first, [...path, 'first']);
    const second = render(node.second, [...path, 'second']);
    if (!first || !second) return first ?? second;
    const dimension = node.axis === 'horizontal' ? 'width' : 'height';
    const automatic = automaticSize(node);
    const ratio = node.ratio ?? 0.5;
    return (
      <div className="dock-split" data-axis={node.axis} data-automatic={automatic || undefined}
        style={{ '--dock-first': (ratio * 100) + 'fr', '--dock-second': ((1 - ratio) * 100) + 'fr',
          '--dock-min-first': minimumSize(node.first, visible)[dimension] + 'px',
          '--dock-min-second': minimumSize(node.second, visible)[dimension] + 'px' }}>
        {first}
        <Splitter axis={node.axis} ratio={node.ratio} locked={locked} onResize={(ratio) => {
          setLayout((current) => ({ ...current, tree: resizeSplit(current.tree, path, ratio) }));
        }} />
        {second}
      </div>
    );
  }

  return (
    <div className="dock-workspace" id="editor-layout" ref={workspace}>
      {createPortal(<div ref={layoutControl}>
        <button type="button" className="dock-layout-toggle" aria-label="Layout" title="Layout"
          aria-expanded={options} aria-controls="dock-options" onClick={() => setOptions(!options)}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="3" width="14" height="14" rx="1" /><path d="M8 3v14m0-8h9" /></svg>
        </button>
        <div id="dock-options" hidden={!options}>
          <LayoutControls visible={visible} hidden={layout.hidden} windows={windows} locked={locked}
            onShow={show} onHide={hide} onMove={move} onWindow={toggleWindow} onReset={reset} />
        </div>
      </div>, document.getElementById('dock-header-control'))}
      {notice && <p className="message" role="status">{notice}</p>}
      <div className={defaultArrangement(layout.tree) ? 'dock-root dock-default' : 'dock-root'}
        data-compact={compact || undefined} style={{ '--dock-min-height': (minimum?.height ?? 0) + 'px' }}>
        {render(layout.tree) ?? <p className="message">All panels are hidden or in separate windows. Use Layout to restore them.</p>}
      </div>
      {Object.entries(windows).filter(([, popup]) => !popup.closed).map(([id, popup]) => createPortal(panel(id, true), popup.document.body, id))}
    </div>
  );
}
