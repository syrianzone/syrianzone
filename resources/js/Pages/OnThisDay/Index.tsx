import MainLayout from '@/Layouts/MainLayout';
import { PageHeader, ReaderLayout } from '@/Components/layout';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { Button } from '@/Components/ui/button';
import { Card } from '@/Components/ui/card';
import { formatGregorianSyrianShort, SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';

interface HistoricalEvent {
    /** `YYYY-MM-DD` */
    date: string;
    title: string;
    body: string;
    sources: Array<{ name: string; url: string }>;
}

function EventList({ events }: { events: HistoricalEvent[] }) {
    return (
        <ul role="list" className="divide-y divide-border">
            {events.map((event) => (
                <li key={`${event.date}-${event.title}`} className="py-4 leading-relaxed">
                    <p className="text-sm font-medium tabular-nums text-primary">{formatGregorianSyrianShort(event.date)}</p>
                    <h3 className="font-semibold text-foreground">{event.title}</h3>
                    <p className="text-foreground">{event.body}</p>
                    <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                        <span>المصادر:</span>
                        {event.sources.map((source) => (
                            <a
                                key={source.url}
                                href={source.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-sm underline underline-offset-4 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                {source.name}
                            </a>
                        ))}
                    </p>
                </li>
            ))}
        </ul>
    );
}

/** «في مثل هذا اليوم»: today's anniversaries, then every event by month. `today` is the date in Syria. */
export default function OnThisDay({ today, events }: { today: string; events: HistoricalEvent[] }) {
    const calendarOrder = [...events].sort(
        (first, second) => first.date.slice(5).localeCompare(second.date.slice(5)) || first.date.localeCompare(second.date),
    );
    const todayEvents = calendarOrder.filter((event) => event.date.slice(5) === today.slice(5));
    const months = SYRIAN_MONTHS_AR.map((label, index) => ({
        id: `month-${index + 1}`,
        label,
        events: calendarOrder.filter((event) => Number(event.date.slice(5, 7)) === index + 1),
    })).filter((month) => month.events.length > 0);

    return (
        <MainLayout>
            <PageHeader
                width="narrow"
                divider
                title="في مثل هذا اليوم"
                description="أحداث من تاريخ سوريا وثورتها في ذكراها السنوية، مع مصادرها."
            />
            <ReaderLayout>
                <section aria-labelledby="today">
                    <Card className="p-4 md:p-6">
                        <SectionHeading id="today">اليوم، {formatGregorianSyrianShort(today)}</SectionHeading>
                        {todayEvents.length > 0 ? (
                            <EventList events={todayEvents} />
                        ) : (
                            <p className="mt-3 text-muted-foreground">لا يوجد حدث مسجّل في مثل هذا اليوم.</p>
                        )}
                    </Card>
                </section>

                <nav aria-label="الانتقال إلى شهر">
                    <ul role="list" className="flex flex-wrap gap-2">
                        {months.map((month) => (
                            <li key={month.id}>
                                <Button variant="outline" size="sm" asChild>
                                    <a href={`#${month.id}`}>{month.label}</a>
                                </Button>
                            </li>
                        ))}
                    </ul>
                </nav>

                {months.map((month) => (
                    <section key={month.id} id={month.id} aria-labelledby={`${month.id}-heading`} className="scroll-mt-24">
                        <SectionHeading id={`${month.id}-heading`}>{month.label}</SectionHeading>
                        <EventList events={month.events} />
                    </section>
                ))}
            </ReaderLayout>
        </MainLayout>
    );
}
