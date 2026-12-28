import { useEffect, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import { ExternalLink } from 'lucide-react';
import AdminLayout from '@/Components/admin/AdminLayout';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import SuggestionsReviewPanel from '@/Domain/suggestions/SuggestionsReviewPanel';
import { useCan } from '@/Lib/useCan';

interface AdminJusticeProps {
    pendingSuggestionsCount?: number;
}

export default function JusticeAdminIndex({ pendingSuggestionsCount = 0 }: AdminJusticeProps) {
    const canReview = useCan()('justice.edit');
    const [pending, setPending] = useState(pendingSuggestionsCount);

    useEffect(() => setPending(pendingSuggestionsCount), [pendingSuggestionsCount]);

    return (
        <AdminLayout
            title="العدالة الانتقالية"
            subtitle="مراجعة اقتراحات الإضافة وبلاغات الأخطاء الواردة لقسم العدالة الانتقالية. تُطبَّق التعديلات المعتمدة على ملف البيانات resources/data/justice.json."
            activeSection="justice"
            actions={
                <div className="flex items-center gap-2">
                    <Badge
                        variant={pending > 0 ? 'default' : 'secondary'}
                        className="tabular-nums"
                        dir="ltr"
                    >
                        {pending}
                    </Badge>
                    <Button asChild variant="outline" size="sm" className="gap-1.5">
                        <Link href="/justice">
                            عرض الصفحة العامة
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                    </Button>
                </div>
            }
        >
            <Head title="إدارة العدالة الانتقالية" />

            <SuggestionsReviewPanel
                module="justice"
                canReview={canReview}
                onPendingCountChange={setPending}
            />
        </AdminLayout>
    );
}
