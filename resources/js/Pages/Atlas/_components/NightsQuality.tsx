import { ChevronDown } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { GOVERNORATES_BY_ID, governorateOptions } from '@/Domain/geography/governorates';
import { formatNumber } from '@/Lib/number';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import type { loadQuality } from '../_lib/nightsEvidence';

const placeOptions = governorateOptions();

export function NightsQuality({ className, date, data, gov, open, loading, affectedCount, playing, canMark, marked, onOpen, onMark }: {
  className: string;
  date: string;
  data?: Awaited<ReturnType<typeof loadQuality>>;
  gov?: string;
  open: boolean;
  loading: boolean;
  affectedCount?: number;
  playing: boolean;
  canMark: boolean;
  marked: boolean;
  onOpen: (open: boolean) => void;
  onMark: () => void;
}) {
  const values = gov ? data?.regional.get(gov) : data?.total;
  const accepted = values ? values[0] + values[1] + values[2] : 0;
  const classes = [nightsCopy.qualityGood, nightsCopy.qualityPoor, nightsCopy.qualityPrior, nightsCopy.qualityMissing, nightsCopy.qualityUnknown];
  const place = gov ? GOVERNORATES_BY_ID[gov]?.nameAr : undefined;
  return (
    <details open={open} className="group border-b border-border" onToggle={(event) => onOpen(event.currentTarget.open)}>
      <summary className={className}>
        {nightsCopy.qualityOpen}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-2 pb-2 text-sm text-muted-foreground">
        <p>{date}{place && ` · ${fillNightsCopy(nightsCopy.scopeGovernorate, { place })}`}</p>
        {!values && <p role="status">{playing ? nightsCopy.qualityPauseNote : loading ? nightsCopy.qualityLoading : nightsCopy.qualityUnavailable}</p>}
        {data && values && (
          <>
            {accepted ? <dl className="grid gap-x-3 gap-y-1">
              {classes.slice(0, 3).map((label, index) => (
                <div key={label} className="flex items-center justify-between gap-2">
                  <dt>{label}</dt>
                  <dd><bdi dir="ltr">{formatNumber(values[index] / accepted * 100, 2)}%</bdi></dd>
                </div>
              ))}
            </dl> : <p>{nightsCopy.qualityNoSamples}</p>}
            <p>{fillNightsCopy(nightsCopy.qualityAccepted, { count: formatNumber(accepted, 0) })} {nightsCopy.qualityExplain}</p>
            {values[2] > 0 && <p>{nightsCopy.qualityPriorNote}</p>}
            <p>{fillNightsCopy(nightsCopy.qualityObservations, { median: formatNumber(data.numMedian, 1), eligible: formatNumber(data.numEligible, 0) })}</p>
            <p>{fillNightsCopy(nightsCopy.qualityStability, { value: formatNumber(data.stdMedian, 2), eligible: formatNumber(data.stdEligible, 0), units: 'nW/cm²/sr' })}</p>
            <p>{fillNightsCopy(nightsCopy.qualityNoneGood, { count: formatNumber(affectedCount, 0) })}</p>
            {canMark && Boolean(affectedCount) && <Button type="button" variant="outline" aria-pressed={marked} onClick={onMark}>{nightsCopy.qualityMark}</Button>}
            {marked && <p>{nightsCopy.qualityMarked}</p>}
            <Table regionLabel={nightsCopy.qualityTableLabel}>
              <TableHeader>
                <TableRow className="border-border hover:bg-transparent">
                  <TableHead scope="col" className="text-foreground">{nightsCopy.qualityGovernorate}</TableHead>
                  {classes.map((label) => <TableHead key={label} scope="col" className="text-foreground">{label}</TableHead>)}
                </TableRow>
              </TableHeader>
              <TableBody>
                {placeOptions.map(({ value, label }) => (
                  <TableRow key={value} className="border-border hover:bg-transparent">
                    <TableHead scope="row" className="text-foreground">{label}</TableHead>
                    {data.regional.get(value)?.map((number, index) => <TableCell key={classes[index]}><bdi dir="ltr">{formatNumber(number, 0)}</bdi></TableCell>)}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </div>
    </details>
  );
}
