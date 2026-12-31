import { useId } from 'react';
import { Button } from '@/Components/ui/button';

/** A labelled row of toggles, one pressed: the atlas's short choices. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="min-w-0 max-w-full">
      <p id={labelId} className="mb-1.5 text-sm font-medium text-foreground">{label}</p>
      <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
        {options.map((option) => (
          <Button
            key={option.id}
            type="button"
            variant={value === option.id ? 'outline' : 'ghost'}
            aria-pressed={value === option.id}
            onClick={() => onChange(option.id)}
            className="h-11 flex-auto px-3 sm:h-9 sm:px-4"
          >
            {option.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
