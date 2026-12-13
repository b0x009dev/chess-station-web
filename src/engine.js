const engineUrl = import.meta.env.BASE_URL + 'engine/stockfish-19-lite-single.js';
const variation = /^info depth (\d+)\b.*\bmultipv (\d+) score (cp|mate) (-?\d+) .*?\bpv ([a-h][1-8][a-h][1-8][qrbn]?(?: [a-h][1-8][a-h][1-8][qrbn]?)*)/;

export function createEngine({ onLine, onFinish, onError }) {
  const worker = new Worker(engineUrl);
  const listeners = new AbortController();
  const { signal } = listeners;
  let ready = false;
  let requested = null;
  let active = null;
  let stopping = false;
  let hash;
  let variants;

  const timeout = setTimeout(fail, 15000);

  function send(command) {
    worker.postMessage(command);
  }

  function close() {
    clearTimeout(timeout);
    listeners.abort();
    worker.terminate();
  }

  function fail() {
    close();
    onError();
  }

  function updateSearch() {
    if (!ready) {
      return;
    }
    if (active) {
      if (requested !== active && !stopping) {
        stopping = true;
        send('stop');
      }
      return;
    }
    if (!requested) {
      return;
    }

    active = requested;
    if (active.hash !== hash) {
      hash = active.hash;
      send('setoption name Hash value ' + hash);
    }
    if (active.variants !== variants) {
      variants = active.variants;
      send('setoption name MultiPV value ' + variants);
    }
    send(active.position);
    send(active.infinite ? 'go infinite' : 'go movetime ' + active.time);
  }

  function receive(line) {
    if (line === 'uciok') {
      send('isready');
    } else if (line === 'readyok') {
      clearTimeout(timeout);
      ready = true;
      updateSearch();
    } else if (line.startsWith('bestmove ')) {
      const finished = active === requested ? active : null;
      active = null;
      stopping = false;
      if (finished) {
        requested = null;
        onFinish(finished);
      }
      updateSearch();
    } else if (active && active === requested) {
      const match = variation.exec(line);
      if (match && !/\b(?:upperbound|lowerbound)\b/.test(line)) {
        const [, depth, rank, kind, value, moves] = match;
        onLine({ depth: Number(depth), rank: Number(rank), kind, value: Number(value), moves: moves.split(' ') }, active);
      }
    }
  }

  worker.addEventListener('message', ({ data }) => {
    for (const line of String(data).split('\n')) {
      receive(line.trim());
    }
  }, { signal });
  worker.addEventListener('error', fail, { signal });
  worker.addEventListener('messageerror', fail, { signal });
  try {
    send('uci');
  } catch (error) {
    close();
    throw error;
  }

  return {
    search(request) {
      requested = request;
      updateSearch();
    },
    close,
  };
}
