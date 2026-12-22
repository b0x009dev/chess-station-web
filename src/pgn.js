import { Chess } from 'chess.js';

const defaultTags = {
  Event: '?',
  Site: '?',
  Date: '????.??.??',
  Round: '?',
  White: '?',
  Black: '?',
  Result: '*',
};
export const editableTags = ['White', 'Black', 'Event', 'Date', 'Result'];

export function terminalResult(chess) {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? '0-1' : '1-0';
  return chess.isStalemate() ? '1/2-1/2' : null;
}

function validateTerminalResult(chess, result) {
  const expected = terminalResult(chess);
  if (expected && result && expected !== result) {
    const error = new Error('The game result must be ' + expected + ' after checkmate or stalemate.');
    error.field = 'Result';
    throw error;
  }
  return expected;
}

const results = ['1-0', '0-1', '1/2-1/2', '*'];
const tagPattern = /^\[[ \t]*([A-Za-z]+)[ \t]+"([^"\\\p{Cc}]+)"[ \t]*\](?=$|\s|\[)/u;
const datePattern = /^(?:[0-9]{4}|\?{4})\.(?:[0-9]{2}|\?{2})\.(?:[0-9]{2}|\?{2})$/;
const earliestYear = 1400;
const maxPgnBytes = 128 * 1024;

function pgnDateError(value, checkCalendar) {
  if (!datePattern.test(value)) return 'Use YYYY.MM.DD for the game date.';
  if (!checkCalendar) return '';

  const [yearText, monthText, dayText] = value.split('.');
  const year = yearText === '????' ? null : Number(yearText);
  const month = monthText === '??' ? null : Number(monthText);
  const day = dayText === '??' ? null : Number(dayText);
  const currentYear = new Date().getUTCFullYear();

  if (year !== null && (year < earliestYear || year > currentYear)) {
    return `Enter a year from ${earliestYear} to ${currentYear}, or ???? if unknown.`;
  }
  if (month !== null && (month < 1 || month > 12)) return 'Enter a month from 01 to 12, or ?? if unknown.';

  const lastDay = month === null ? 31 : new Date(Date.UTC(year ?? 2000, month, 0)).getUTCDate();
  if (day !== null && (day < 1 || day > lastDay)) return 'Enter a valid day for this month, or ?? if unknown.';

  return '';
}

function validateSize(bytes, limit = maxPgnBytes) {
  if (bytes > limit) {
    throw new Error('PGN exceeds the 128 KiB size limit.');
  }
}

function validateTag(name, value, checkCalendar = false) {
  let message = '';
  if (!value.trim() || !value.isWellFormed() || /["\\\p{Cc}]/u.test(value)) {
    message = 'Enter a non-empty value without quotes, backslashes, or control characters.';
  } else if (name === 'Date') {
    message = pgnDateError(value, checkCalendar);
  } else if (name === 'Result' && !results.includes(value)) {
    message = 'Select a valid game result.';
  } else if (['White', 'Black', 'Event'].includes(name) && Array.from(value).length > 255) {
    message = 'Use 255 characters or fewer.';
  }
  if (message) {
    const error = new Error(`${name} tag: ${message}`);
    error.field = name;
    throw error;
  }
}

export function readPgnHeaders(pgn) {
  if (!pgn.trim() || pgn.startsWith('\uFEFF') || pgn.includes('\0') || !pgn.isWellFormed()) {
    throw new Error('The PGN is empty or contains invalid characters.');
  }
  validateSize(new TextEncoder().encode(pgn).length);

  const tags = new Map();
  let moves = pgn.trimStart();
  while (moves.startsWith('[')) {
    const match = tagPattern.exec(moves);
    if (!match) {
      throw new Error('The PGN contains a malformed header tag.');
    }
    const [header, name, value] = match;
    if (tags.has(name)) {
      throw new Error(`The PGN contains more than one ${name} tag.`);
    }
    validateTag(name, value);
    tags.set(name, value);
    moves = moves.slice(header.length).trimStart();
  }
  return { tags, moves };
}

export function readPgn(pgn) {
  const { tags, moves } = readPgnHeaders(pgn);
  if ((tags.has('SetUp') && tags.get('SetUp') !== '0') || tags.has('FEN') ||
      (tags.has('Variant') && tags.get('Variant') !== 'Standard')) {
    throw new Error('Only standard chess games from the initial position can be edited.');
  }
  if (/[{}();!?$%[\]]|--/.test(moves)) {
    throw new Error('Use a single main line without comments, variations, or annotations.');
  }
  const marker = moves.trimEnd().match(/(1\/2-1\/2|1-0|0-1|\*)$/)?.[1];
  const result = tags.get('Result');
  if (result && marker && result !== marker) {
    throw new Error('The Result tag does not match the result at the end of the moves.');
  }

  const chess = new Chess();
  try {
    chess.loadPgn(moves, { strict: true });
  } catch {
    throw new Error('The PGN contains invalid move notation or an illegal move.');
  }
  const outcome = validateTerminalResult(chess, result ?? marker);
  tags.set('Result', result ?? marker ?? outcome ?? '*');
  return { tags, history: chess.history({ verbose: true }) };
}

export async function readPgnFile(file) {
  validateSize(file.size, maxPgnBytes + 3);
  let pgn;
  try {
    pgn = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error('Could not read the file as UTF-8 PGN.');
  }
  const game = readPgn(pgn);
  validateTag('Date', game.tags.get('Date') ?? defaultTags.Date, true);
  return { ...game, source: pgn };
}

export function gameFields(tags) {
  return Object.fromEntries(editableTags.map((name) => [name, tags.get(name) ?? defaultTags[name]]));
}

export function writePgn(tags, history, fields) {
  const headers = new Map(Object.entries(defaultTags));
  for (const [name, value] of tags) {
    headers.set(name, value);
  }
  for (const name of editableTags) {
    const value = fields[name];
    const tag = value.trim() ? value : defaultTags[name];
    validateTag(name, tag, true);
    headers.set(name, tag);
  }
  validateTerminalResult(new Chess(history.at(-1)?.after), headers.get('Result'));

  const tokens = history.flatMap((move, index) => {
    return index % 2 === 0 ? [`${index / 2 + 1}.`, move.san] : [move.san];
  });
  tokens.push(headers.get('Result'));

  const lines = [];
  let line = '';
  for (const token of tokens) {
    if (line.length + token.length + 1 > 80) {
      lines.push(line);
      line = '';
    }
    line = line ? `${line} ${token}` : token;
  }
  lines.push(line);

  const header = Array.from(headers, ([name, value]) => `[${name} "${value}"]`).join('\n');
  const pgn = `${header}\n\n${lines.join('\n')}\n`;
  validateSize(new TextEncoder().encode(pgn).length);
  return pgn;
}
