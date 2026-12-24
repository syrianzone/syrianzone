import { Link } from '@inertiajs/react';
import { ChevronLeft } from 'lucide-react';
import { lightLine, TOWNS_PAGE, type Town } from '@/Domain/atlas/towns';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { NearbyTowns } from './NearbyTowns';
import { TownTrend } from './TownTrend';

const NIGHTS = TOWNS_PAGE.lights.nights;
const [FIRST, LAST] = [NIGHTS[0].ym, NIGHTS[NIGHTS.length - 1].ym];

/** Under the stage once a town is open: its district's returns, what the light does and does not mean, the towns around it, and where to go next. */
export function TownBelow({ town, towns, light, onPick }: {
  town: Town;
  towns: Town[];
  light: { before: number | null; now: number | null } | null;
  onPick: (town: Town) => void;
}) {
  const governorate = GOVERNORATES_BY_ID[town.governorateId];
  const compared = town.relit && light ? lightLine({ ...town, relit: null }, light.before, light.now) : null;
  const links = [
    // Damascus is one unit in the atlas: it has no districts.
    town.districtId === town.governorateId
      ? { href: `/atlas?u=gov:${town.governorateId}&f=${town.governorateId}`, label: `${governorate.nameAr} في الأطلس` }
      : { href: `/atlas?l=district&m=idp_returnees&u=dist:${town.districtId}&f=${town.governorateId}`, label: `منطقة ${town.districtName} في الأطلس` },
    { href: `/governorates/${town.governorateId}`, label: `محافظة ${governorate.nameAr}` },
    { href: `/governorates/${town.governorateId}#phonebook`, label: 'أرقام الطوارئ' },
    { href: `/atlas/telecom?u=gov:${town.governorateId}`, label: 'سرعة الإنترنت' },
    // For whoever is thinking of coming back.
    { href: '/abroad', label: 'السوريون في الخارج' },
    { href: '/crossings', label: 'المنافذ الحدودية' },
  ];

  return (
    <div className="mt-8 grid gap-x-10 gap-y-8 lg:grid-cols-2">
      <TownTrend key={town.districtId} districtId={town.districtId} districtName={town.districtName} />
      <section>
        <h2 className="font-display text-xl font-bold">ضوء الليل</h2>
        {compared && <p className="mt-3 text-base leading-[1.8]">{compared.text}.</p>}
        <p className="mt-3 max-w-[62ch] text-[15px] leading-[1.8] text-pretty text-muted-foreground">
          يقيس القمر الصناعي الضوء ليلاً في البلدة وما حولها، ولا يُظهر عدد ساعات وصول الكهرباء إلى المنازل.
        </p>
        <Link href={`/atlas/nights?month=${LAST}&base=${FIRST}&view=swipe&gov=${town.governorateId}`} className="mt-2 inline-flex min-h-11 items-center gap-1 font-semibold text-primary hover:underline">
          ليل محافظة {governorate.nameAr} بين {FIRST.slice(0, 4)} و{LAST.slice(0, 4)}
          <ChevronLeft aria-hidden="true" className="size-[18px]" />
        </Link>
      </section>
      <NearbyTowns town={town} towns={towns} onPick={onPick} />
      <nav aria-label="صفحات أخرى" className="lg:col-span-2">
        <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          {links.map(({ href, label }) => (
            <li key={href} className="border-b border-border">
              <Link href={href} className="flex min-h-12 items-center justify-between gap-2 font-semibold hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {label}
                <ChevronLeft aria-hidden="true" className="size-[18px] shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
