import { useState, type CSSProperties } from 'react';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { SectionCredit } from '@/Components/SectionCredit';
import { FilterChip } from '@/Components/ui/filter-chip';
import {
  SHAM_HADITH_GROUPS,
  SHAM_HADITH_SOURCE,
  SHAM_HADITHS,
  type ShamThemeKey,
} from '@/Domain/shamHadiths/data';
import { HADITH_TEXT_SIZES, useHadithPrefs } from '@/Domain/shamHadiths/prefs';
import MainLayout from '@/Layouts/MainLayout';
import MuslimShell from '../_components/MuslimShell';
import HadithCard from './_components/HadithCard';
import ReadingBar from './_components/ReadingBar';

export default function ShamHadithsPage() {
  const { prefs, updatePrefs } = useHadithPrefs();
  const [theme, setTheme] = useState<ShamThemeKey | null>(null);
  const groups = theme ? SHAM_HADITH_GROUPS.filter((group) => group.key === theme) : SHAM_HADITH_GROUPS;

  return (
    <MainLayout>
      <MuslimShell title="أحاديث الشام" width="narrow">
        {/* The credit closes the page, so it takes back most of the shell's room below. */}
        <div className="-mb-10 space-y-5">
          <p className="text-sm leading-7 text-muted-foreground">
            {SHAM_HADITHS.length} حديثاً صحيحاً ذُكر فيها الشام أو دمشق أو غوطتها، ومع كل حديث راويه ومصدره وتخريجه وحكم
            المحدّث عليه.
          </p>

          <div role="group" aria-label="موضوع الأحاديث" className="flex flex-wrap gap-2">
            <FilterChip active={theme === null} onClick={() => setTheme(null)} className="min-h-10 gap-1.5 px-3.5">
              الكل <span className="tabular-nums">{SHAM_HADITHS.length}</span>
            </FilterChip>
            {SHAM_HADITH_GROUPS.map((group) => (
              <FilterChip
                key={group.key}
                active={theme === group.key}
                onClick={() => setTheme(group.key)}
                className="min-h-10 gap-1.5 px-3.5"
              >
                {group.title} <span className="tabular-nums">{group.hadiths.length}</span>
              </FilterChip>
            ))}
          </div>

          <ReadingBar prefs={prefs} onChange={updatePrefs} />

          <div
            className="space-y-10 pt-2"
            style={{ '--hadith-size': `${HADITH_TEXT_SIZES[prefs.size]}rem` } as CSSProperties}
          >
            {groups.map((group) => (
              <section key={group.key} aria-labelledby={`theme-${group.key}`}>
                <SectionHeading id={`theme-${group.key}`}>{group.title}</SectionHeading>
                {/* The line between two stars reads as one strand, like prayer beads. */}
                <ol className="mt-10">
                  {group.hadiths.map((hadith) => (
                    <li
                      key={hadith.id}
                      className="relative pb-12 before:absolute before:bottom-0 before:start-1/2 before:h-12 before:w-px before:bg-border last:pb-0 last:before:hidden"
                    >
                      <HadithCard hadith={hadith} tashkeel={prefs.tashkeel} />
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>

          <p className="border-t border-border pt-5 text-xs leading-6 text-muted-foreground">
            النصوص والأحكام والتخريج من{' '}
            <a
              href={SHAM_HADITH_SOURCE.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-foreground underline underline-offset-4 hover:text-primary"
            >
              {SHAM_HADITH_SOURCE.name}
            </a>
            . إذا تعدّدت الروايات المتقاربة في المعنى ذُكرت واحدة منها.
          </p>

          <SectionCredit by="mohamadNour" />
        </div>
      </MuslimShell>
    </MainLayout>
  );
}
