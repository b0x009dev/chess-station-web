import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnalysisArrows, AnalysisPanel, EvaluationGauge } from './analysis.jsx';
import { Board } from './board.jsx';
import { loadOpenings, openingNamesByPly } from './openings.js';
import { useAnalysis } from './use-analysis.js';

const stepButtons = [
  ['start', 'В начало партии', '\uf049'],
  ['previous', 'Предыдущий ход', '\uf048'],
  ['next', 'Следующий ход', '\uf051'],
  ['end', 'В конец партии', '\uf050'],
];

function MoveList({ history, active, onStep }) {
  const list = useRef(null);
  const currentMove = useRef(null);
  useLayoutEffect(() => {
    const element = list.current;
    const row = currentMove.current?.parentElement;
    if (active === 0) element.scrollTop = 0;
    if (!row) return;
    if (row.offsetTop < element.scrollTop) {
      element.scrollTop = row.offsetTop;
    } else if (row.offsetTop + row.offsetHeight > element.scrollTop + element.clientHeight) {
      element.scrollTop = row.offsetTop + row.offsetHeight - element.clientHeight;
    }
  }, [active, history]);

  const rows = [];
  for (let index = 0; index < history.length; index += 2) {
    rows.push(
      <li key={index}>
        <span>{index / 2 + 1}</span>
        {history.slice(index, index + 2).map((move, offset) => {
          const ply = index + offset + 1;
          return <button key={ply} type="button" data-ply={ply} aria-current={active === ply ? 'step' : undefined}
            ref={active === ply ? currentMove : undefined} onClick={() => onStep(ply)}>{move.san}</button>;
        })}
      </li>,
    );
  }
  return (
    <>
      <p id="moves-empty" className="moves-empty" hidden={history.length > 0}>Ходов пока нет</p>
      <ol id="moves" className="moves" hidden={history.length === 0} ref={list}>{rows}</ol>
    </>
  );
}

function OpeningPanel({ enabled, onEnabled, history, ply }) {
  const [book, setBook] = useState(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const opening = useRef(null);
  useEffect(() => {
    let active = true;
    loadOpenings().then((index) => { if (active) setBook(index); }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [retry]);
  const names = useMemo(() => book ? openingNamesByPly(book, history) : [], [book, history]);
  const name = names[ply];
  useLayoutEffect(() => { opening.current.scrollTop = 0; }, [name, error]);
  return (
    <section className="opening-panel" aria-labelledby="opening-title">
      <div className="panel-toggle-header">
        <label className="panel-toggle">
          <input id="opening-toggle" type="checkbox" aria-controls="opening-body" checked={enabled} onChange={(event) => {
            if (event.target.checked && error) { setError(false); setRetry(retry + 1); }
            onEnabled(event.target.checked);
          }} />
          <span id="opening-title">Дебютный вариант</span>
        </label>
      </div>
      <div id="opening-body" className="opening-body" hidden={!enabled}>
        <p id="opening-name" className="opening-name" lang={name ? 'en' : 'ru'} ref={opening}>{name ?? (error ? 'Справочник недоступен' : '')}</p>
      </div>
    </section>
  );
}

export function EditorWorkspace({ board, position, history, ply, busy, onStep,
  engineEnabled, onEngineEnabled, settings, onSettings, openingEnabled, onOpeningEnabled }) {
  const analysis = useAnalysis(position, engineEnabled, settings);
  const { result, turn } = position;
  const status = result ? (result === '1/2-1/2' ? 'Пат' : 'Мат') : turn === 'w' ? 'Ход белых' : 'Ход чёрных';
  const targets = { start: 0, previous: ply - 1, next: ply + 1, end: history.length };

  return (
    <>
      <Board {...board}
        gauge={<EvaluationGauge enabled={engineEnabled} analysis={analysis} result={result} flipped={board.flipped} />}
        arrows={<AnalysisArrows enabled={engineEnabled} analysis={analysis} flipped={board.flipped} />} />
      <section className="panel moves-panel" aria-labelledby="moves-title">
        <AnalysisPanel enabled={engineEnabled} onEnabled={onEngineEnabled} position={position} analysis={analysis}
          settings={settings} onSettings={onSettings} />
        <OpeningPanel enabled={openingEnabled} onEnabled={onOpeningEnabled} history={history} ply={ply} />
        <div className="panel-heading moves-heading">
          <h2 id="moves-title">Ходы</h2><p id="turn" className="turn">{status}</p>
        </div>
        <div className="history-controls" role="group" aria-label="Навигация по ходам">
          {stepButtons.map(([name, label, icon], index) => (
            <button key={name} type="button" data-step={name} title={label} aria-label={label}
              disabled={busy || (index < 2 ? ply === 0 : ply === history.length)} onClick={() => onStep(targets[name])}>
              <span aria-hidden="true">{icon}</span>
            </button>
          ))}
        </div>
        <MoveList history={history} active={ply} onStep={onStep} />
      </section>
    </>
  );
}
