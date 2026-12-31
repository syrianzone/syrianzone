import React from 'react';
import { Button } from '@/Components/ui/button';

interface ModeSwitchProps<T> {
  options: readonly { value: T; label: string }[];
  /** What is being chosen, for a screen reader. */
  label?: string;
  value: T;
  onChange: (value: T) => void;
}

/** Ways to play the same game, side by side in the menu. Choosing another one starts a new match. */
export default function ModeSwitch<T extends string | number | boolean>({ options, label = 'طريقة اللعب', value, onChange }: ModeSwitchProps<T>): React.ReactElement {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-2" role="group" aria-label={label}>
      {options.map((option) => (
        <Button
          key={String(option.value)}
          variant={option.value === value ? 'default' : 'outline'}
          aria-pressed={option.value === value}
          onClick={() => option.value !== value && onChange(option.value)}
          className="h-12 rounded-full text-base font-bold"
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}
