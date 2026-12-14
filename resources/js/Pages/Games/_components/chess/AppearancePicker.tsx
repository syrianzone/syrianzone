import { Palette } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from '@/Components/ui/dialog';
import { BOARDS, DEFAULT_APPEARANCE, PIECES, type ChessAppearance } from '../../_lib/chessAppearance';
import HeaderButton from '../HeaderButton';
import HeaderPortal from '../HeaderPortal';
import ChessPiece from './ChessPiece';

const ranks = ['b', 'w'] as const;
const samples = ['r', 'n', 'b', 'q', 'k', 'p'] as const;
const option = 'flex min-w-0 flex-col items-center gap-1 rounded-xl border-2 border-transparent p-1 text-xs font-semibold hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring';

export default function AppearancePicker({ value, onChange }: {
  value: ChessAppearance;
  onChange: (value: ChessAppearance) => void;
}) {
  return (
    <HeaderPortal>
      <Dialog>
        <DialogTrigger asChild>
          <HeaderButton icon={Palette} title="مظهر الرقعة والقطع">
            <span className="max-[400px]:sr-only">المظهر</span>
          </HeaderButton>
        </DialogTrigger>
        <DialogContent dir="rtl" className="chess-room gap-4 p-4 sm:p-6">
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle>مظهر الرقعة والقطع</DialogTitle>
            <DialogDescription>تظهر التغييرات فوراً وتُحفظ على هذا الجهاز.</DialogDescription>
          </DialogHeader>

          <div aria-hidden dir="ltr" data-chess-board={value.board} className="grid grid-cols-6 overflow-hidden rounded-xl">
            {ranks.map((colour, row) => samples.map((type, col) => (
              <span
                key={colour + type}
                className={`block aspect-square p-[6%] ${(row + col) % 2 ? 'sz-chess-sq--dark' : 'sz-chess-sq--light'}`}
              >
                <ChessPiece type={type} colour={colour} set={value.pieces} />
              </span>
            )))}
          </div>

          <fieldset>
            <legend className="mb-1 text-sm font-bold">لون الرقعة</legend>
            <div className="grid grid-cols-5 gap-1">
              {BOARDS.map(([id, name]) => (
                <button key={id} type="button" className={option} aria-pressed={value.board === id}
                  onClick={() => onChange({ ...value, board: id })}>
                  <span data-chess-board={id} aria-hidden dir="ltr" className="grid aspect-square w-full max-w-12 grid-cols-2 overflow-hidden rounded-md">
                    <span className="sz-chess-sq--light" /><span className="sz-chess-sq--dark" />
                    <span className="sz-chess-sq--dark" /><span className="sz-chess-sq--light" />
                  </span>
                  {name}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1 text-sm font-bold">شكل القطع</legend>
            <div className="grid grid-cols-4 gap-1">
              {PIECES.map(([id, name]) => (
                <button key={id} type="button" className={option} aria-pressed={value.pieces === id}
                  onClick={() => onChange({ ...value, pieces: id })}>
                  <span aria-hidden data-chess-board={value.board} className="grid w-full max-w-20 grid-cols-2 overflow-hidden rounded-md">
                    {ranks.map((colour) => (
                      <span key={colour} className={`aspect-square ${colour === 'b' ? 'sz-chess-sq--light' : 'sz-chess-sq--dark'}`}>
                        <ChessPiece type="n" colour={colour} set={id} />
                      </span>
                    ))}
                  </span>
                  {name}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="flex items-center justify-between gap-2">
            <Button type="button" variant="ghost" onClick={() => onChange(DEFAULT_APPEARANCE)}>استعادة الافتراضي</Button>
            <DialogClose asChild><Button type="button">تم</Button></DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </HeaderPortal>
  );
}
