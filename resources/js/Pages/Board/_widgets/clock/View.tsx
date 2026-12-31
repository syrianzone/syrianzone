import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { WidgetShell } from '../../_components/WidgetShell';
import { formatGregorianSyrian } from '@/Lib/syrian-date';
import type { WidgetProps } from '../../_lib/types';
import type { ClockConfig } from './index';

// No query: the clock is pure local state and its config rides in the layout
// document, so it syncs to the server for free.
export default function ClockView({ config, rows }: WidgetProps<ClockConfig>) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const tick = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  const time = now.toLocaleTimeString('ar-SY-u-nu-latn', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: config.format === '12',
  });

  // The shared Syrian calendar, so this tile names the month and the digits the
  // same way Home and Roznama do.
  const date = formatGregorianSyrian(now);

  return (
    <WidgetShell title="الساعة" icon={Clock}>
      <div className="flex h-full flex-col items-center justify-center gap-1 px-3 text-center">
        <p dir="ltr" translate="no" className={`${rows > 1 ? 'text-3xl' : 'text-xl'} font-semibold tabular-nums tracking-tight text-foreground`}>
          {time}
        </p>
        {config.showDate && rows > 1 && <p className="text-xs text-muted-foreground">{date}</p>}
      </div>
    </WidgetShell>
  );
}
