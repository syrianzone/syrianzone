import { periodAr } from '@/Domain/atlas/datasets';
import { TOWNS_PAGE } from '@/Domain/atlas/towns';

/** Where the map of the towns and its figures come from; `people` names the figure taken from the survey. */
export function TownSources({ people }: { people: string }) {
  return (
    <p className="mt-7 text-sm leading-[1.8] text-muted-foreground [&_a]:underline [&_a]:underline-offset-[3px]">
      {people}: تقديرات <a href="https://data.humdata.org/dataset/syrian-arab-republic-displacement-data-iom-dtm">المنظمة الدولية للهجرة</a>، {periodAr(TOWNS_PAGE.reference_period)}. الضوء: <a href="https://doi.org/10.5067/VIIRS/VNP46A3.002">NASA Black Marble</a>. أسماء البلدات: <a href="https://data.humdata.org/dataset/syrian-arab-republic-pop-places">أوتشا</a>. الطرق: <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> و<a href="https://carto.com/attributions">CARTO</a>.
    </p>
  );
}
