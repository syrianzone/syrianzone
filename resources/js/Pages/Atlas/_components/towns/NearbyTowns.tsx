import { periodAr } from '@/Domain/atlas/datasets';
import { nearbyTowns, peopleText, returnedTo, type Town } from '@/Domain/atlas/towns';

const SHOWN = 6;

const away = (km: number) => (km < 1 ? 'على بعد أقل من 1 كم' : `على بعد ${Math.round(km)} كم`);

/** The towns around the open one; picking one opens it. */
export function NearbyTowns({ town, towns, onPick }: { town: Town; towns: Town[]; onPick: (town: Town) => void }) {
  return (
    <section className="lg:col-span-2">
      <h2 className="font-display text-xl font-bold">بلدات قريبة</h2>
      <ul className="mt-2 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
        {nearbyTowns(towns, town, SHOWN).map(({ town: near, km }) => (
          <li key={near.code} className="border-b border-border">
            <button type="button" onClick={() => onPick(near)} className="flex min-h-16 w-full items-center justify-between gap-4 py-2.5 text-start hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="min-w-0">
                <bdi className="block font-semibold">{near.name}</bdi>
                <span className="block text-sm text-muted-foreground">
                  {away(km)}{near.relit && `، عاد ضوؤها في ${periodAr(near.relit.ym)}`}
                </span>
              </span>
              <span className="shrink-0 text-sm">
                {returnedTo(near) > 0 ? <>عاد إليها <b className="tabular-nums">{peopleText(returnedTo(near))}</b></> : 'لم تُسجَّل عودة'}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
