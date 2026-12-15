import { Contrast, Crown, Grid3X3, Snowflake } from 'lucide-react';
import type { ClubGame } from './rooms';

const symbols = {
  chess: Crown,
  gomoku: Grid3X3,
  othello: Contrast,
  freeze: Snowflake,
};

export function GameMini({ game }: { game: ClubGame }) {
  const Icon = symbols[game];
  return <Icon size={21} strokeWidth={1.6} aria-hidden="true" focusable="false" />;
}
