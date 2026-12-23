import type React from 'react';
import { AdhkarIcon, MuslimIcon, QiblaIcon, QuranIcon, QuranRadioIcon, ShamHadithsIcon } from '@/Components/Icons/ProjectIcons';

// Single registry for the hub. A tool becomes reachable by adding one entry
// here and a matching route in routes/web.php — the tile grid and the docs read
// this list rather than restating the tools.
//
// Every tool lives at its own real URL under `/muslim/<slug>`, so a tool URL is
// shareable and renders on the server.
export interface ToolEntry {
  /** URL segment under /muslim (also the React key). */
  slug: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const TOOLS: ToolEntry[] = [
  {
    slug: 'prayer',
    title: 'مواقيت الصلاة',
    icon: MuslimIcon,
  },
  {
    slug: 'ramadan',
    title: 'إمساكية رمضان',
    icon: MuslimIcon,
  },
  {
    slug: 'qibla',
    title: 'بوصلة القبلة',
    icon: QiblaIcon,
  },
  {
    slug: 'adhkar',
    title: 'أذكار الصباح والمساء',
    icon: AdhkarIcon,
  },
  {
    slug: 'sham',
    title: 'أحاديث الشام',
    icon: ShamHadithsIcon,
  },
  {
    slug: 'quran',
    title: 'قارئ القرآن',
    icon: QuranIcon,
  },
  {
    slug: 'radio',
    title: 'إذاعة القرآن',
    icon: QuranRadioIcon,
  },
];

export function toolHref(slug: string): string {
  return `/muslim/${slug}`;
}
