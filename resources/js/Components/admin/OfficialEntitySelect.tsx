import { useMemo, useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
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

export interface OfficialEntitySelectOption {
    id: string;
    name_ar: string;
    name: string;
    category_id?: string;
}

interface OfficialEntitySelectProps {
    id?: string;
    entities: OfficialEntitySelectOption[];
    value: string;
    onChange: (value: string) => void;
    emptyLabel: string;
    searchPlaceholder?: string;
    searchAriaLabel?: string;
    invalid?: boolean;
    describedBy?: string;
}

/**
 * Searchable combobox for optionally linking a directory record to an active
 * organization in OfficialEntity (/syofficial).
 */
export default function OfficialEntitySelect({
    id,
    entities,
    value,
    onChange,
    emptyLabel,
    searchPlaceholder = 'ابحث باسم الجهة الرسمية...',
    searchAriaLabel = 'ابحث باسم الجهة الرسمية',
    invalid,
    describedBy,
}: OfficialEntitySelectProps) {
    const [open, setOpen] = useState(false);

    const selectedEntity = useMemo(
        () => (value ? entities.find((entity) => entity.id === value) ?? null : null),
        [entities, value],
    );

    const triggerLabel = value
        ? selectedEntity
            ? selectedEntity.name_ar || selectedEntity.name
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
                    <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
                </Button>
            </PopoverTrigger>
            <PopoverContent
                className="w-[var(--radix-popover-trigger-width)] min-w-72 p-0"
                align="start"
            >
                <Command dir="rtl">
                    <CommandInput placeholder={searchPlaceholder} aria-label={searchAriaLabel} />
                    <CommandList>
                        <CommandEmpty>لا توجد جهات رسمية مطابقة.</CommandEmpty>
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
                            {entities.map((entity) => {
                                const label = entity.name_ar || entity.name;
                                const isSelected = value === entity.id;
                                return (
                                    <CommandItem
                                        key={entity.id}
                                        value={`${entity.name_ar} ${entity.name} ${entity.id}`}
                                        onSelect={() => {
                                            onChange(entity.id);
                                            setOpen(false);
                                        }}
                                        className="justify-between gap-2"
                                    >
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate">{label}</span>
                                            <span
                                                dir="ltr"
                                                className="block truncate text-end font-mono text-[11px] text-muted-foreground"
                                            >
                                                {entity.id}
                                            </span>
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
