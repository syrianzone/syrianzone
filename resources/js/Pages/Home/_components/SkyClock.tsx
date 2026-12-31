import { useState } from 'react';
import { Check, Clock, Moon, Sun, Sunrise, Sunset } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/Components/ui/popover';
import type { Preview, Sky } from '../_lib/sky';

const choices = [
    ['auto', 'الآن', Clock], ['dawn', 'الشروق', Sunrise], ['day', 'الظهر', Sun],
    ['dusk', 'الغروب', Sunset], ['night', 'الليل', Moon],
] as const;

export default function SkyClock({ sky, preview, onChange }: {
    sky: Sky | null; preview: Preview; onChange: (scene: Preview) => void;
}) {
    const [open, setOpen] = useState(false);
    const Icon = choices.find(([id]) => id === sky?.scene)?.[2] ?? Clock;
    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1.5 px-1.5 sm:px-2"
                    aria-label={`توقيت دمشق ${sky?.time ?? ''}، معاينة السماء`}>
                    <Icon aria-hidden="true" />
                    <span className="hidden min-[380px]:inline">دمشق</span>
                    <time dir="ltr" className="tabular-nums" translate="no">{sky?.time ?? '--:--'}</time>
                </Button>
            </PopoverTrigger>
            <PopoverContent dir="rtl" aria-label="سماء دمشق" className="w-60 p-2" collisionPadding={12}>
                {sky && (
                    <div className="mb-1 flex items-center justify-between border-b px-3 py-2 text-sm">
                        <span>{sky.moon.phaseNameAr}</span>
                        <bdi dir="ltr" className="tabular-nums">{sky.moon.illuminationPct}%</bdi>
                    </div>
                )}
                {choices.map(([id, name, Glyph]) => (
                    <Button key={id} variant="ghost" aria-pressed={preview === id}
                        className="w-full justify-start aria-pressed:bg-muted"
                        onClick={() => { onChange(id); setOpen(false); }}>
                        <Glyph aria-hidden="true" />{name}
                        <span className="ms-auto" />
                        {sky && id !== 'auto' && id !== 'night' && <bdi dir="ltr" className="tabular-nums">{sky[id]}</bdi>}
                        {preview === id && <Check aria-hidden="true" />}
                    </Button>
                ))}
            </PopoverContent>
        </Popover>
    );
}
