import React, { useEffect, useState } from 'react';
import { Flag, Handshake, Trophy } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/Components/ui/dialog';
import { COLOUR_NAME, type Colour } from '../../_lib/chess';
import { playChessSound } from '../../_lib/chessSounds';
import { actionClass, Delta, SideMark } from './parts';

interface Props {
  winner: Colour | null;
  me: Colour | null;
  reason: string;
  seats: Record<Colour, { name: string; elo?: number; delta?: number | null }>;
  action: React.ReactNode;
}

/** Mounted only on a live result. Closing it leaves the final position and
 * the complete move list available for review. */
export default function ResultDialog({ winner, me, reason, seats, action }: Props) {
  const [open, setOpen] = useState(true);
  const outcome = !winner ? 'draw' : me && winner !== me ? 'loss' : 'win';
  const Icon = outcome === 'draw' ? Handshake : outcome === 'win' ? Trophy : Flag;
  const title = !winner ? 'تعادل' : !me ? `فاز ${COLOUR_NAME[winner]}` : winner === me ? 'فزت بالمباراة!' : 'خسرت المباراة';
  useEffect(() => { playChessSound(outcome); }, [outcome]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="chess-room gap-0 overflow-x-hidden rounded-2xl p-0 sm:max-w-sm">
        <div className="chess-result flex flex-col items-center gap-2 p-6 text-center" data-result={outcome}>
          <div className="chess-medal grid size-16 place-items-center rounded-full">
            <Icon className="size-9" aria-hidden />
          </div>
          <DialogTitle className="text-2xl font-extrabold">{title}</DialogTitle>
          <DialogDescription className="text-sm text-foreground">{reason}</DialogDescription>
        </div>
        <div className="space-y-4 p-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2" dir="ltr">
            {(['w', 'b'] as const).map((side) => {
              const seat = seats[side];
              return (
                <React.Fragment key={side}>
                  {side === 'b' && <strong className="text-xl tabular-nums">{!winner ? '½ – ½' : winner === 'w' ? '1 – 0' : '0 – 1'}</strong>}
                  <div className="flex min-w-0 flex-col items-center gap-1">
                    <SideMark side={side} className="size-9" />
                    <b dir="auto" className="max-w-full truncate text-sm">{seat.name}</b>
                    {seat.elo !== undefined && (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        Elo {seat.elo} {seat.delta != null && <Delta value={seat.delta} />}
                      </span>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
          <div className="grid gap-2">
            {action}
            <DialogClose className={actionClass('quiet')}>مراجعة المباراة</DialogClose>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
