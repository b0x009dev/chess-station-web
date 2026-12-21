import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnalysisArrows, AnalysisPanel, EvaluationGauge } from './analysis.jsx';
import { Board, Piece } from './board.jsx';
import { DockWorkspace } from './dock-workspace.jsx';
import { EvaluationGraph, useGameEvaluation } from './evaluation-graph.jsx';
import { loadOpenings, openingNamesByPly } from './openings.js';
import { useAnalysis } from './use-analysis.js';

const stepButtons = [
  ['start', 'Start of game', '\uf049'],
  ['previous', 'Previous move', '\uf048'],
  ['next', 'Next move', '\uf051'],
  ['end', 'End of game', '\uf050'],
];

function MoveList({ history, active, busy, onStep }) {
  const list = useRef(null);
  const currentMove = useRef(null);
  useLayoutEffect(() => {
    const element = list.current;
    const row = currentMove.current?.parentElement;
    function revealMove() {
      if (active === 0) element.scrollTop = 0;
      if (!row) return;
      if (row.offsetTop < element.scrollTop) {
        element.scrollTop = row.offsetTop;
      } else if (row.offsetTop + row.offsetHeight > element.scrollTop + element.clientHeight) {
        element.scrollTop = row.offsetTop + row.offsetHeight - element.clientHeight;
      }
    }
    revealMove();
    const observer = new ResizeObserver(revealMove);
    observer.observe(element);
    return () => observer.disconnect();
  }, [active, history]);

  const rows = [];
  for (let index = 0; index < history.length; index += 2) {
    rows.push(
      <li key={index}>
        <span>{index / 2 + 1}</span>
        {history.slice(index, index + 2).map((move, offset) => {
          const ply = index + offset + 1;
          return <button key={ply} type="button" data-ply={ply} disabled={busy} aria-current={active === ply ? 'step' : undefined}
            ref={active === ply ? currentMove : undefined} onClick={() => onStep(ply)}>{move.san}</button>;
        })}
      </li>,
    );
  }
  return (
    <>
      <p id="moves-empty" className="moves-empty" hidden={history.length > 0}>No moves yet</p>
      <ol id="moves" className="moves" hidden={history.length === 0} ref={list}>{rows}</ol>
    </>
  );
}

function CapturedPieces({ history, ply, flipped }) {
  const captured = { w: {}, b: {} };
  for (const move of history.slice(0, ply)) {
    if (move.captured) {
      const pieces = captured[move.color === 'w' ? 'b' : 'w'];
      pieces[move.captured] = (pieces[move.captured] ?? 0) + 1;
    }
  }
  return (
    <div className="captured-material">
      {(flipped ? ['b', 'w'] : ['w', 'b']).map((color) => {
        const label = color === 'w' ? 'Captured by Black' : 'Captured by White';
        return (
          <div key={color} className="captured-side" data-color={color} role="group" aria-label={label} title={label}>
            <div className="captured-pieces">
              {[...'pnbrq'].map((type) => {
                const count = captured[color][type] ?? 0;
                return (
                  <div key={type} className="captured-entry" data-piece={type} aria-hidden={!count || undefined}>
                    {count > 0 && <Piece color={color} type={type} className="captured-piece" />}
                    <span className="captured-count">{count > 1 ? '×' + count : ''}</span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function OpeningPanel({ enabled, history, ply }) {
  const [book, setBook] = useState(null);
  const [error, setError] = useState(false);
  const opening = useRef(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    loadOpenings().then((index) => {
      if (active) { setBook(index); setError(false); }
    }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [enabled]);
  const names = useMemo(() => book ? openingNamesByPly(book, history) : [], [book, history]);
  const name = names[ply];
  useLayoutEffect(() => { opening.current.scrollTop = 0; }, [name, error]);
  return (
    <section className="opening-panel" aria-label="Opening recognition" ref={opening}>
      <div id="opening-body" className="opening-body" hidden={!enabled}>
        <p id="opening-name" className="opening-name">{name ?? (error ? 'Opening database unavailable' : '')}</p>
      </div>
    </section>
  );
}

export function EditorWorkspace({ board, position, history, ply, busy, onStep, onFlip, gamePanel, onWindowClosed, onWindowKey,
  engineEnabled, onEngineEnabled, settings, onSettings, openingEnabled, onOpeningEnabled }) {
  const analysis = useAnalysis(position, engineEnabled, settings);
  const graph = useGameEvaluation(history);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const { result, turn } = position;
  const status = result ? (result === '1/2-1/2' ? 'Stalemate' : 'Checkmate') : turn === 'w' ? 'White to move' : 'Black to move';
  const targets = { start: 0, previous: ply - 1, next: ply + 1, end: history.length };
  const headers = {
    board: { controls:
      <button type="button" id="flip-board" className="dock-icon" disabled={busy} onClick={onFlip}
        aria-label="Flip board" title="Flip board">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 20V4m-4 4 4-4 4 4m4-4v16m-4-4 4 4 4-4" /></svg>
      </button> },
    analysis: { toggle:
      <label className="panel-toggle" title="Enable analysis">
        <input id="engine-toggle" type="checkbox" aria-label="Analysis" aria-controls="analysis-body" checked={engineEnabled}
          onChange={(event) => {
            if (!event.target.checked) analysis.reset();
            onEngineEnabled(event.target.checked);
          }} />
      </label>,
      controls:
      <button id="engine-settings-button" className="dock-icon" type="button" aria-label="Engine settings" title="Engine settings"
        aria-expanded={settingsOpen} aria-controls="engine-settings" onClick={() => setSettingsOpen(!settingsOpen)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h4m4 0h8M4 12h10m4 0h2M4 18h2m4 0h10M8 3v6m6 0v6m-8 0v6" /></svg>
      </button>,
    },
    opening: { toggle: <label className="panel-toggle" title="Enable opening recognition">
      <input id="opening-toggle" type="checkbox" aria-label="Opening" aria-controls="opening-body" checked={openingEnabled}
        onChange={(event) => onOpeningEnabled(event.target.checked)} />
    </label> },
    graph: { controls:
      <button type="button" className={'dock-icon graph-run' + (graph.running ? ' is-running' : '')}
        aria-label={graph.running ? 'Stop analysis' : 'Analyze game'} title={graph.running ? 'Stop analysis' : 'Analyze game'}
        disabled={busy || !history.length} onClick={graph.running ? graph.stop : graph.start}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          {graph.running ? <rect x="3.5" y="3.5" width="13" height="13" rx="1" /> : <path d="M4 2 18 10 4 18Z" />}
        </svg>
      </button> },
  };

  const panels = {
    game: gamePanel,
    board: (
      <Board {...board}
        gauge={<EvaluationGauge enabled={engineEnabled} analysis={analysis} result={result} flipped={board.flipped} />}
        arrows={<AnalysisArrows enabled={engineEnabled} analysis={analysis} flipped={board.flipped} />} />
    ),
    analysis: <AnalysisPanel enabled={engineEnabled} position={position} analysis={analysis}
      settings={settings} onSettings={onSettings} settingsOpen={settingsOpen}
      expanded={expanded} setExpanded={setExpanded} />,
    opening: <OpeningPanel enabled={openingEnabled} history={history} ply={ply} />,
    captures: <CapturedPieces history={history} ply={ply} flipped={board.flipped} />,
    graph: <EvaluationGraph history={history} ply={ply} busy={busy} onStep={onStep} graph={graph} />,
    moves: (
      <section className="panel moves-panel" aria-label="Move list">
        <p id="turn" className="turn">{status}</p>
        <div className="history-controls" role="group" aria-label="Move navigation">
          {stepButtons.map(([name, label, icon], index) => (
            <button key={name} type="button" data-step={name} title={label} aria-label={label}
              disabled={busy || (index < 2 ? ply === 0 : ply === history.length)} onClick={() => onStep(targets[name])}>
              <span aria-hidden="true">{icon}</span>
            </button>
          ))}
        </div>
        <MoveList history={history} active={ply} busy={busy} onStep={onStep} />
      </section>
    ),
  };
  return <DockWorkspace panels={panels} headers={headers} locked={busy} onWindowClosed={onWindowClosed} onWindowKey={onWindowKey} />;
}
