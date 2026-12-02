import { Chess } from 'chess.js';
import { createEngine } from './engine.js';

function evaluation(line) {
  if (line.kind === 'mate') {
    return '#' + line.value;
  }
  const pawns = Math.round(line.value / 10) / 10;
  return (pawns > 0 ? '+' : '') + pawns.toFixed(1);
}

function whiteShare(line) {
  const centipawns = line.kind === 'mate'
    ? Math.sign(line.value) * (21 - Math.min(10, Math.abs(line.value))) * 100
    : Math.max(-1000, Math.min(1000, line.value));
  return 100 / (1 + Math.exp(-0.00368208 * centipawns));
}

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

function drawArrow(path, uci, flipped) {
  if (!uci) {
    path.removeAttribute('d');
    return;
  }
  const square = (file, rank) => {
    const x = 'abcdefgh'.indexOf(file) + 0.5;
    const y = 8.5 - Number(rank);
    return flipped ? [8 - x, 8 - y] : [x, y];
  };
  const [x, y] = square(uci[0], uci[1]);
  const [endX, endY] = square(uci[2], uci[3]);
  const angle = Math.atan2(endY - y, endX - x) * 180 / Math.PI;
  const tip = Math.hypot(endX - x, endY - y) - 0.16;
  const neck = tip - 0.34;
  path.setAttribute('transform', 'translate(' + x + ' ' + y + ') rotate(' + angle + ')');
  path.setAttribute('d', 'M .12 -.075 H ' + neck + ' V -.22 L ' + tip + ' 0 L ' + neck + ' .22 V .075 H .12 Z');
}

export function createAnalysis(screen) {
  const toggle = screen.querySelector('#engine-toggle');
  const body = screen.querySelector('#analysis-body');
  const score = screen.querySelector('#engine-score');
  const status = screen.querySelector('#engine-status');
  const depth = screen.querySelector('#engine-depth');
  const threatButton = screen.querySelector('#engine-threat');
  const deeper = screen.querySelector('#engine-deeper');
  const searchIcon = screen.querySelector('#engine-search-icon');
  const settings = screen.querySelector('#engine-settings');
  const settingsButton = screen.querySelector('#engine-settings-button');
  const time = screen.querySelector('#engine-time');
  const count = screen.querySelector('#engine-variations');
  const memory = screen.querySelector('#engine-memory');
  const variations = screen.querySelector('#analysis-variants');
  const list = screen.querySelector('#engine-lines');
  const expand = screen.querySelector('#engine-expand');
  const gauge = screen.querySelector('#eval-gauge');
  const bestArrow = screen.querySelector('#best-arrow');
  const threatArrow = screen.querySelector('#threat-arrow');

  let position;
  let flipped = false;
  let engine;
  let threat = false;
  let mode = 'normal';
  let lines = [];
  let threatLines = [];
  let analyzingThreat = false;
  let shownLines = [];
  let shownThreat = false;
  let renderedLines;
  let working = false;
  let failed = false;

  function renderLines(currentLines) {
    if (renderedLines === currentLines) {
      return;
    }
    renderedLines = currentLines;
    const rows = currentLines.map((line) => {
      const row = document.createElement('li');
      const value = document.createElement('span');
      const moves = document.createElement('span');
      value.className = 'variation-evaluation';
      value.textContent = evaluation(line);
      moves.className = 'variation-moves';
      moves.textContent = line.notation;
      row.append(value, moves);
      return row;
    });
    list.replaceChildren(...rows);
  }

  function render() {
    const enabled = Boolean(position && toggle.checked);
    const currentLines = analyzingThreat ? threatLines : lines;
    const waiting = working && !currentLines[0];
    if (!waiting) {
      shownLines = currentLines;
      shownThreat = analyzingThreat;
    }
    const first = shownLines[0];
    const result = position?.result;
    body.hidden = !enabled;
    gauge.hidden = !enabled;
    gauge.classList.toggle('is-flipped', flipped);
    if (result) {
      gauge.style.setProperty('--white-share', { '1-0': '100%', '0-1': '0%', '1/2-1/2': '50%' }[result]);
    } else if (lines[0]) {
      gauge.style.setProperty('--white-share', whiteShare(lines[0]) + '%');
    }

    score.textContent = result ? (result === '1/2-1/2' ? '0.0' : '#') : first ? evaluation(first) : '–';
    score.classList.toggle('threat-score', shownThreat);
    score.setAttribute('aria-label', 'Оценка позиции ' + score.textContent);
    let statusText = 'Stockfish 19 Lite';
    if (failed) {
      statusText = 'Движок недоступен';
    } else if (result) {
      statusText = result === '1/2-1/2' ? 'Пат' : 'Мат';
    } else if (mode === 'paused') {
      statusText = 'Пауза';
    } else if (analyzingThreat) {
      statusText = position.turn === 'w' ? 'Угроза чёрных' : 'Угроза белых';
    } else if (threat && position?.checked) {
      statusText = 'Угроза недоступна при шахе';
    } else if (enabled && !working && !first) {
      statusText = 'Оценка недоступна';
    }
    if (status.textContent !== statusText) {
      status.textContent = statusText;
    }
    depth.textContent = first ? 'Глубина ' + first.depth : '';
    depth.hidden = !first;

    threatButton.disabled = failed || !position || position.checked || Boolean(result);
    threatButton.setAttribute('aria-pressed', String(threat));
    deeper.disabled = failed || !position || Boolean(result);
    const action = mode === 'deep' ? 'Приостановить анализ' : 'Анализировать глубже';
    deeper.setAttribute('aria-label', action);
    deeper.title = action;
    deeper.classList.toggle('is-active', mode === 'deep');
    searchIcon.setAttribute('d', mode === 'deep' ? 'M9 6v12m6-12v12' : 'M12 6v12M6 12h12');

    drawArrow(bestArrow, enabled && lines[0]?.moves[0], flipped);
    drawArrow(threatArrow, enabled && analyzingThreat && threatLines[0]?.moves[0], flipped);
    renderLines(shownLines);
  }

  function publish(search) {
    const current = search.threat ? threatLines : lines;
    if (!search.lines[0] || current[0]?.depth > search.depth) {
      return;
    }
    const next = search.lines.filter(Boolean);
    if (search.threat) {
      threatLines = next;
    } else {
      lines = next;
    }
    render();
  }

  function receiveLine(line, search) {
    if (line.depth < search.depth || line.rank > search.variants) {
      return;
    }
    if (line.depth !== search.depth) {
      search.depth = line.depth;
      search.lines = [];
    }
    try {
      search.lines[line.rank - 1] = {
        ...line,
        value: line.value * (search.turn === 'w' ? 1 : -1),
        notation: notation(search.fen, line.moves),
      };
    } catch {
      return;
    }
    if (search.lines.filter(Boolean).length === search.variants) {
      search.published = true;
      publish(search);
    }
  }

  function finish(search) {
    if (!search.published) {
      publish(search);
    }
    if (search.next) {
      engine.search(search.next);
      return;
    }
    working = false;
    if (mode === 'deep') {
      mode = 'normal';
    }
    render();
  }

  function createSearch(chess, command, isThreat = false) {
    return {
      fen: chess.fen(),
      turn: chess.turn(),
      position: command,
      threat: isThreat,
      time: time.value,
      variants: Math.min(Number(count.value), chess.moves().length),
      hash: memory.value,
      infinite: mode === 'deep',
      depth: 0,
      lines: [],
    };
  }

  function start() {
    analyzingThreat = false;
    if (!position || position.result || failed || !toggle.checked) {
      engine?.search(null);
      working = false;
      render();
      return;
    }

    const chess = new Chess(position.fen);
    const command = 'position startpos' + (position.moves ? ' moves ' + position.moves : '');
    let search = createSearch(chess, command);
    if (threat && !position.checked) {
      chess.move('--');
      const reply = createSearch(chess, 'position fen ' + chess.fen(), true);
      analyzingThreat = reply.variants > 0;
      if (analyzingThreat) {
        search = lines[0] ? reply : { ...search, time: 250, variants: 1, infinite: false, next: reply };
      }
    }

    try {
      engine ??= createEngine({
        onLine: receiveLine,
        onFinish: finish,
        onError() {
          engine = undefined;
          working = false;
          failed = true;
          render();
        },
      });
      working = true;
      engine.search(search);
    } catch {
      working = false;
      failed = true;
    }
    render();
  }

  function resetPosition() {
    mode = 'normal';
    lines = [];
    threatLines = [];
  }

  function stop() {
    engine?.close();
    engine = undefined;
    working = false;
    failed = false;
    threat = false;
    analyzingThreat = false;
    resetPosition();
    gauge.style.removeProperty('--white-share');
  }

  function setSettings(open) {
    settings.hidden = !open;
    settingsButton.setAttribute('aria-expanded', String(open));
  }

  function setExpanded(open) {
    variations.classList.toggle('is-expanded', open);
    expand.setAttribute('aria-expanded', String(open));
    const label = open ? 'Свернуть варианты' : 'Развернуть варианты';
    expand.setAttribute('aria-label', label);
    expand.title = label;
  }

  toggle.addEventListener('change', () => {
    if (toggle.checked) {
      start();
    } else {
      stop();
      render();
    }
  });

  threatButton.addEventListener('click', () => {
    threat = !threat;
    mode = 'normal';
    threatLines = [];
    start();
  });

  deeper.addEventListener('click', () => {
    if (mode === 'deep') {
      mode = 'paused';
      working = false;
      engine?.search(null);
      render();
    } else {
      mode = 'deep';
      start();
    }
  });

  settings.addEventListener('change', () => {
    variations.style.setProperty('--variation-count', count.value);
    lines = [];
    threatLines = [];
    mode = 'normal';
    start();
  });

  settingsButton.addEventListener('click', () => setSettings(settings.hidden));
  expand.addEventListener('click', () => setExpanded(expand.getAttribute('aria-expanded') === 'false'));

  return {
    setPosition(next) {
      if (position?.fen === next.fen && position.moves === next.moves) {
        return;
      }
      position = next;
      resetPosition();
      start();
    },
    setFlipped(value) {
      flipped = value;
      render();
    },
    close() {
      position = undefined;
      flipped = false;
      stop();
      setSettings(false);
      setExpanded(true);
      render();
    },
  };
}
