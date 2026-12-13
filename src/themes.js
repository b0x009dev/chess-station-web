import { createContext } from 'react';

export const themeStorageKey = 'chess-station-theme';

const defaultTheme = { id: 'deep-patina', label: 'Deep Patina', pieceSet: 'staunty' };

export const themes = [
  defaultTheme,
  { id: 'classic', label: 'Классическая', pieceSet: 'staunty' },
];

export function getTheme(id) {
  return themes.find((theme) => theme.id === id) ?? defaultTheme;
}

export const PieceSetContext = createContext(defaultTheme.pieceSet);
