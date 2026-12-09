import { usePage } from '@inertiajs/react';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import type { MonthlyPrayerCalendar } from '@/Domain/prayer/ramadan';
import PrayerCalendarShareCard from './PrayerCalendarShareCard';

interface SharePrayerCalendarDialogProps {
  calendar: MonthlyPrayerCalendar;
  citySlug?: string | null;
  cityName: string;
  todayIso?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Share dialog for the monthly prayer timetable; renders `PrayerCalendarShareCard`. */
export default function SharePrayerCalendarDialog({
  calendar,
  citySlug,
  cityName,
  todayIso,
  open,
  onOpenChange,
}: SharePrayerCalendarDialogProps) {
  const { seo } = usePage().props as { seo?: { canonical?: string } };
  const slug = citySlug || 'damascus';
  const filename = `prayer-calendar-${slug}-${calendar.year}-${String(calendar.month).padStart(2, '0')}.png`;
  const shareUrl = (seo?.canonical ?? `syrian.zone/muslim/prayer${citySlug ? `/${citySlug}` : ''}`).replace(/^https?:\/\//, '');

  return (
    <ShareImageDialog
      open={open}
      onOpenChange={onOpenChange}
      title="تصدير روزنامة المواقيت"
      description={`صورة جدول مواقيت الصلاة لشهر ${calendar.month_ar} ${calendar.year} في ${cityName}.`}
      filename={filename}
      shareTitle={`روزنامة مواقيت الصلاة في ${cityName} — ${calendar.month_ar} ${calendar.year}`}
      defaultFormat="square"
      previewMaxWidth={480}
      analyticsModule="muslim-prayer-calendar"
      renderCard={({ themeId, cardRef }) => (
        <PrayerCalendarShareCard
          ref={cardRef}
          calendar={calendar}
          cityName={cityName}
          todayIso={todayIso}
          shareUrl={shareUrl}
          themeId={themeId}
        />
      )}
    />
  );
}
