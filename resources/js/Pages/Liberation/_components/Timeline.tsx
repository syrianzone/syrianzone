import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { CHAPTERS } from '@/Domain/liberation/story';
import { cn } from '@/Lib/utils';
import { FILM_SECONDS, secondAt } from '../_lib/film';
import type { Status } from '../_lib/status';

const STARTS = CHAPTERS.map(({ t }) => secondAt(t));
const LENGTHS = STARTS.map((start, i) => (STARTS[i + 1] ?? FILM_SECONDS) - start);

const SPEEDS = [0.25, 0.5, 1, 1.5, 2];

interface Props {
    status: Status;
    onPlay: () => void;
    onPause: () => void;
    onSeek: (second: number) => void;
    onChapter: (index: number) => void;
    onSpeed: (speed: number) => void;
    onVoice: (on: boolean) => void;
}

/** The film's line: play, drag to any moment, open a chapter, silence the narrator, or change the speed. */
export function Timeline({ status, onPlay, onPause, onSeek, onChapter, onSpeed, onVoice }: Props) {
    const { playing, phase, chapter, date, voice } = status;
    const label = playing ? 'إيقاف' : phase === 'end' ? 'من البداية' : 'تشغيل';
    const Icon = playing ? Pause : phase === 'end' ? RotateCcw : Play;
    const Voice = voice ? Volume2 : VolumeX;
    return (
        <div className="flex items-start gap-3 sm:gap-4">
            <Button type="button" size="icon" className="size-11 shrink-0 rounded-full" aria-label={label} onClick={playing ? onPause : onPlay}>
                <Icon className={cn('size-5', Icon === Play && 'rtl:-scale-x-100')} aria-hidden="true" />
            </Button>
            <div className="min-w-0 flex-1 pt-3">
                <div className="relative h-5">
                    <div aria-hidden="true" className="absolute inset-x-0 top-1/2 flex h-1.5 -translate-y-1/2 gap-0.5 overflow-hidden rounded-full">
                        {LENGTHS.map((length, i) => (
                            <span key={CHAPTERS[i].id} className="h-full bg-foreground/20" style={{ flexGrow: length, flexBasis: 0 }} />
                        ))}
                        <span className="liberation-told absolute inset-0 bg-primary/80" />
                    </div>
                    <input
                        type="range"
                        min={0}
                        max={FILM_SECONDS}
                        step={1}
                        value={status.second}
                        aria-label="موضع الحكاية"
                        aria-valuetext={`${CHAPTERS[chapter].name}، ${date}`}
                        onChange={(event) => onSeek(Number(event.target.value))}
                        className="liberation-scrub absolute inset-0 w-full rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                    />
                </div>
                <ol className="mt-0.5 hidden gap-0.5 lg:flex">
                    {CHAPTERS.map(({ id, name }, i) => (
                        <li key={id} className="min-w-0" style={{ flexGrow: LENGTHS[i], flexBasis: 0 }}>
                            <button
                                type="button"
                                aria-current={i === chapter ? 'step' : undefined}
                                onClick={() => onChapter(i)}
                                className={cn(
                                    'min-h-8 w-full truncate rounded-md text-start text-xs transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring',
                                    i === chapter ? 'font-bold text-foreground' : 'text-muted-foreground',
                                )}
                            >
                                {name}
                            </button>
                        </li>
                    ))}
                </ol>
            </div>
            <Button type="button" variant="outline" size="icon" className="size-11 shrink-0 rounded-full bg-background/80" aria-label="صوت الراوي" aria-pressed={voice} title={voice ? 'كتم الراوي' : 'تشغيل الراوي'} onClick={() => onVoice(!voice)}>
                <Voice className="size-5" aria-hidden="true" />
            </Button>
            <Select value={String(status.speed)} onValueChange={(value) => onSpeed(Number(value))}>
                <SelectTrigger aria-label="سرعة العرض" className="h-11 w-auto min-w-16 shrink-0 gap-1 rounded-full bg-background/80 px-3 font-semibold tabular-nums">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                    {SPEEDS.map((speed) => (
                        <SelectItem key={speed} value={String(speed)} className="min-h-10 tabular-nums">
                            <span dir="ltr">{speed}×</span>
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}
