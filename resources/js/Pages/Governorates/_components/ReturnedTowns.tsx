import { Link } from '@inertiajs/react';
import { ChevronLeft, House } from 'lucide-react';
import { periodAr } from '@/Domain/atlas/datasets';
import { TOP_TOWNS_PERIOD, topTowns, townHref } from '@/Domain/atlas/topTowns';
import { peopleText } from '@/Domain/atlas/towns';

/** The governorate's most returned-to towns, each opening `/atlas/my-town`. */
export function ReturnedTowns({ governorateId, nameAr }: { governorateId: string; nameAr: string }) {
  return (
    <section id="returns" aria-labelledby="returns-heading" className="space-y-4 border-t border-border pt-6">
      <h2 id="returns-heading" className="flex items-center gap-2 font-display text-lg font-extrabold tracking-tight text-foreground">
        <House className="h-5 w-5 text-primary" aria-hidden="true" />
        <span>البلدات الأكثر عودة في محافظة {nameAr}</span>
      </h2>
      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {topTowns(`gov:${governorateId}`).map((town) => (
          <li key={town.code}>
            <Link href={townHref(town.code)} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm transition-colors hover:border-primary/40 hover:text-primary">
              <bdi className="truncate font-semibold">{town.name}</bdi>
              <span dir="ltr" className="font-mono tabular-nums text-muted-foreground">{peopleText(town.returned)}</span>
            </Link>
          </li>
        ))}
        <li>
          <Link href="/atlas/my-town" className="flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/10">
            ابحث عن بلدتك
            <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </li>
      </ul>
      <p className="text-xs text-muted-foreground">
        العائدون من النزوح ومن الخارج، من {periodAr(TOP_TOWNS_PERIOD.since)} إلى {periodAr(TOP_TOWNS_PERIOD.until)}. تقديرات المنظمة الدولية للهجرة.
      </p>
    </section>
  );
}
