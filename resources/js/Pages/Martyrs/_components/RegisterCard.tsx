import type { RegisterEntry } from '@/Domain/martyrs/martyrs';
import { Honorific } from './Honorific';
import { Portrait } from './Portrait';

/** One person of the revolution's faces. The name opens their record. */
export function RegisterCard({ entry, onOpen }: { entry: RegisterEntry; onOpen: () => void }) {
    return (
        <li data-theme="limestone" data-scheme="light" className="martyr-stone martyr-card">
            <Portrait name={entry.name} portrait={entry.portrait} family={entry.family} className="mx-auto w-full max-w-40" />
            <Honorific title={entry.title} className="h-7 text-lg" />
            <h3 className="mt-2 font-display text-base font-extrabold leading-snug">
                <button type="button" onClick={onOpen} className="after:absolute after:inset-0 hover:underline">
                    {entry.name}
                </button>
            </h3>
            {entry.role && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{entry.role}</p>}
            {entry.note && <p className="text-balance text-xs leading-relaxed text-muted-foreground">{entry.note}</p>}
            {entry.year && <p className="mt-auto pt-2 font-display text-lg font-extrabold leading-none tabular-nums text-muted-foreground">{entry.year}</p>}
        </li>
    );
}
