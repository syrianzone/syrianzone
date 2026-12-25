import { drawnOut, martyrTitle, type Martyr } from '@/Domain/martyrs/martyrs';
import { Honorific } from './Honorific';
import { Portrait } from './Portrait';

/** What a leader's block says, printed as on the blocks in Damascus. Its name opens the full record. */
export function LeaderPanel({ martyr, onOpen }: { martyr: Martyr; onOpen: () => void }) {
    return (
        <article className="flex h-full flex-col px-4 pb-3.5 pt-3 md:px-6 md:pb-5 md:pt-4">
            <Portrait name={martyr.name} portrait={martyr.portrait} className="mx-auto h-36 min-h-0 md:h-48" />
            <div className="martyr-patch mx-auto mt-1 w-fit">
                <Honorific title={martyrTitle(martyr)} className="h-9 text-xl md:h-11 md:text-2xl" />
            </div>
            <p className="mt-2 text-center text-xs text-muted-foreground">{drawnOut(martyr.role)}</p>
            <h3 className="mt-0.5 text-center font-display text-lg font-extrabold leading-snug md:text-xl">
                <button type="button" onClick={onOpen} className="after:absolute after:inset-0 hover:underline">
                    {martyr.name}
                </button>
            </h3>
            <p className="min-h-5 text-center text-[13px] font-medium">{martyr.alias && `«${martyr.alias}»`}</p>
            <div className="martyr-patch mt-1.5 text-pretty text-xs leading-relaxed text-foreground/80 md:mt-2 md:text-justify md:text-[13px]">
                <p className="line-clamp-3 md:line-clamp-none">{martyr.bio}</p>
            </div>
            <div className="mt-auto flex items-end justify-between gap-2 pt-2">
                <p className="text-xs leading-relaxed text-muted-foreground">
                    تاريخ الاستشهاد: {martyr.date}
                    <span className="hidden md:block">{martyr.place}</span>
                </p>
                <p aria-hidden="true" className="martyr-year martyr-patch martyr-patch--end font-display text-3xl font-extrabold leading-none tabular-nums md:text-[2.5rem]">
                    {martyr.year}
                </p>
            </div>
        </article>
    );
}
