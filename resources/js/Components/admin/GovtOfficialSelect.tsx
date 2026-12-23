import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronsUpDown, Loader2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from '@/Components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/Components/ui/popover';
import { cn } from '@/Lib/utils';

export interface GovtOfficialSelectOption {
    id: string;
    name_ar: string;
    name_en?: string | null;
    role_title_ar?: string | null;
}

interface GovtOfficialSelectProps {
    id?: string;
    options?: GovtOfficialSelectOption[];
    loadOptions?: () => Promise<GovtOfficialSelectOption[]>;
    value: string;
    onChange: (value: string) => void;
    emptyLabel?: string;
    searchPlaceholder?: string;
    searchAriaLabel?: string;
    invalid?: boolean;
    describedBy?: string;
}

/**
 * Searchable combobox for optionally linking a person record (House member,
 * poll candidate, promise speaker) to the People SSoT (`govt_officials`).
 */
export default function GovtOfficialSelect({
    id,
    options: providedOptions,
    loadOptions,
    value,
    onChange,
    emptyLabel = '— غير مرتبط بملف مسؤول —',
    searchPlaceholder = 'ابحث باسم المسؤول أو المنصب...',
    searchAriaLabel = 'ابحث باسم المسؤول في السير الذاتية',
    invalid,
    describedBy,
}: GovtOfficialSelectProps) {
    const [open, setOpen] = useState(false);
    const [loadedOptions, setLoadedOptions] = useState<GovtOfficialSelectOption[]>([]);
    const [loading, setLoading] = useState(false);
    const [hasLoaded, setHasLoaded] = useState(false);

    useEffect(() => {
        if (providedOptions || !loadOptions || hasLoaded) return;
        if (!open && !value) return;

        let cancelled = false;
        setLoading(true);
        loadOptions()
            .then((items) => {
                if (!cancelled) {
                    setLoadedOptions(items);
                    setHasLoaded(true);
                }
            })
            .catch(() => {
                // Keep empty list on failure; trigger still displays raw ID if selected.
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [providedOptions, loadOptions, hasLoaded, open, value]);

    const options = providedOptions ?? loadedOptions;

    const selected = useMemo(
        () => (value ? options.find((item) => item.id === value) ?? null : null),
        [options, value],
    );

    const triggerLabel = value
        ? selected
            ? selected.name_ar
            : loading
                ? 'جارٍ التحميل...'
                : value
        : emptyLabel;

    return (
        <Popover modal open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    id={id}
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    className="h-9 w-full justify-between gap-2 px-3 font-normal"
                >
                    <span className={cn('truncate text-start', !value && 'text-muted-foreground')}>
                        {triggerLabel}
                    </span>
                    {loading ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin opacity-60" aria-hidden="true" />
                    ) : (
                        <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
                    )}
                </Button>
            </PopoverTrigger>
            <PopoverContent
                className="w-[var(--radix-popover-trigger-width)] min-w-72 p-0"
                align="start"
            >
                <Command dir="rtl">
                    <CommandInput placeholder={searchPlaceholder} aria-label={searchAriaLabel} />
                    <CommandList>
                        <CommandEmpty>
                            {loading ? 'جارٍ تحميل قائمة المسؤولين...' : 'لا يوجد مسؤولون مطابقون.'}
                        </CommandEmpty>
                        <CommandGroup>
                            <CommandItem
                                value={`__none__ ${emptyLabel}`}
                                onSelect={() => {
                                    onChange('');
                                    setOpen(false);
                                }}
                                className="justify-between"
                            >
                                <span className="truncate text-muted-foreground">{emptyLabel}</span>
                                <Check
                                    className={cn('h-4 w-4 shrink-0', value === '' ? 'opacity-100' : 'opacity-0')}
                                    aria-hidden="true"
                                />
                            </CommandItem>
                            {options.map((official) => {
                                const isSelected = value === official.id;
                                return (
                                    <CommandItem
                                        key={official.id}
                                        value={`${official.name_ar} ${official.name_en ?? ''} ${official.role_title_ar ?? ''} ${official.id}`}
                                        onSelect={() => {
                                            onChange(official.id);
                                            setOpen(false);
                                        }}
                                        className="justify-between gap-2"
                                    >
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate">{official.name_ar}</span>
                                            {official.role_title_ar && (
                                                <span className="block truncate text-[11px] text-muted-foreground">
                                                    {official.role_title_ar}
                                                </span>
                                            )}
                                        </span>
                                        <Check
                                            className={cn('h-4 w-4 shrink-0', isSelected ? 'opacity-100' : 'opacity-0')}
                                            aria-hidden="true"
                                        />
                                    </CommandItem>
                                );
                            })}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
