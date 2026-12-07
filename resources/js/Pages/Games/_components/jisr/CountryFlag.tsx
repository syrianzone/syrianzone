import React from 'react';
import { cn } from '@/Lib/utils';
import { countryFlagEmoji, SYRIAN_FLAG_SVG_URL } from '../../_lib/jisr/flags';

interface CountryFlagProps {
  code: string;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { img: string; emoji: string }> = {
  sm: { img: 'h-3.5 w-5 rounded-[2px]', emoji: 'text-base leading-none' },
  md: { img: 'h-4 w-6 rounded-[3px]', emoji: 'text-lg leading-none' },
  lg: { img: 'h-6 w-9 rounded-[4px]', emoji: 'text-2xl leading-none' },
};

/**
 * Renders the Syrian Zone official 3-star SVG flag for Syria (`SY`), and a
 * lightweight Unicode flag emoji for all other countries/territories.
 */
export default function CountryFlag({ code, className, size = 'md' }: CountryFlagProps) {
  const styles = SIZE_CLASSES[size];
  if (code === 'SY') {
    return (
      <img
        src={SYRIAN_FLAG_SVG_URL}
        alt=""
        aria-hidden="true"
        className={cn(
          'inline-block shrink-0 border border-border/50 object-cover align-middle',
          styles.img,
          className,
        )}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex shrink-0 items-center justify-center select-none', styles.emoji, className)}
    >
      {countryFlagEmoji(code)}
    </span>
  );
}
