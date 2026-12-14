import type { ReactNode } from 'react';
import { useChessEdition, type CommentaryProps } from './edition';
import MoveList from './MoveList';

type Props = CommentaryProps & {
  children: ReactNode;
  hint: string;
  online?: boolean;
  /** Online play can already show a pending move while commentary waits for confirmation. */
  shown?: CommentaryProps['history'];
};

export default function ChessTable({ children, hint, online, shown, ...state }: Props) {
  const { Commentary } = useChessEdition();
  const moves = !state.lobby && (
    <>
      <MoveList sans={(shown ?? state.history).map((move) => move.san)} />
      <p className="text-center text-xs text-muted-foreground">{hint}</p>
    </>
  );

  if (!Commentary) {
    return (
      <div className={`mx-auto flex w-full max-w-[36rem] flex-col ${online ? 'gap-3' : 'gap-4'}`}>
        {children}
        {moves}
      </div>
    );
  }

  return (
    <div className="chess-desk">
      <Commentary {...state} />
      <div className="chess-play">{children}</div>
      {moves}
    </div>
  );
}
