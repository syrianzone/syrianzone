import { forwardRef } from 'react';
import BrandShareFrame, {
  MADAR_DISPLAY_FONT,
  MADAR_DISPLAY_WEIGHT,
  MADAR_MONO_FONT,
  ShareFacts,
  ShareNode,
} from '@/Components/share/BrandShareFrame';
import type { MonthlyPrayerCalendar, MonthlyPrayerDay } from '@/Domain/prayer/ramadan';

interface Props {
  calendar: MonthlyPrayerCalendar;
  cityName: string;
  todayIso?: string | null;
  shareUrl: string;
  themeId: string;
}

const PRAYER_COLUMNS = [
  { key: 'Fajr', label: 'الفجر' },
  { key: 'Sunrise', label: 'الشروق' },
  { key: 'Dhuhr', label: 'الظهر' },
  { key: 'Asr', label: 'العصر' },
  { key: 'Maghrib', label: 'المغرب' },
  { key: 'Isha', label: 'العشاء' },
] as const;

function hijriSpanLabel(days: MonthlyPrayerDay[]): string | null {
  const entries: Array<{ month: string; year: string }> = [];
  for (const day of days) {
    if (!day.hijri_month || !day.hijri_year) continue;
    const prev = entries[entries.length - 1];
    if (!prev || prev.month !== day.hijri_month || prev.year !== day.hijri_year) {
      entries.push({ month: day.hijri_month, year: day.hijri_year });
    }
  }
  if (entries.length === 0) return null;
  if (entries.length === 1) {
    return `${entries[0].month} ${entries[0].year} هـ`;
  }
  const first = entries[0];
  const last = entries[entries.length - 1];
  if (first.year === last.year) {
    return `${first.month} – ${last.month} ${last.year} هـ`;
  }
  return `${first.month} ${first.year} – ${last.month} ${last.year} هـ`;
}

/**
 * Branded monthly prayer timetable card rendered with inline Madar tokens so
 * `html2canvas-pro` captures crisp Arabic typography and tabular timings.
 */
const PrayerCalendarShareCard = forwardRef<HTMLDivElement, Props>(function PrayerCalendarShareCard(
  { calendar, cityName, todayIso, shareUrl, themeId },
  ref,
) {
  const hijriSpan = hijriSpanLabel(calendar.days);

  return (
    <BrandShareFrame
      ref={ref}
      id="prayer-calendar-share-card"
      themeId={themeId}
      moduleLabel="مواقيت الصلاة"
      shareUrl={shareUrl}
      footerLabel="رابطة العالم الإسلامي · توقيت دمشق (24 ساعة)"
      format="landscape"
      width={720}
    >
      {(tokens) => {
        const zebraBg = tokens.isDark ? 'rgba(255, 255, 255, 0.025)' : 'rgba(23, 26, 46, 0.025)';
        const todayBg = `rgba(${tokens.primaryRgb}, ${tokens.isDark ? 0.18 : 0.11})`;

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, color: tokens.ink }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <ShareFacts
                tokens={tokens}
                items={[
                  `${calendar.month_ar} ${calendar.year}`,
                  hijriSpan,
                  `${calendar.days.length} يوماً`,
                ]}
              />
              <h2
                style={{
                  fontFamily: MADAR_DISPLAY_FONT,
                  fontWeight: MADAR_DISPLAY_WEIGHT,
                  fontSize: 28,
                  lineHeight: 1.25,
                  color: tokens.ink,
                  margin: 0,
                }}
              >
                روزنامة مواقيت الصلاة في {cityName}
              </h2>
            </div>

            <div
              style={{
                borderRadius: 14,
                border: `1px solid ${tokens.border}`,
                backgroundColor: tokens.card,
                overflow: 'hidden',
              }}
            >
              <table
                dir="rtl"
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: 12,
                  lineHeight: 1.35,
                }}
              >
                <thead>
                  <tr
                    style={{
                      backgroundColor: tokens.mutedSurface,
                      borderBottom: `1px solid ${tokens.border}`,
                    }}
                  >
                    <th
                      scope="col"
                      style={{
                        textAlign: 'right',
                        padding: '8px 12px',
                        fontWeight: 700,
                        fontSize: 11.5,
                        color: tokens.muted,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      التاريخ
                    </th>
                    <th
                      scope="col"
                      style={{
                        textAlign: 'right',
                        padding: '8px 8px',
                        fontWeight: 700,
                        fontSize: 11.5,
                        color: tokens.muted,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      اليوم
                    </th>
                    {PRAYER_COLUMNS.map((col) => (
                      <th
                        key={col.key}
                        scope="col"
                        style={{
                          textAlign: 'center',
                          padding: '8px 6px',
                          fontWeight: 700,
                          fontSize: 11.5,
                          color: tokens.muted,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {calendar.days.map((day, index) => {
                    const isToday = Boolean(todayIso && todayIso === day.date);
                    const isFriday = day.weekday_ar === 'الجمعة';
                    const rowBg = isToday ? todayBg : index % 2 === 1 ? zebraBg : 'transparent';

                    return (
                      <tr
                        key={day.date}
                        style={{
                          backgroundColor: rowBg,
                          borderBottom: index < calendar.days.length - 1 ? `1px solid ${tokens.border}` : 'none',
                        }}
                      >
                        <td
                          style={{
                            padding: '5px 12px',
                            whiteSpace: 'nowrap',
                            textAlign: 'right',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {isToday && <ShareNode size={6} color={tokens.primary} />}
                            <span
                              style={{
                                fontWeight: isToday ? 800 : 700,
                                color: isToday ? tokens.primary : tokens.ink,
                              }}
                            >
                              {day.gregorian_day} {calendar.month_ar}
                            </span>
                            {day.hijri_day && day.hijri_month && (
                              <span
                                style={{
                                  fontSize: 10.5,
                                  color: tokens.muted,
                                }}
                              >
                                {day.hijri_day} {day.hijri_month}
                              </span>
                            )}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: '5px 8px',
                            whiteSpace: 'nowrap',
                            textAlign: 'right',
                            fontWeight: isToday || isFriday ? 700 : 500,
                            color: isToday ? tokens.primary : isFriday ? tokens.ink : tokens.muted,
                          }}
                        >
                          {day.weekday_ar}
                        </td>
                        {PRAYER_COLUMNS.map((col) => (
                          <td
                            key={col.key}
                            dir="ltr"
                            style={{
                              padding: '5px 6px',
                              textAlign: 'center',
                              fontFamily: MADAR_MONO_FONT,
                              fontVariantNumeric: 'tabular-nums',
                              fontWeight: isToday ? 700 : 600,
                              color: isToday ? tokens.primary : tokens.ink,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {day.timings[col.key] ?? '--:--'}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      }}
    </BrandShareFrame>
  );
});

export default PrayerCalendarShareCard;
