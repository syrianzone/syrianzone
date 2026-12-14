import React, { useState } from 'react';
import { router } from '@inertiajs/react';
import { LoaderCircle, Search, Timer, Zap } from 'lucide-react';
import { chessApi, chessGamePath } from '@/Domain/chess/api';
import type { ChessGame, ChessPace } from '@/Domain/chess/types';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { nameOf, sideOf } from '../../_lib/chessOnline';
import { other } from '../../_lib/chess';
import { playChessSound } from '../../_lib/chessSounds';
import { actionClass } from './parts';

type Pace = Exclude<ChessPace, 'daily'>;

export const PACES = [
  { pace: 'blitz', label: 'خاطفة', hint: '5 دقائق + 3 ثوانٍ', icon: Zap },
  { pace: 'rapid', label: 'سريعة', hint: '10 دقائق + 5 ثوانٍ', icon: Timer },
] as const;

export function announceMatch(game: ChessGame, handle: string | null) {
  const side = sideOf(game, handle);
  playChessSound('joined');
  if (side) notify.message(`بدأت المباراة ضد ${nameOf(game, other(side))}. ${game.turn === side ? 'دورك!' : 'خصمك يبدأ.'}`);
}

/** The server takes an open seat or starts a timed search in one transaction. */
export default function Matchmaking({ handle, retry }: { handle: string; retry?: Pace }) {
  const [busy, setBusy] = useState<Pace | null>(null);
  const search = async (pace: Pace) => {
    if (busy) return;
    setBusy(pace);
    try {
      const match = await chessApi.create(pace);
      router.visit(chessGamePath(match.code), {
        onSuccess: ({ props }) => {
          // A rival can take the seat between the POST and the page visit.
          const game = props.game as ChessGame;
          if (game?.status === 'active') announceMatch(game, handle);
          else if (game?.status === 'waiting') playChessSound('start');
        },
        onFinish: () => setBusy(null),
      });
    } catch (error) {
      notify.error(apiErrorMessage(error, 'تعذّر البحث عن خصم.'));
      setBusy(null);
    }
  };

  if (retry) {
    return (
      <button type="button" className={actionClass('primary', 'chess-new')} disabled={busy !== null}
        onClick={() => void search(retry)}>
        <Search className="size-4" aria-hidden />
        {busy ? 'جارٍ البحث…' : 'البحث عن خصم جديد'}
      </button>
    );
  }
  return (
    <section className="rounded-xl bg-card p-4 sm:p-5" aria-labelledby="chess-find">
      <h2 id="chess-find" className="text-xl font-extrabold">العب الآن</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        اختر الوقت لنبحث تلقائياً عن خصم يلعب بالوقت نفسه. يتوقف البحث بعد 60 ثانية.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {PACES.map(({ pace, label, hint, icon: Icon }) => (
          <button key={pace} type="button" disabled={busy !== null} onClick={() => void search(pace)}
            className={actionClass('primary', 'chess-new flex-col py-4')}>
            {busy === pace ? <LoaderCircle className="size-7 motion-safe:animate-spin" aria-hidden /> : <Icon className="size-7" aria-hidden />}
            {busy === pace ? 'جارٍ البحث…' : label}
            <span className="text-xs font-semibold">{hint}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
