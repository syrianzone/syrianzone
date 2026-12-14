import { useEffect, useRef, useState } from 'react';
import type { PieceSymbol } from 'chess.js';
import { ChevronLeft, ChevronRight, ScrollText, Volume2, VolumeX } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/Components/ui/dialog';
import { notify } from '@/Lib/notify';
import ChessPiece from '../../_components/chess/ChessPiece';
import type { CommentaryProps } from '../../_components/chess/edition';
import { PIECE_NAME } from '../../_lib/chess';
import { bulletin } from './bulletins';
import Album from './Album';

const cabinet: [PieceSymbol, string, string][] = [
  ['k', 'الجولاني', 'أحمد الشرع بالبدلة البيج. عنده 8 ألقاب وبيمشي خانة وحدة.'],
  ['q', 'أسعد الشيباني', 'وزير الخارجية. بين كل نقلتين بيجمع أميال سفر أكتر من باقي الحكومة.'],
  ['r', 'أنس خطّاب', 'الداخلية ماسكة القلعتين. المفاتيح مع أنس، والأبواب عند الجولاني.'],
  ['n', 'مرهف أبو قصرة', 'استلم الخيل. لسه عم يحاول يقنع الفريزيان يمشي دغري.'],
  ['b', 'مظهر الويس', 'راجع القانون من أوله لآخره. ما لقى مادة بتسمح للفيل يغيّر لونه.'],
  ['p', 'موظّف تحت التجربة', 'بيروح عالدوام مشي، وبيحلم يرجع وزير.'],
];

function Cabinet() {
  return (
    <Dialog>
      <DialogTrigger className="flex items-center gap-1.5">
        <ScrollText size={16} aria-hidden /> التشكيلة
      </DialogTrigger>
      <DialogContent dir="rtl" className="max-h-[88dvh] overflow-y-auto">
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle>التشكيلة الوزارية للرقعة</DialogTitle>
          <DialogDescription>توزيع الحقائب والتعليقات من وحي الخيال. القوانين هي قوانين الشطرنج العادي.</DialogDescription>
        </DialogHeader>
        <ul className="divide-y divide-border">
          {cabinet.map(([type, name, text]) => (
            <li key={type} className="flex items-center gap-3 py-2.5">
              <span className="block size-14 shrink-0 rounded-lg bg-muted p-1"><ChessPiece type={type} colour="b" /></span>
              <div>
                <h3 className="text-sm font-bold">{PIECE_NAME[type]} · {name}</h3>
                <p className="text-sm text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">النكات مستوحاة من <a className="underline" href="https://jolanism.com/" target="_blank" rel="noopener noreferrer">أرشيف الجولانية السياسية</a>.</p>
      </DialogContent>
    </Dialog>
  );
}

function chime(context: AudioContext, notes: number[]) {
  notes.forEach((frequency, index) => {
    const start = context.currentTime + 0.095 * index;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.12, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.25);
  });
}

function Sound({ history, ending }: CommentaryProps) {
  const audio = useRef<AudioContext | null>(null);
  const [enabled, setEnabled] = useState(false);
  const last = history.at(-1);
  const previous = useRef(history.length);
  useEffect(() => {
    if (audio.current && last && history.length > previous.current) {
      chime(audio.current, ending ? [294, 370, 440, 587] : last.san.endsWith('+') ? [294, 311, 440] : last.captured ? [370, 220] : [294]);
    }
    previous.current = history.length;
  }, [ending, history.length, last]);
  useEffect(() => () => { void audio.current?.close(); }, []);

  const toggle = async () => {
    if (audio.current) {
      void audio.current.close();
      audio.current = null;
      setEnabled(false);
      return;
    }
    try {
      const context = new AudioContext();
      audio.current = context;
      await context.resume();
      if (audio.current !== context) return;
      chime(context, [294, 370, 440]);
      setEnabled(true);
    } catch {
      audio.current = null;
      notify.error('تعذّر تشغيل صوت النقلات.');
    }
  };

  return (
    <button type="button" aria-label="صوت النقلات" aria-pressed={enabled} onClick={() => void toggle()}>
      {enabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
    </button>
  );
}

export default function Commentary(props: CommentaryProps) {
  const { history } = props;
  const total = history.length;
  const [page, setPage] = useState<number | null>(null);
  // New moves, undo and restart return the newspaper to the current edition.
  useEffect(() => setPage(null), [history, props.ending, props.drawOffer]);
  const index = Math.min(page ?? total, total);
  const [scene, title, copy] = bulletin(index === total ? props : { history: history.slice(0, index) });
  const move = history[index - 1];

  return (
    <aside className="palace-news" aria-label="نشرة القصر الساخرة">
      <div aria-hidden className={`palace-art palace-art--${scene}`} />
      <div className="palace-copy">
        <div className="palace-kicker">
          نشرة القصر الساخرة
          {move && <bdi dir="ltr">{index} · {move.san}</bdi>}
        </div>
        <h2>{title}</h2>
        <p>{copy}</p>
      </div>
      <div className="palace-tools">
        <Cabinet />
        <Album />
        <Sound {...props} />
        <div className="ms-auto flex items-center">
          <button type="button" aria-label="التعليق السابق" disabled={!index} onClick={() => setPage(index - 1)}>
            <ChevronRight size={18} />
          </button>
          <button type="button" disabled={index === total} onClick={() => setPage(null)} aria-label="العودة لآخر تعليق">
            {index === total ? 'مباشر' : 'للآن'}
          </button>
          <button type="button" aria-label="التعليق التالي" disabled={index === total} onClick={() => setPage(index + 1)}>
            <ChevronLeft size={18} />
          </button>
        </div>
      </div>
    </aside>
  );
}
