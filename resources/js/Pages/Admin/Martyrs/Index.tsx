import { useEffect, useState } from 'react';
import { router } from '@inertiajs/react';
import { Edit3, Eye, EyeOff, Inbox, UserRound } from 'lucide-react';
import AdminLayout from '@/Components/admin/AdminLayout';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card } from '@/Components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/Components/ui/tabs';
import { martyrsAdminApi, type AdminMartyr } from '@/Domain/martyrs/api';
import { governorateLabel } from '@/Domain/martyrs/martyrs';
import SuggestionsReviewPanel from '@/Domain/suggestions/SuggestionsReviewPanel';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { useCan } from '@/Lib/useCan';
import EditMartyrDialog from './_components/EditMartyrDialog';

interface AdminMartyrsProps {
    martyrs: AdminMartyr[];
    pendingSuggestionsCount?: number;
}

type Tab = 'suggestions' | 'martyrs';

const countBadge = 'h-5 min-w-5 px-1.5 text-[11px] tabular-nums';
const tabClass = 'flex items-center gap-1.5 rounded-lg font-bold';

export default function MartyrsAdminIndex({ martyrs, pendingSuggestionsCount: initialPending = 0 }: AdminMartyrsProps) {
    const canEdit = useCan()('martyrs.edit');
    const [tab, setTab] = useState<Tab>('suggestions');
    const [pending, setPending] = useState(initialPending);
    const [editing, setEditing] = useState<AdminMartyr | null>(null);
    const [togglingSlug, setTogglingSlug] = useState<string | null>(null);

    useEffect(() => setPending(initialPending), [initialPending]);

    // An accepted suggestion adds a row here.
    const openList = (value: string) => {
        setTab(value as Tab);
        if (value === 'martyrs') router.reload({ only: ['martyrs'] });
    };

    const openTarget = (slug: string) => {
        const martyr = martyrs.find((candidate) => candidate.slug === slug);
        if (!martyr) {
            notify.info('هذا الاسم من السجل الثابت، ويُعدّل في ملف martyrs.json');
            return;
        }
        setTab('martyrs');
        if (canEdit) setEditing(martyr);
    };

    useEffect(() => {
        const slug = new URLSearchParams(window.location.search).get('edit');
        if (slug) openTarget(slug);
        // Run once on initial load to honour ?edit=<slug> deep links from the inbox.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const toggle = async (martyr: AdminMartyr) => {
        setTogglingSlug(martyr.slug);
        try {
            notify.success(await martyrsAdminApi.update(martyr.slug, { is_active: !martyr.is_active }));
            router.reload({ only: ['martyrs'] });
        } catch (err) {
            notify.error(apiErrorMessage(err, 'تعذّر تحديث حالة الظهور'));
        } finally {
            setTogglingSlug(null);
        }
    };

    return (
        <AdminLayout
            title="إدارة شهداء الثورة"
            subtitle="قبول اقتراح إضافة ينشر الاسم في الصفحة مباشرة. طلبات التصحيح والإزالة تُعالج يدوياً ثم تُقبل."
            activeSection="martyrs"
            publicHref="/martyrs"
            publicLabel="عرض شهداء الثورة"
        >
            <Tabs value={tab} onValueChange={openList} className="w-full">
                <TabsList className="grid w-full max-w-md grid-cols-2 rounded-xl bg-muted/60 p-1">
                    <TabsTrigger value="suggestions" className={tabClass}>
                        <Inbox className="size-4 max-sm:hidden" aria-hidden="true" />
                        <span>الاقتراحات</span>
                        {pending > 0 && <Badge className={countBadge}>{pending}</Badge>}
                    </TabsTrigger>
                    <TabsTrigger value="martyrs" className={tabClass}>
                        <UserRound className="size-4 max-sm:hidden" aria-hidden="true" />
                        <span>أضافهم الزوار</span>
                        <Badge variant="secondary" className={countBadge}>
                            {martyrs.length}
                        </Badge>
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="suggestions" className="mt-6">
                    <SuggestionsReviewPanel module="martyrs" canReview={canEdit} onPendingCountChange={setPending} onEditTarget={openTarget} />
                </TabsContent>

                <TabsContent value="martyrs" className="mt-6">
                    {martyrs.length === 0 ? (
                        <p className="text-sm text-muted-foreground">لم يُقبل أي اسم من الزوار بعد.</p>
                    ) : (
                        <Card className="overflow-hidden">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>الاسم</TableHead>
                                        <TableHead>المحافظة</TableHead>
                                        <TableHead>تاريخ الاستشهاد</TableHead>
                                        <TableHead className="text-end">إجراءات</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {martyrs.map((martyr) => (
                                        <TableRow key={martyr.slug} className={martyr.is_active ? undefined : 'bg-muted/35'}>
                                            <TableCell className="min-w-48">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="font-semibold text-foreground">{martyr.name}</span>
                                                    {!martyr.is_active && <Badge variant="outline">مخفي</Badge>}
                                                </div>
                                                {martyr.role && <div className="text-xs text-muted-foreground">{martyr.role}</div>}
                                            </TableCell>
                                            <TableCell className="text-sm">{governorateLabel(martyr.governorate) ?? '—'}</TableCell>
                                            <TableCell className="text-sm">{martyr.died_on ?? '—'}</TableCell>
                                            <TableCell className="text-end">
                                                {canEdit && (
                                                    <div className="inline-flex items-center gap-1">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            onClick={() => setEditing(martyr)}
                                                            aria-label={`تعديل: ${martyr.name}`}
                                                            title="تعديل"
                                                        >
                                                            <Edit3 className="size-4" aria-hidden="true" />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            disabled={togglingSlug === martyr.slug}
                                                            onClick={() => toggle(martyr)}
                                                            aria-label={`${martyr.is_active ? 'إخفاء' : 'إظهار'}: ${martyr.name}`}
                                                            title={martyr.is_active ? 'إخفاء' : 'إظهار'}
                                                        >
                                                            {martyr.is_active ? (
                                                                <Eye className="size-4" aria-hidden="true" />
                                                            ) : (
                                                                <EyeOff className="size-4" aria-hidden="true" />
                                                            )}
                                                        </Button>
                                                    </div>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </Card>
                    )}
                </TabsContent>
            </Tabs>

            {editing && <EditMartyrDialog key={editing.slug} martyr={editing} onClose={() => setEditing(null)} />}
        </AdminLayout>
    );
}
