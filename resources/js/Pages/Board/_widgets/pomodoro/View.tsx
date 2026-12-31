import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { notify } from '@/Lib/notify';
import { WidgetShell } from '../../_components/WidgetShell';
import type { WidgetProps } from '../../_lib/types';
import type { PomodoroConfig } from './index';

type Phase = 'work' | 'rest';

const PHASES: { id: Phase; label: string }[] = [
  { id: 'work', label: 'عمل' },
  { id: 'rest', label: 'راحة' },
];

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function mmss(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// No query: only the durations live in the layout config, so they sync for free.
//
// The running countdown is deliberately NOT persisted to the document. Writing
// it would sync a half finished timer to every other device and push a document
// write every second through the sync layer. It is React state only and resets
// on reload. Do not "fix" this by moving it into `c`.
export default function PomodoroView({ config, rows }: WidgetProps<PomodoroConfig>) {
  const workMin = clamp(config.work, 5, 90, 25);
  const restMin = clamp(config.rest, 1, 30, 5);

  const [phase, setPhase] = useState<Phase>('work');
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(workMin * 60000);
  // absolute target, so the countdown does not drift when a background tab
  // throttles the interval below 1Hz
  const endAt = useRef<number | null>(null);

  const total = (phase === 'work' ? workMin : restMin) * 60000;

  useEffect(() => {
    setRunning(false);
    endAt.current = null;
    setRemaining(total);
  }, [total, phase]);

  useEffect(() => {
    if (!running) return;
    const tick = window.setInterval(() => {
      const left = (endAt.current ?? 0) - Date.now();
      if (left <= 0) {
        endAt.current = null;
        setRemaining(0);
        setRunning(false);
        // the countdown text is not a live region (it would speak every
        // second), so the end of a phase is the one thing said aloud
        notify.info(phase === 'work' ? 'انتهى وقت العمل، حان وقت الراحة' : 'انتهت الراحة');
        return;
      }
      setRemaining(left);
    }, 250);
    return () => window.clearInterval(tick);
  }, [running, phase]);

  function start() {
    if (remaining <= 0) return;
    endAt.current = Date.now() + remaining;
    setRunning(true);
  }

  function pause() {
    endAt.current = null;
    setRunning(false);
  }

  function reset() {
    endAt.current = null;
    setRunning(false);
    setRemaining(total);
  }

  const elapsed = total > 0 ? Math.min(1, (total - remaining) / total) : 0;

  const stacked = rows > 2;

  const readout = (
    <p dir="ltr" className={`${rows > 3 ? 'text-6xl' : stacked ? 'text-5xl' : 'text-4xl'} font-semibold leading-none tabular-nums tracking-tight text-foreground`}>
      {mmss(remaining)}
    </p>
  );

  const phases = (
    <div className="flex gap-0.5 rounded-lg border border-border p-0.5">
      {PHASES.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => setPhase(p.id)}
          aria-pressed={phase === p.id}
          className={`h-9 min-w-11 rounded-md px-2 text-xs transition-colors ${phase === p.id ? 'bg-primary/10 font-semibold text-primary' : 'text-muted-foreground hover:text-foreground'}`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );

  const playLabel = running ? 'إيقاف مؤقت' : 'ابدأ';
  const controls = (
    <div className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={reset}
        title="إعادة ضبط"
        aria-label="إعادة ضبط"
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <RotateCcw className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={running ? pause : start}
        disabled={!running && remaining <= 0}
        title={playLabel}
        aria-label={playLabel}
        className={`flex items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60 ${stacked ? 'h-12 w-12' : 'h-10 w-10'}`}
      >
        {running ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ms-0.5 h-5 w-5 fill-current" />}
      </button>
      {/* as wide as the reset button, so the play button sits on the card's centre line */}
      {stacked && <span className="w-9" />}
    </div>
  );

  return (
    <WidgetShell title="مؤقّت بومودورو" icon={Timer}>
      <div dir="rtl" className="relative flex h-full items-center justify-center p-3">
        {stacked ? (
          <div className={`flex flex-col items-center ${rows > 3 ? 'gap-6' : 'gap-3'}`}>
            {phases}
            {readout}
            {controls}
          </div>
        ) : (
          <div className="flex w-full max-w-sm items-center justify-between gap-2">
            <div className="flex flex-col items-center gap-2.5">
              {readout}
              {phases}
            </div>
            {controls}
          </div>
        )}
        <div className="absolute bottom-0 start-0 h-1 bg-primary transition-[width] duration-300" style={{ width: `${elapsed * 100}%` }} aria-hidden="true" />
      </div>
    </WidgetShell>
  );
}
