import { useEffect, useState } from 'react';
import { Link } from '@inertiajs/react';
import { InstallSteps } from '@/Components/InstallCard';
import { PageHeader, ReaderLayout } from '@/Components/layout';
import { Alert, AlertDescription } from '@/Components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { Switch } from '@/Components/ui/switch';
import { GOVERNORATES } from '@/Domain/geography/governorates';
import { readLocationPreference } from '@/Domain/location/preference';
import { pushSupport, readPushChoice, savePushChoice, type PushChoice, type PushSupport } from '@/Domain/push/push';
import { PUSH_TOPICS } from '@/Domain/push/topics';
import MainLayout from '@/Layouts/MainLayout';
import { notify } from '@/Lib/notify';

/** Why the switches are off, or null when the visitor can use them. */
function Obstacle({ support, publicKey }: { support: PushSupport; publicKey: string | null }) {
    if (support.state === 'needs-install') {
        return (
            <Alert role="status" className="block space-y-2">
                <p className="font-semibold">أضف الموقع إلى شاشتك الرئيسية أولاً، ثم افتحه من أيقونته وعُد إلى هذه الصفحة.</p>
                <InstallSteps guide={support.guide} />
            </Alert>
        );
    }

    const message =
        support.state === 'unsupported'
            ? 'هذا المتصفح لا يدعم الإشعارات. جرّب متصفحاً آخر.'
            : support.state === 'blocked'
              ? 'الإشعارات محظورة لهذا الموقع. اسمح بها من إعدادات الموقع في متصفحك، ثم أعد تحميل الصفحة.'
              : publicKey === null
                ? 'الإشعارات غير متاحة حالياً.'
                : null;
    if (message === null) return null;

    return (
        <Alert role="status" variant="warning">
            <AlertDescription>{message}</AlertDescription>
        </Alert>
    );
}

export default function Notifications({ publicKey }: { publicKey: string | null }) {
    // Null until mounted: only the browser knows, and SSR must render the same page.
    const [support, setSupport] = useState<PushSupport | null>(null);
    const [choice, setChoice] = useState<PushChoice>({ topics: [], governorate: null });
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        setSupport(pushSupport());
        const stored = readPushChoice();
        setChoice({
            topics: stored?.topics ?? [],
            governorate: stored?.governorate ?? readLocationPreference().city,
        });
    }, []);

    const disabled = support?.state !== 'ready' || publicKey === null || saving;

    const save = async (next: PushChoice) => {
        if (publicKey === null) return;
        const previous = choice;
        setChoice(next);
        setSaving(true);
        try {
            if (await savePushChoice(next, publicKey)) {
                notify.success('حُفظت إشعاراتك.');
            } else {
                setChoice(previous);
                notify.error('لم تسمح بالإشعارات، فلم يُحفظ اختيارك.');
            }
        } catch {
            setChoice(previous);
            notify.error('تعذّر حفظ إشعاراتك. حاول مرة أخرى.');
        } finally {
            setSupport(pushSupport());
            setSaving(false);
        }
    };

    const toggle = (id: string, on: boolean) =>
        save({ ...choice, topics: on ? [...choice.topics, id] : choice.topics.filter((topic) => topic !== id) });

    return (
        <MainLayout>
            <PageHeader
                width="narrow"
                divider
                title="الإشعارات"
                description="اختر ما تريد أن يصلك على هذا الجهاز. لا تحتاج إلى حساب، ويمكنك إيقافها من هنا متى شئت."
            />
            <ReaderLayout>
                {support && <Obstacle support={support} publicKey={publicKey} />}

                <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                    {PUSH_TOPICS.map((topic) => {
                        const on = choice.topics.includes(topic.id);
                        return (
                            <li key={topic.id} className="space-y-3 p-4">
                                <div className="flex items-center justify-between gap-4">
                                    <div className="min-w-0">
                                        <h2 id={`topic-${topic.id}`} className="font-semibold text-foreground">
                                            <Link href={topic.href} className="hover:underline">
                                                {topic.title}
                                            </Link>
                                        </h2>
                                        <p id={`topic-${topic.id}-about`} className="mt-0.5 text-sm text-muted-foreground">
                                            {topic.description}
                                        </p>
                                    </div>
                                    <Switch
                                        checked={on}
                                        disabled={disabled}
                                        onCheckedChange={(checked) => void toggle(topic.id, checked)}
                                        aria-labelledby={`topic-${topic.id}`}
                                        aria-describedby={`topic-${topic.id}-about`}
                                    />
                                </div>
                                {topic.id === 'prayer' && (
                                    <Select
                                        value={choice.governorate ?? undefined}
                                        disabled={disabled}
                                        onValueChange={(governorate) => {
                                            const next = { ...choice, governorate };
                                            // Nothing to save until the topic is on.
                                            if (on) void save(next);
                                            else setChoice(next);
                                        }}
                                    >
                                        <SelectTrigger aria-label="محافظة مواقيت الصلاة" className="w-full sm:w-56">
                                            <SelectValue placeholder="اختر المحافظة" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {GOVERNORATES.map((governorate) => (
                                                <SelectItem key={governorate.id} value={governorate.id}>
                                                    {governorate.nameAr}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </ReaderLayout>
        </MainLayout>
    );
}
