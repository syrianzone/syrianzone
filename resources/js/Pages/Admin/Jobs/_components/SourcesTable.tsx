import { ExternalLink } from 'lucide-react';
import { Badge } from '@/Components/ui/badge';
import { Card } from '@/Components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import type { AdminJobSource } from '@/Domain/jobs/api';
import { formatSyrianDateTime } from '@/Lib/syrian-date';

/** How the last daily check of every official page went. */
export function SourcesTable({ sources }: { sources: readonly AdminJobSource[] }) {
    return (
        <Card className="overflow-hidden">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>الصفحة</TableHead>
                        <TableHead>الحالة</TableHead>
                        <TableHead>الوظائف المفتوحة</TableHead>
                        <TableHead>آخر قراءة ناجحة</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {sources.map((source) => (
                        <TableRow key={source.key}>
                            <TableCell className="min-w-0">
                                <a
                                    href={source.page_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 font-semibold text-foreground underline-offset-2 hover:underline"
                                >
                                    <span>{source.organization}</span>
                                    <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                    <span className="sr-only">(يُفتح في نافذة جديدة)</span>
                                </a>
                                {source.error && (
                                    <p dir="ltr" className="mt-1 text-end text-xs text-muted-foreground">
                                        {source.error}
                                    </p>
                                )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                                {source.error ? (
                                    <Badge variant="destructive">تعذّرت القراءة</Badge>
                                ) : source.checked_at ? (
                                    <Badge variant="success">سليمة</Badge>
                                ) : (
                                    <Badge variant="outline">لم تُقرأ بعد</Badge>
                                )}
                            </TableCell>
                            <TableCell className="tabular-nums">{source.open_count}</TableCell>
                            <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                                {source.succeeded_at ? formatSyrianDateTime(source.succeeded_at) : '—'}
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </Card>
    );
}
