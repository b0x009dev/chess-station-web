import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { createEngine } from './engine.js';

const empty = [];

function notation(fen, moves) {
  const chess = new Chess(fen);
  const number = Number(fen.split(' ')[5]);
  const startsWithBlack = chess.turn() === 'b';
  return moves.slice(0, 14).map((uci, index) => {
    const { color, san } = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const turn = number + Math.floor((index + Number(startsWithBlack)) / 2);
    return color === 'w' ? turn + '. ' + san : (index ? san : turn + '… ' + san);
  }).join(' ');
}

function makeSearch(chess, command, settings, deep, isThreat = false) {
  return {
    fen: chess.fen(),
    turn: chess.turn(),
    position: command,
    threat: isThreat,
    time: settings.time,
    variants: Math.min(Number(settings.variations), chess.moves().length),
    hash: settings.memory,
    infinite: deep,
    depth: 0,
    lines: [],
  };
}

export function useAnalysis(position, enabled, settings) {
  const [threat, setThreat] = useState(false);
  const [intent, setIntent] = useState(null);
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const worker = useRef(null);
  const activeIntent = intent?.position === position && intent?.settings === settings ? intent : null;
  const query = useMemo(() => ({ position, settings, mode: activeIntent?.mode ?? 'normal', threat }),
    [position, settings, activeIntent, threat]);
  const readResult = useEffectEvent(() => result);

  useEffect(() => {
    if (!enabled) return;
    return () => {
      worker.current?.close();
      worker.current = null;
    };
  }, [enabled]);

  useEffect(() => {
    const { position, settings, mode, threat } = query;
    if (!enabled || failed || !position || position.result || mode === 'paused') {
      worker.current?.search(null);
      return;
    }

    let disposed = false;
    const previous = readResult();
    const samePosition = previous?.position === position && previous.settings === settings;
    let best = samePosition ? previous.best : empty;
    let replies = empty;
    let search = makeSearch(new Chess(position.fen), 'position startpos' + (position.moves ? ' moves ' + position.moves : ''),
      settings, mode === 'deep');
    let analyzingThreat = false;

    if (threat && !position.checked) {
      const chess = new Chess(position.fen);
      chess.move('--');
      const reply = makeSearch(chess, 'position fen ' + chess.fen(), settings, mode === 'deep', true);
      analyzingThreat = reply.variants > 0;
      if (analyzingThreat) {
        search = best.length ? reply : { ...search, time: 250, variants: 1, infinite: false, next: reply };
      }
    }

    function update(working) {
      if (disposed) return;
      const currentBest = best;
      const currentReplies = replies;
      const lines = analyzingThreat ? currentReplies : currentBest;
      setResult((current) => {
        const keepLines = working && !lines.length;
        return {
          query, position, settings, working, best: currentBest, replies: currentReplies, analyzingThreat,
          shown: keepLines ? current?.shown ?? empty : lines,
          shownThreat: keepLines ? current?.shownThreat ?? false : analyzingThreat,
          gaugeLine: currentBest[0] ?? current?.gaugeLine,
        };
      });
    }

    function publish(request) {
      const current = request.threat ? replies : best;
      if (!request.lines[0] || current[0]?.depth > request.depth) return;
      const next = request.lines.filter(Boolean);
      if (request.threat) replies = next;
      else best = next;
      update(true);
    }

    function connect(request) {
      request.receive = (line) => {
        if (disposed || line.depth < request.depth || line.rank > request.variants) return;
        if (line.depth !== request.depth) {
          request.depth = line.depth;
          request.lines = [];
        }
        try {
          request.lines[line.rank - 1] = {
            ...line,
            value: line.value * (request.turn === 'w' ? 1 : -1),
            notation: notation(request.fen, line.moves),
          };
        } catch {
          return;
        }
        if (request.lines.filter(Boolean).length === request.variants) {
          request.published = true;
          publish(request);
        }
      };
      request.finish = () => {
        if (disposed) return;
        if (!request.published) publish(request);
        if (request.next) {
          worker.current.search(connect(request.next));
          return;
        }
        update(false);
      };
      return request;
    }

    try {
      if (!worker.current) {
        worker.current = createEngine({
          onLine: (line, request) => request.receive(line),
          onFinish: (request) => request.finish(),
          onError() {
            worker.current = null;
            setFailed(true);
          },
        });
      }
      update(true);
      worker.current.search(connect(search));
    } catch {
      worker.current?.close();
      worker.current = null;
      setFailed(true);
    }

    return () => { disposed = true; };
  }, [query, enabled, failed]);

  function toggleThreat() {
    setIntent(null);
    setThreat(!threat);
  }

  function toggleDeep() {
    setIntent({ position, settings, mode: deep ? 'paused' : 'deep' });
  }

  function reset() {
    setThreat(false);
    setIntent(null);
    setResult(null);
    setFailed(false);
  }

  const current = result?.query === query;
  const currentPosition = result?.position === position;
  const mode = query.mode;
  const terminal = Boolean(position?.result);
  const deep = !failed && mode === 'deep' && (!current || result.working);
  const showLines = !failed && !terminal;
  return {
    toggleThreat, toggleDeep, reset, threat, deep,
    failed,
    paused: mode === 'paused',
    analyzingThreat: showLines && currentPosition && result.analyzingThreat,
    shown: showLines ? result?.shown ?? empty : empty,
    shownThreat: showLines && (result?.shownThreat ?? false),
    bestMove: showLines && currentPosition ? result.best[0]?.moves[0] : undefined,
    threatMove: showLines && currentPosition ? result.replies[0]?.moves[0] : undefined,
    gaugeLine: failed ? undefined : result?.gaugeLine,
    working: Boolean(position && !terminal && !failed && mode !== 'paused' && (!current || result.working)),
  };
}
