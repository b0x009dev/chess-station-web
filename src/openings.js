const volumes = ['a', 'b', 'c', 'd', 'e'];
let indexPromise;

async function readVolume(volume) {
  const response = await fetch(`${import.meta.env.BASE_URL}openings/${volume}.tsv`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    throw new Error('Opening database unavailable');
  }
  return response.text();
}

function buildIndex(tables) {
  const names = new Map();
  let maxPly = 0;
  for (const table of tables) {
    const [header, ...rows] = table.trimEnd().split(/\r?\n/);
    if (header !== 'eco\tname\tpgn' || !rows.length) {
      throw new Error('Invalid opening database format');
    }

    for (const row of rows) {
      const [, name, pgn] = row.split('\t');
      if (!name || !pgn) {
        throw new Error('Invalid opening database entry');
      }
      const moves = pgn.replace(/\d+\.\s*/g, '').trim();
      names.set(moves, name);
      maxPly = Math.max(maxPly, moves.split(' ').length);
    }
  }
  return { names, maxPly };
}

export function loadOpenings() {
  indexPromise ??= Promise.all(volumes.map(readVolume)).then(buildIndex).catch((error) => {
    indexPromise = undefined;
    throw error;
  });
  return indexPromise;
}

export function openingNamesByPly(index, history) {
  const result = [''];
  const prefix = [];
  let name = '';
  for (const move of history) {
    if (prefix.length < index.maxPly) {
      prefix.push(move.san);
      name = index.names.get(prefix.join(' ')) ?? name;
    }
    result.push(name);
  }
  return result;
}
