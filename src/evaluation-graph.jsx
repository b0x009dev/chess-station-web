import { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import { createEngine } from './engine.js';

const empty = [];
const searchTime = 150;

export function useGameEvaluation(history) {
  const [run, setRun] = useState(null);
  const [record, setRecord] = useState(null);
  const running = run?.history === history;
  const scores = record?.history === history ? record.scores : empty;

  useEffect(() => {
    if (!running) return;
    let disposed = false;
    let worker;
    let ply = 0;
    let line;
    const scores = [];
    const moves = history.map((move) => move.from + move.to + (move.promotion ?? ''));

    function finish(score) {
      if (disposed) return;
      scores.push(score);
      setRecord({ history, scores: [...scores] });
      ply++;
      if (ply > history.length) setRun(null);
      else search();
    }

    function search() {
      if (disposed) return;
      const chess = new Chess(history[ply - 1]?.after);
      if (chess.isCheckmate() || chess.isStalemate()) {
        finish(chess.isStalemate() ? { kind: 'cp', value: 0 } :
          { kind: 'mate', value: chess.turn() === 'w' ? -1 : 1, terminal: true });
        return;
      }
      const side = chess.turn() === 'w' ? 1 : -1;
      line = null;
      worker.search({
        position: 'position startpos' + (ply ? ' moves ' + moves.slice(0, ply).join(' ') : ''),
        hash: 16, variants: 1, time: searchTime, infinite: false, side,
      });
    }

    function fail() {
      if (disposed) return;
      setRecord({ history, scores: [...scores], failed: true });
      setRun(null);
    }

    try {
      worker = createEngine({
        onLine(value, request) {
          if (!line || value.depth >= line.depth) {
            line = { depth: value.depth, kind: value.kind, value: value.value * request.side };
          }
        },
        onFinish() { finish(line); },
        onError: fail,
      });
      queueMicrotask(search);
    } catch {
      queueMicrotask(fail);
    }
    return () => {
      disposed = true;
      worker?.close();
    };
  }, [history, run, running]);

  return {
    scores,
    running,
    failed: record?.history === history && record.failed,
    start() {
      setRecord({ history, scores: [] });
      setRun({ history });
    },
    stop() { setRun(null); },
  };
}

function graphValue(score) {
  if (score.kind === 'mate') return Math.sign(score.value) * 1000;
  return Math.max(-1000, Math.min(1000, score.value));
}

export function EvaluationGraph({ history, ply, busy, onStep, graph }) {
  const count = history.length;
  const x = (index) => index / Math.max(1, count) * 1000;
  const y = (score) => 50 - graphValue(score) / 20;
  const path = graph.scores.map((score, index) => {
    if (!score) return '';
    const point = x(index) + ' ' + y(score);
    return graph.scores[index - 1] ? 'L' + point : 'M' + point + 'L' + point;
  }).join(' ');
  const current = graph.scores[ply];
  const label = current?.terminal ? '#' : current?.kind === 'mate' ? '#' + current.value :
    current ? (current.value > 0 ? '+' : '') + (current.value / 100).toFixed(1) : '–';

  return (
    <div className="game-evaluation">
      <div className="graph-content">
        <div className="graph-scale" aria-hidden="true"><span>+10</span><span>0</span><span>−10</span></div>
        <svg className="evaluation-chart" viewBox="0 0 1000 100" preserveAspectRatio="none"
          role="slider" aria-label="Game position" aria-valuemin={0} aria-valuemax={count} aria-valuenow={ply}
          aria-valuetext={(ply ? 'Move ' + Math.ceil(ply / 2) + ', ' + history[ply - 1].san : 'Starting position') + ', evaluation ' + label}
          aria-disabled={busy} tabIndex={busy ? -1 : 0}
          onClick={(event) => {
            if (busy) return;
            const rect = event.currentTarget.getBoundingClientRect();
            onStep(Math.max(0, Math.min(count, Math.round((event.clientX - rect.left) / rect.width * count))));
          }}
          onKeyDown={(event) => {
            if (busy || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            const target = { ArrowLeft: ply - 1, ArrowRight: ply + 1, Home: 0, End: count }[event.key];
            onStep(Math.max(0, Math.min(count, target)));
          }}>
          <line className="graph-zero" x1="0" x2="1000" y1="50" y2="50" vectorEffect="non-scaling-stroke" />
          <path className="graph-line" d={path} vectorEffect="non-scaling-stroke" />
          <line className="graph-cursor" x1={x(ply)} x2={x(ply)} y1="0" y2="100" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <div className="graph-footer">
        <span>{ply ? Math.ceil(ply / 2) + '. ' + history[ply - 1].san : 'Start'}</span>
        <span role="status">{graph.failed ? 'Engine unavailable' : graph.scores.length ? graph.scores.length + '/' + (count + 1) : ''}</span>
        <span>{label}</span>
      </div>
    </div>
  );
}
