import { useEffect, useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/Components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/Components/ui/popover';
import { loadTowns, searchTowns, suggestedTowns, type Town } from '@/Domain/atlas/towns';

const MOST = 40;

/** «متى تحررت بلدتك؟»: any of the country's towns and villages, by name. */
export function TownFinder({ disabled, onPick }: { disabled: boolean; onPick: (town: Town) => void }) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [towns, setTowns] = useState<Town[]>([]);

    useEffect(() => {
        if (!open) return;
        let live = true;
        loadTowns().then((list) => live && setTowns(list)).catch(() => {});
        return () => {
            live = false;
        };
    }, [open]);

    const results = useMemo(() => (query.trim() ? searchTowns(towns, query, MOST) : suggestedTowns(towns, 6)), [towns, query]);

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button type="button" variant="outline" disabled={disabled} className="h-11 gap-2 rounded-full bg-background/80 px-4 backdrop-blur-md">
                    <MapPin className="size-4 text-primary" aria-hidden="true" />
                    متى تحررت بلدتك؟
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(20rem,calc(100vw-2rem))] p-0">
                <Command shouldFilter={false} label="البحث عن بلدة">
                    <CommandInput value={query} onValueChange={setQuery} placeholder="اسم بلدتك أو قريتك" />
                    <CommandList>
                        {towns.length > 0 && <CommandEmpty>لم نجد هذا الاسم. جرّب كتابته بشكل آخر.</CommandEmpty>}
                        {results.map((town) => (
                            <CommandItem
                                key={town.code}
                                value={town.code}
                                className="min-h-11 flex-col items-start gap-0 px-3"
                                onSelect={() => {
                                    setOpen(false);
                                    setQuery('');
                                    onPick(town);
                                }}
                            >
                                <bdi className="font-semibold">{town.name}</bdi>
                                <span className="text-xs text-muted-foreground">{town.place}</span>
                            </CommandItem>
                        ))}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
