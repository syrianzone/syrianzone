import { useState, type ReactNode } from 'react';
import { BadgeCheck, ChevronDown, Copy, ExternalLink, Share2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { hadithCitation, splitMentions, stripTashkeel, type NumberedHadith } from '@/Domain/shamHadiths/data';
import { copyText } from '@/Lib/copy';
import { cn } from '@/Lib/utils';
import { shareOrCopy } from '@/Lib/webShare';
import StarMedallion from './StarMedallion';

/** Up to about three lines at the default size: centred like a verse. */
const SHORT_TEXT = 160;

interface Props {
  hadith: NumberedHadith;
  tashkeel: boolean;
}

function HadithText({ text, tashkeel }: { text: string; tashkeel: boolean }) {
  return splitMentions(tashkeel ? text : stripTashkeel(text)).map((segment, index) =>
    segment.mention ? (
      <mark key={index} className="bg-transparent font-bold text-primary">
        {segment.text}
      </mark>
    ) : (
      segment.text
    ),
  );
}

function ReferenceRow({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cn('flex gap-2', wide && 'sm:col-span-2')}>
      <dt className="w-14 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 font-medium text-foreground">{children}</dd>
    </div>
  );
}

export default function HadithCard({ hadith, tashkeel }: Props) {
  const [expanded, setExpanded] = useState(false);
  const textId = `${hadith.id}-text`;
  const titleId = `${hadith.id}-title`;
  const showExcerpt = Boolean(hadith.excerpt) && !expanded;
  const isShort = hadith.text.length <= SHORT_TEXT;

  const share = () =>
    shareOrCopy(
      {
        title: hadith.title,
        text: hadith.title,
        url: `${window.location.origin}/muslim/sham#${hadith.id}`,
      },
      { successMessage: 'تم نسخ رابط الحديث' },
    );

  return (
    <article
      id={hadith.id}
      aria-labelledby={titleId}
      className="relative scroll-mt-[calc(var(--sz-navbar-h)+6.5rem)] rounded-2xl border border-border bg-card/70 px-4 pb-4 pt-9 transition-colors target:border-primary/60 target:ring-2 target:ring-primary/25 sm:px-7 sm:pb-5"
    >
      <span className="absolute inset-x-0 -top-6 flex justify-center">
        <StarMedallion value={hadith.position} />
      </span>

      <h3 id={titleId} className="text-balance text-center text-base font-bold text-foreground">
        {hadith.title}
      </h3>

      <blockquote cite={hadith.url} id={textId} className="mt-3">
        {showExcerpt && <p className="mb-1 text-xs text-muted-foreground">مقطع من الحديث</p>}
        <p
          className={cn(
            'text-[length:var(--hadith-size)] font-medium leading-[2.1] text-foreground [overflow-wrap:anywhere]',
            isShort && 'text-balance text-center',
          )}
        >
          {showExcerpt && '…\u00A0'}
          <HadithText text={showExcerpt ? hadith.excerpt! : hadith.text} tashkeel={tashkeel} />
          {showExcerpt && '\u00A0…'}
        </p>
      </blockquote>

      {hadith.excerpt && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={expanded}
          aria-controls={textId}
          onClick={() => setExpanded((open) => !open)}
          className="mt-3 h-10 gap-1.5 rounded-xl"
        >
          <span>{expanded ? 'عرض المقطع فقط' : 'اقرأ الحديث كاملاً'}</span>
          <ChevronDown
            className={cn('h-4 w-4 transition-transform motion-reduce:transition-none', expanded && 'rotate-180')}
            aria-hidden="true"
          />
        </Button>
      )}

      <dl className="mt-5 grid gap-x-6 gap-y-1.5 border-t border-border pt-4 text-[13px] leading-6 sm:grid-cols-2">
        <ReferenceRow label="الراوي">{hadith.narrator}</ReferenceRow>
        <ReferenceRow label="المحدّث">{hadith.scholar}</ReferenceRow>
        <ReferenceRow label="المصدر">
          {hadith.source} <bdi className="tabular-nums">({hadith.number})</bdi>
        </ReferenceRow>
        <ReferenceRow label="الحكم">
          <span className="inline-flex items-center gap-1 font-bold text-success">
            <BadgeCheck className="h-4 w-4" aria-hidden="true" />
            {hadith.grade}
          </span>
        </ReferenceRow>
        {hadith.takhrij && (
          <ReferenceRow label="التخريج" wide>
            {hadith.takhrij}
          </ReferenceRow>
        )}
      </dl>

      <div className="mt-3 flex flex-wrap items-center gap-1">
        <Button asChild variant="ghost" size="sm" className="-ms-2 h-10 gap-1.5 px-2 text-xs text-muted-foreground">
          <a href={hadith.url} target="_blank" rel="noopener noreferrer" aria-label={`${hadith.title} على الدرر السنية`}>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>على الدرر السنية</span>
          </a>
        </Button>
        <span className="ms-auto flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => copyText(hadithCitation(hadith), { successMessage: 'تم نسخ الحديث مع مصدره' })}
            aria-label={`نسخ الحديث مع مصدره: ${hadith.title}`}
            className="h-10 gap-1.5 px-2.5 text-xs text-muted-foreground"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>نسخ</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={share}
            aria-label={`مشاركة رابط الحديث: ${hadith.title}`}
            className="h-10 gap-1.5 px-2.5 text-xs text-muted-foreground"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>مشاركة</span>
          </Button>
        </span>
      </div>
    </article>
  );
}
