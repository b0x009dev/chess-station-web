import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chess } from 'chess.js';
import { deleteGame, saveGame } from './api.js';
import { Piece } from './board.jsx';
import { EditorWorkspace } from './editor-workspace.jsx';
import { results, Select, selectLabelFor } from './controls.jsx';
import { playMoveSound } from './move-sound.js';
import { editableTags, gameFields, readPgn, readPgnHeaders, terminalResult, writePgn } from './pgn.js';

const metadata = ['White', 'Black', 'Event', 'Date'];

function savedFields(game) {
  return { White: game.white, Black: game.black, Event: game.event, Date: game.date, Result: game.result };
}

function snapshot(record) {
  return JSON.stringify([record.history.map((move) => move.san), record.fields]);
}

function openRecord(game, draft) {
  let parsed = draft ?? { tags: new Map(), history: [] };
  let issue = '';
  if (game) {
    try {
      parsed = readPgn(game.pgn);
      if (parsed.tags.get('Result') !== game.result) {
        throw new Error('The PGN result differs from the result stored in the database.');
      }
    } catch (error) {
      issue = error.message;
      let tags;
      try {
        tags = readPgnHeaders(game.pgn).tags;
      } catch {
        tags = new Map();
      }
      parsed = { ...parsed, tags };
    }
  }

  const fields = game ? savedFields(game) : gameFields(parsed.tags);
  const automatic = terminalResult(new Chess(parsed.history.at(-1)?.after)) === fields.Result;
  const record = { ...parsed, fields, automatic, issue, imported: Boolean(draft), id: game?.id ?? null, original: game?.pgn };
  return { ...record, baseline: snapshot(record) };
}

function known(value) {
  const text = value?.trim() ?? '';
  return /^[?.]*$/.test(text) ? '' : text;
}

function GameHeading({ fields: { White, Black, Event, Date }, tags, id }) {
  const white = known(White);
  const black = known(Black);
  const event = known(Event);
  const round = known(tags.get('Round'));
  const eventType = tags.get('EventType') ?? '';
  const match = /\bmatch\b|матч/iu.test(event) || /^match$/i.test(eventType);
  const roundLabel = match ? 'Game' : 'Round';
  const eventAndRound = [event, round && roundLabel + '\u00a0' + round].filter(Boolean).join(', ');
  const year = /^\d{4}(?=\.|$)/.exec(Date)?.[0] ?? '';
  return (
    <div className="game-heading">
      <h1 id="editor-title" className="editor-title">
        <span id="editor-white" hidden={!white}>{white}</span>
        <span id="editor-black" hidden={!black}>{black}</span>
        <span id="editor-title-fallback" hidden={Boolean(white || black)}>{id === null ? 'New game' : 'Game #' + id}</span>
      </h1>
      <p id="editor-event" hidden={!eventAndRound}>{eventAndRound}</p>
      <p id="editor-year" hidden={!year}>{year}</p>
    </div>
  );
}

function GameDetails({ fields, busy, resultLocked, error, onSubmit, onEdit, hidden, open, onOpen }) {
  const details = useRef(null);
  const form = useRef(null);
  const result = useRef(null);
  useLayoutEffect(() => {
    if (!error) return;
    details.current.open = true;
    const field = error.field === 'Result' ? result.current : form.current.elements.namedItem(error.field);
    field?.focus();
  }, [error]);
  return (
    <details ref={details} id="details" className="panel" open={open} hidden={hidden}
      onToggle={(event) => onOpen(event.currentTarget.open)}>
      <summary className="panel-heading details-heading">Game details</summary>
      <form ref={form} id="metadata" className="game-details" autoComplete="off" onSubmit={onSubmit}>
        {metadata.map((name) => (
          <label key={name}>{name}{' '}
            <input name={name} value={fields[name]} disabled={busy} aria-invalid={error?.field === name || undefined}
              aria-describedby={error?.field === name ? 'metadata-error-' + name : undefined}
              spellCheck={name === 'Date' ? false : undefined} placeholder={name === 'Date' ? 'YYYY.MM.DD' : undefined}
              onChange={(event) => onEdit(name, event.target.value)} />
            <small id={'metadata-error-' + name} data-error={name} hidden={error?.field !== name}>{error?.field === name ? error.message : ''}</small>
          </label>
        ))}
        <label htmlFor={selectLabelFor('game-result')}>Result
          <Select name="Result" id="game-result" label="Result" options={results} value={fields.Result}
            invalid={error?.field === 'Result'} disabled={busy || resultLocked} onChange={(value) => onEdit('Result', value)} triggerRef={result} />
          <small data-error="Result" hidden={error?.field !== 'Result'}>{error?.field === 'Result' ? error.message : ''}</small>
        </label>
      </form>
    </details>
  );
}

function EditorDialogs({ promotion, onPromotion, pgn, onClosePgn }) {
  const promotionDialog = useRef(null);
  const pgnDialog = useRef(null);
  useLayoutEffect(() => {
    if (promotion && !promotionDialog.current.open) {
      promotionDialog.current.returnValue = '';
      promotionDialog.current.showModal();
    }
  }, [promotion]);
  useLayoutEffect(() => {
    if (pgn !== null && !pgnDialog.current.open) pgnDialog.current.showModal();
  }, [pgn]);
  return (
    <>
      <dialog ref={promotionDialog} id="promotion" aria-labelledby="promotion-title" onClose={(event) => onPromotion(event.currentTarget.returnValue)}>
        <h2 id="promotion-title">Promote pawn to</h2>
        <form method="dialog">
          <div id="promotion-pieces" className="promotion-pieces">
            {promotion?.map((move) => (
              <button key={move.promotion} value={move.promotion}><Piece color={move.color} type={move.promotion} /></button>
            ))}
          </div>
          <button value="cancel">Cancel</button>
        </form>
      </dialog>
      <dialog ref={pgnDialog} id="pgn-dialog" aria-labelledby="pgn-title" onClose={onClosePgn}>
        <div className="dialog-heading">
          <h2 id="pgn-title">PGN</h2>
          <form method="dialog"><button>Close</button></form>
        </div>
        <pre id="pgn-text" tabIndex="0">{pgn}</pre>
      </dialog>
    </>
  );
}

export function Editor({ ref, game, draft, soundEnabled, onSave, onDelete, onImport, onNewGame, importError, onClearImportError,
  engineEnabled, onEngineEnabled, settings, onSettings, openingEnabled, onOpeningEnabled, tabSquare, onTabSquare }) {
  const [record, setRecord] = useState(() => openRecord(game, draft));
  const [ply, setPly] = useState(0);
  const [selected, setSelected] = useState(null);
  const [flipped, setFlipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [fieldError, setFieldError] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [promotion, setPromotion] = useState(null);
  const [pgnText, setPgnText] = useState(null);
  const [dialogTarget, setDialogTarget] = useState(null);
  const interactionLocked = busy || Boolean(promotion) || pgnText !== null;
  const messageNode = useRef(null);
  const { history, fields, id, issue } = record;
  const lastMove = history[ply - 1];
  const chess = useMemo(() => new Chess(lastMove?.after), [lastMove]);
  const checked = chess.isCheck() ? chess.findPiece({ color: chess.turn(), type: 'k' })[0] : null;
  const result = terminalResult(chess);
  const moves = useMemo(() => history.slice(0, ply).map((move) => move.from + move.to + (move.promotion ?? '')).join(' '), [history, ply]);
  const position = useMemo(() => issue ? null : { fen: chess.fen(), turn: chess.turn(), checked: Boolean(checked), result, moves },
    [chess, checked, result, moves, issue]);
  const dirty = !issue && (record.imported || snapshot(record) !== record.baseline);
  const destinations = selected ? chess.moves({ square: selected, verbose: true }).map((move) => move.to) : [];
  const notice = importError ? { text: importError, failed: true } : message;

  useImperativeHandle(ref, () => ({ dirty, busy: interactionLocked }), [dirty, interactionLocked]);

  useLayoutEffect(() => {
    if (importError) messageNode.current?.scrollIntoView({ block: 'nearest' });
  }, [importError]);

  function handleStepKey(event) {
    if (interactionLocked || issue || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest?.('input, select, textarea, [role="combobox"], [role="separator"], [contenteditable]')) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      goTo(ply + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  }
  const stepWithKey = useEffectEvent(handleStepKey);

  useEffect(() => {
    const handle = (event) => stepWithKey(event);
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);

  function clearMessages() {
    onClearImportError();
    setMessage(null);
    setFieldError(null);
  }

  function showError(error) {
    if (editableTags.includes(error.field)) setFieldError(error);
    else setMessage({ text: error.message, failed: true });
  }

  function goTo(target) {
    if (interactionLocked || issue) return;
    showPosition(target);
  }

  function showPosition(target) {
    const next = Math.max(0, Math.min(history.length, target));
    setPly(next);
    setSelected(null);
    if (soundEnabled && Math.abs(next - ply) === 1) playMoveSound(history[Math.max(next, ply) - 1]);
  }

  function commitMove(move, origin = window) {
    const next = history[ply];
    if (next && next.from === move.from && next.to === move.to && next.promotion === move.promotion) {
      showPosition(ply + 1);
      return;
    }
    if (next && !origin.confirm('Replace the rest of the game with this move?')) return;

    const outcome = terminalResult(new Chess(move.after));
    const recalculate = outcome || (next && record.automatic);
    const updated = [...history.slice(0, ply), move];
    setRecord({
      ...record, history: updated,
      fields: recalculate ? { ...fields, Result: outcome ?? '*' } : fields,
      automatic: recalculate ? Boolean(outcome) : record.automatic,
    });
    setSelected(null);
    setPly(updated.length);
    onClearImportError();
    setMessage(null);
    if (soundEnabled) playMoveSound(move);
  }

  function play(from, to, origin = document) {
    if (interactionLocked || issue) return;
    const choices = chess.moves({ square: from, verbose: true }).filter((move) => move.to === to);
    if (!choices.length) return;
    if (choices[0].promotion) {
      setDialogTarget({ panel: 'board', doc: origin });
      setPromotion(choices);
    } else commitMove(choices[0], origin.defaultView);
  }

  function choosePromotion(piece) {
    const move = promotion?.find((choice) => choice.promotion === piece);
    setPromotion(null);
    setDialogTarget(null);
    if (move?.before === chess.fen()) commitMove(move, dialogTarget?.doc.defaultView);
    else setSelected(null);
  }

  function selectSquare(square, origin) {
    if (interactionLocked || issue) return;
    if (chess.get(square)?.color === chess.turn()) setSelected(selected === square ? null : square);
    else if (selected) play(selected, square, origin);
  }

  function editField(name, value) {
    if (name === 'Result' && record.automatic) return;
    setRecord({
      ...record, fields: { ...fields, [name]: value },
      automatic: name === 'Result' ? false : record.automatic,
    });
    clearMessages();
  }

  function pgn() {
    return id !== null && !dirty ? record.original : writePgn(record.tags, history, fields);
  }

  function viewPgn(event) {
    try {
      setPgnText(pgn());
      setDialogTarget({ panel: 'game', doc: event.currentTarget.ownerDocument });
    } catch (error) {
      showError(error);
    }
  }

  function exportPgn(event) {
    try {
      const url = URL.createObjectURL(new Blob([pgn()], { type: 'application/x-chess-pgn;charset=utf-8' }));
      const link = event.currentTarget.ownerDocument.createElement('a');
      link.href = url;
      link.download = id === null ? 'chess-station.pgn' : 'chess-station-' + id + '.pgn';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      showError(error);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (interactionLocked || issue || (id !== null && !dirty)) return;
    clearMessages();
    try {
      const source = pgn();
      setBusy(true);
      const game = await saveGame(id, source);
      const saved = { ...record, id: game.id, original: game.pgn, imported: false, fields: savedFields(game) };
      setRecord({ ...saved, baseline: snapshot(saved) });
      onSave(game.id, id === null);
      setMessage({ text: 'Game saved.' });
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  async function remove(event) {
    if (interactionLocked || id === null || !event.currentTarget.ownerDocument.defaultView.confirm('Delete this game?')) return;
    clearMessages();
    setBusy(true);
    try {
      await deleteGame(id);
      onDelete();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  function windowClosed(panel) {
    if (panel === 'board') {
      setPromotion(null);
      setSelected(null);
    }
    if (panel === 'game') setPgnText(null);
    setDialogTarget((current) => current?.panel === panel ? null : current);
  }
  const board = {
    position: chess.board(), flipped, selected, destinations, lastMove, checked, locked: interactionLocked, side: chess.turn(),
    onSelect: selectSquare, onDrop: play, onWheelStep: (step) => goTo(ply + step), tabSquare, onTabSquare,
  };
  const gamePanel = (
    <div className="game-panel-content">
      <GameHeading fields={fields} tags={record.tags} id={id} />
      <div className="game-sidebar">
        <p id="unsupported-message" className="message" hidden={!issue}>{issue && 'This game cannot be edited. ' + issue}</p>
        <EditorActions busy={interactionLocked} issue={issue} id={id} dirty={dirty}
          onView={viewPgn} onExport={exportPgn} onImport={onImport} onDelete={remove} onNewGame={onNewGame} />
        <p id="editor-message" className={notice?.failed ? 'message message-error' : 'message'} role="status"
          hidden={!notice} ref={messageNode}>{notice?.text}</p>
        <GameDetails fields={fields} busy={interactionLocked} resultLocked={record.automatic} error={fieldError} onSubmit={save} onEdit={editField}
          hidden={Boolean(issue)} open={detailsOpen} onOpen={setDetailsOpen} />
      </div>
    </div>
  );
  const dialogs = <EditorDialogs promotion={promotion} onPromotion={choosePromotion} pgn={pgnText}
    onClosePgn={() => { setPgnText(null); setDialogTarget(null); }} />;
  return (
    <>
      <section id="editor" aria-label="Game editor">
        {issue ? <div id="editor-layout" className="editor-layout-unsupported">{gamePanel}</div> :
          <EditorWorkspace board={board} position={position} history={history} ply={ply} busy={interactionLocked} onStep={goTo}
            onFlip={() => setFlipped((current) => !current)}
            gamePanel={gamePanel} onWindowClosed={windowClosed} onWindowKey={handleStepKey}
            engineEnabled={engineEnabled} onEngineEnabled={onEngineEnabled} settings={settings} onSettings={onSettings}
            openingEnabled={openingEnabled} onOpeningEnabled={onOpeningEnabled} />}
      </section>
      {dialogTarget?.doc && dialogTarget.doc !== document ? createPortal(dialogs, dialogTarget.doc.body) : dialogs}
    </>
  );
}

function EditorActions({ busy, issue, id, dirty, onView, onExport, onImport, onDelete, onNewGame }) {
  const input = useRef(null);
  return (
    <div id="editor-actions" className="editor-actions" role="group" aria-label="Game actions">
      <input ref={input} type="file" accept=".pgn,application/x-chess-pgn" hidden onChange={onImport} />
      <button type="button" id="new-game" disabled={busy} onClick={onNewGame} aria-label="New game" title="New game">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h9l5 5v13H5zM14 3v5h5M12 11v7m-3.5-3.5h7" /></svg>
      </button>
      <button type="submit" form="metadata" className="primary-link" id="save-game" aria-label="Save game" title={busy ? 'Please wait…' : 'Save game'}
          hidden={Boolean(issue)} disabled={busy || (id !== null && !dirty)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h12l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M7 3v6h10V3M7 21v-8h10v8" /></svg>
      </button>
      <button type="button" id="view-pgn" disabled={busy} onClick={onView} aria-label="View PGN" title="View PGN">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6" /></svg>
      </button>
      <button type="button" id="export-pgn" disabled={busy} onClick={onExport} aria-label="Export PGN" title="Export PGN">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" /></svg>
      </button>
      <button type="button" disabled={busy} onClick={() => input.current.click()} aria-label="Import PGN" title="Import PGN">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4" /></svg>
      </button>
      <button type="button" id="delete-game" disabled={busy || id === null} onClick={onDelete} className="danger-button" aria-label="Delete game" title="Delete game">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7" /></svg>
      </button>
    </div>
  );
}
