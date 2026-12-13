const sounds = { move: [], capture: [] };

export function playMoveSound(move) {
  const name = move.captured ? 'capture' : 'move';
  const pool = sounds[name];
  let sound = pool.find((audio) => audio.paused || audio.ended);
  if (!sound) {
    sound = new Audio(import.meta.env.BASE_URL + 'sounds/' + name + '.wav');
    pool.push(sound);
  }
  sound.currentTime = 0;
  sound.play().catch(() => {});
}

export function pauseMoveSounds() {
  for (const sound of [...sounds.move, ...sounds.capture]) sound.pause();
}
