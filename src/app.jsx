import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { getGame, listGames } from './api.js';
import { Catalog } from './catalog.jsx';
import { Editor } from './editor.jsx';
import { Layout } from './layout.jsx';
import { pauseMoveSounds } from './move-sound.js';
import { readPgnFile } from './pgn.js';
import { ThemeSelector } from './theme-selector.jsx';
import { getTheme, PieceSetContext, themeStorageKey } from './themes.js';

const initialEngineSettings = { time: '3000', variations: '1', memory: '16' };

function routeKind(hash) {
  if (hash === '' || hash === '#/') return 'catalog';
  if (hash === '#/new') return 'new';
  const id = Number(/^#\/game\/([0-9]+)$/.exec(hash)?.[1]);
  return id >= 1 && id <= 2147483647 ? 'game' : 'missing';
}

export function App() {
  const [route, setRoute] = useState(null);
  const [loaded, setLoaded] = useState(null);
  const [total, setTotal] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [importError, setImportError] = useState('');
  const [engineEnabled, setEngineEnabled] = useState(true);
  const [openingEnabled, setOpeningEnabled] = useState(true);
  const [settings, setSettings] = useState(initialEngineSettings);
  const [tabSquare, setTabSquare] = useState('e2');
  const [theme, setTheme] = useState(() => getTheme(document.documentElement.dataset.theme));
  const nav = useRef({ hash: '', entry: 0, key: 0, revision: 0 });
  const countRequest = useRef(null);
  const countInvalidated = useRef(false);
  const editor = useRef(null);
  const fileInput = useRef(null);
  const importNotice = useRef(null);
  const page = route?.kind;
  const gameResponse = loaded?.route === route ? loaded : null;
  const showingEditor = page === 'new' || (page === 'game' && Boolean(gameResponse?.game));

  function canLeave(view = window) {
    return !editor.current?.busy && (!editor.current?.dirty || view.confirm('Discard unsaved changes?'));
  }

  function changeTheme(id) {
    const next = getTheme(id);
    document.documentElement.dataset.theme = next.id;
    setTheme(next);
    try {
      localStorage.setItem(themeStorageKey, next.id);
    } catch {
      return;
    }
  }

  function show(hash, draft, scroll) {
    nav.current.revision += 1;
    setImportError('');
    setRoute({ hash, draft, kind: routeKind(hash), key: ++nav.current.key, scroll });
  }

  function navigate(hash, draft) {
    const current = nav.current;
    if (hash !== current.hash) {
      history.pushState({ entry: ++current.entry }, '', hash);
      current.hash = hash;
    }
    show(hash, draft, true);
  }

  function follow(event) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return false;
    event.preventDefault();
    const hash = event.currentTarget.hash;
    if (hash === nav.current.hash || !canLeave()) return false;
    navigate(hash);
    return true;
  }

  const handlePop = useEffectEvent(() => {
    const current = nav.current;
    const entry = history.state?.entry ?? current.entry + 1;
    const hash = window.location.hash;
    if (entry === current.entry && hash === current.hash) return;
    if (!canLeave()) {
      if (entry !== current.entry) history.go(current.entry - entry);
      else history.replaceState({ entry }, '', current.hash);
      return;
    }
    current.entry = entry;
    current.hash = hash;
    history.replaceState({ entry }, '');
    show(hash, undefined, routeKind(hash) !== 'catalog');
  });

  useEffect(() => {
    const hash = window.location.hash;
    const entry = history.state?.entry ?? 0;
    nav.current.hash = hash;
    nav.current.entry = entry;
    history.scrollRestoration = 'manual';
    history.replaceState({ entry }, '');
    setRoute({ hash, kind: routeKind(hash), key: 0 });
    const onPop = () => handlePop();
    const guard = (event) => {
      if (editor.current?.dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('beforeunload', guard);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('beforeunload', guard);
      countRequest.current?.abort();
    };
  }, []);

  useLayoutEffect(() => {
    if (route?.scroll) window.scrollTo(0, 0);
  }, [route]);

  useEffect(() => {
    if (page !== 'game') return;
    const controller = new AbortController();
    const id = Number(route.hash.slice(7));
    getGame(id, controller.signal).then(
      (game) => { if (!controller.signal.aborted) setLoaded({ route, game }); },
      (error) => { if (!controller.signal.aborted) setLoaded({ route, error: error.message }); },
    );
    return () => controller.abort();
  }, [route, page]);

  const refreshTotal = useCallback(() => {
    countRequest.current?.abort();
    const controller = new AbortController();
    countRequest.current = controller;
    listGames({}, 1, 1, controller.signal).then(
      ({ total }) => { if (!controller.signal.aborted) setTotal(total); },
      () => {},
    );
  }, []);

  const reportCatalogTotal = useCallback((total) => {
    const invalidated = countInvalidated.current;
    countInvalidated.current = false;
    if (total !== undefined) {
      countRequest.current?.abort();
      setTotal(total);
    } else if (invalidated) {
      refreshTotal();
    }
  }, [refreshTotal]);

  useEffect(() => {
    if (page && page !== 'catalog' && total === null) refreshTotal();
  }, [page, total, refreshTotal]);

  function saved(id, created) {
    nav.current.hash = '#/game/' + id;
    history.replaceState({ entry: nav.current.entry }, '', nav.current.hash);
    if (created) refreshTotal();
  }

  function deleted() {
    countInvalidated.current = true;
    navigate('#/');
  }

  function newGame(event) {
    if (canLeave(event.currentTarget.ownerDocument.defaultView)) navigate('#/new');
  }

  async function importFile(event) {
    const input = event.currentTarget;
    const view = input.ownerDocument.defaultView;
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    const revision = ++nav.current.revision;
    setImportError('');
    try {
      const draft = await readPgnFile(file);
      if (revision === nav.current.revision && canLeave(view.closed ? window : view)) navigate('#/new', draft);
    } catch (error) {
      if (revision === nav.current.revision) setImportError(error.message);
    }
  }

  useLayoutEffect(() => {
    if (!showingEditor && importError) importNotice.current?.scrollIntoView({ block: 'nearest' });
  }, [showingEditor, importError]);

  const totalText = total === null ? '' : `Demo database: ${total.toLocaleString('en-US')} ${total === 1 ? 'game' : 'games'}`;
  const routeTitle = gameResponse?.error ? 'Could not open game' : page === 'game' ? 'Loading game…' : 'Page not found';

  return (
    <Layout total={totalText} soundEnabled={soundEnabled} onFollow={follow}
      themeControl={route && <ThemeSelector value={theme.id} onChange={changeTheme} />}
      onSound={() => { if (soundEnabled) pauseMoveSounds(); setSoundEnabled(!soundEnabled); }}>
      {route && (
        <>
          <p ref={importNotice} id="import-message" className="message message-error import-message" role="alert"
            hidden={!importError || showingEditor}>{showingEditor ? '' : importError}</p>
          <input ref={fileInput} id="pgn-file" type="file" accept=".pgn,application/x-chess-pgn" hidden onChange={importFile} />
          <Catalog visit={page === 'catalog' ? route : null} onTotal={reportCatalogTotal} onFollow={follow} onImport={() => fileInput.current.click()} />
          {showingEditor ? (
            <PieceSetContext value={theme.pieceSet}>
              <Editor key={route.key} ref={editor} game={gameResponse?.game} draft={route.draft} soundEnabled={soundEnabled}
                onSave={saved} onDelete={deleted} onImport={importFile} onNewGame={newGame}
                importError={importError} onClearImportError={() => setImportError('')} engineEnabled={engineEnabled}
                onEngineEnabled={setEngineEnabled} settings={settings} onSettings={setSettings} openingEnabled={openingEnabled}
                onOpeningEnabled={setOpeningEnabled} tabSquare={tabSquare} onTabSquare={setTabSquare} />
            </PieceSetContext>
          ) : page !== 'catalog' && (
            <section id="not-found">
              <h1 id="route-title" className="page-title">{routeTitle}</h1>
              <p id="route-message" className="message" role="status" hidden={!gameResponse?.error}>{gameResponse?.error}</p>
              <a className="primary-link" href="#/" onClick={follow}>Back to games</a>{' '}
              <button type="button" id="retry-game" hidden={!gameResponse?.error}
                onClick={() => show(route.hash)}>Try again</button>
            </section>
          )}
        </>
      )}
    </Layout>
  );
}
