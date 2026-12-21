import { useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PieceSetContext } from './themes.js';

const files = [...'abcdefgh'];
const pieceNames = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const sideNames = { w: 'White', b: 'Black' };
const arrowSteps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 };

function pieceLabel(color, type, square) {
  const piece = `${sideNames[color]} ${pieceNames[type]}`;
  return square ? `${piece} on ${square}` : piece;
}

export function Piece({ color, type, square, className = 'piece', style }) {
  const pieceSet = useContext(PieceSetContext);
  const name = color + type.toUpperCase();
  return <img className={className} style={style} src={import.meta.env.BASE_URL + 'pieces/' + pieceSet + '/' + name + '.svg'}
    alt={pieceLabel(color, type, square)} draggable={false} />;
}

export function Board({ position, flipped, selected, destinations, lastMove, checked, locked, side, onSelect, onDrop,
  onWheelStep, gauge, arrows, tabSquare, onTabSquare }) {
  const board = useRef(null);
  const pointer = useRef(null);
  const dragged = useRef(false);
  const [ghost, setGhost] = useState(null);
  const columns = flipped ? [...files].reverse() : files;
  const ranks = flipped ? [...position].reverse() : position;

  const drop = useEffectEvent((from, to, origin) => onDrop(from, to, origin));
  const wheel = useEffectEvent((event) => {
    if (locked || event.ctrlKey || !event.deltaY) return;
    event.preventDefault();
    onWheelStep(Math.sign(event.deltaY));
  });

  function cancelDrag() {
    if (!pointer.current) return;
    pointer.current = null;
    dragged.current = true;
    setGhost(null);
  }

  useLayoutEffect(cancelDrag, [lastMove, flipped, locked]);

  useEffect(() => {
    const element = board.current;
    const doc = element.ownerDocument;
    const view = doc.defaultView;
    const controller = new view.AbortController();
    const { signal } = controller;

    function move(event) {
      const current = pointer.current;
      if (event.pointerId !== current?.id) return;
      if (!current.size) {
        if (Math.hypot(event.clientX - current.x, event.clientY - current.y) < 6) return;
        current.size = current.button.querySelector('img')?.getBoundingClientRect().width;
        if (!current.size) {
          pointer.current = null;
          return;
        }
        element.setPointerCapture(event.pointerId);
      }
      setGhost({ ...current, x: event.clientX, y: event.clientY });
    }

    function finish(event) {
      const current = pointer.current;
      if (event.pointerId !== current?.id) return;
      if (!current.size) {
        pointer.current = null;
        return;
      }
      cancelDrag();
      const cell = doc.elementFromPoint(event.clientX, event.clientY)?.closest('[data-square]');
      if (cell && element.contains(cell)) drop(current.from, cell.dataset.square, doc);
    }

    view.addEventListener('pointermove', move, { signal });
    view.addEventListener('pointerup', finish, { signal });
    view.addEventListener('pointercancel', (event) => {
      if (event.pointerId === pointer.current?.id) cancelDrag();
    }, { signal });
    view.addEventListener('blur', cancelDrag, { signal });
    element.addEventListener('wheel', (event) => wheel(event), { passive: false, signal });
    return () => controller.abort();
  }, []);

  function keyDown(event) {
    const step = arrowSteps[event.key];
    if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    const cells = Array.from(board.current.children);
    const index = cells.indexOf(event.target);
    if (index < 0 || (step === -1 && index % 8 === 0) || (step === 1 && index % 8 === 7)) return;
    cells[index + step]?.focus({ preventScroll: true });
  }

  return (
    <div className="board-frame">
      <div className="board-coordinates board-ranks" aria-hidden="true">
        {ranks.map((_, row) => flipped ? row + 1 : 8 - row).map((rank) => <span key={rank}>{rank}</span>)}
      </div>
      <div className="board-surface">
        <div id="board" className="board" role="group" aria-label={`Chessboard, ${sideNames[flipped ? 'b' : 'w']} at the bottom`}
          ref={board} onKeyDown={keyDown}>
          {ranks.flatMap((rank, row) => (flipped ? [...rank].reverse() : rank).map((piece, column) => {
            const square = columns[column] + (flipped ? row + 1 : 8 - row);
            const classes = [
              'square',
              (row + column) % 2 === 0 ? 'square-light' : 'square-dark',
              square === selected && 'square-selected',
              destinations.includes(square) && 'square-destination',
              (square === lastMove?.from || square === lastMove?.to) && 'square-last',
              square === checked && 'square-check',
            ].filter(Boolean).join(' ');
            return (
              <button key={square} type="button" className={classes} data-square={square} disabled={locked}
                tabIndex={square === tabSquare ? 0 : -1} aria-label={piece ? pieceLabel(piece.color, piece.type, square) : square}
                onFocus={() => onTabSquare(square)}
                onClick={(event) => { if (!dragged.current || event.detail === 0) onSelect(square, event.currentTarget.ownerDocument); }}
                onPointerDown={(event) => {
                  if (!event.isPrimary || event.button !== 0) return;
                  dragged.current = false;
                  if (piece?.color === side) pointer.current = { id: event.pointerId, from: square, piece,
                    x: event.clientX, y: event.clientY, button: event.currentTarget };
                }}>
                {piece && <Piece color={piece.color} type={piece.type} square={square}
                  className={ghost?.from === square ? 'piece piece-dragged' : 'piece'} />}
              </button>
            );
          }))}
        </div>
        {arrows}
      </div>
      {gauge}
      <div className="board-coordinates board-files" aria-hidden="true">
        {columns.map((file) => <span key={file}>{file}</span>)}
      </div>
      {ghost && createPortal(<Piece color={ghost.piece.color} type={ghost.piece.type} square={ghost.from} className="drag-piece"
        style={{ width: ghost.size, left: ghost.x, top: ghost.y }} />, board.current.ownerDocument.body)}
    </div>
  );
}
