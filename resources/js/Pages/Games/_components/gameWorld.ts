import { createContext, useContext } from 'react';

/**
 * The colour classes of the game being played (`GameShell`'s skin). A dialog
 * opens outside the page's own element, so it reads them here and wears them.
 */
export const GameWorld = createContext('');

export const useGameWorld = (): string => useContext(GameWorld);
