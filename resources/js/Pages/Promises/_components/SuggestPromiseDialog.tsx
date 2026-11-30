import { useEffect, useRef, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { SubmissionSignInPrompt } from '@/Components/auth/SubmissionSignInPrompt';
import { Button } from '@/Components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { Textarea } from '@/Components/ui/textarea';
import { promisesApi } from '@/Domain/promises/api';
import SpeakerPicker from '@/Domain/promises/SpeakerPicker';
import { VENUE_LABEL } from '@/Domain/promises/status';
import type { SpeakerOption } from '@/Domain/promises/types';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { CheckCircle2, Loader2, Plus, Trash2 } from 'lucide-react';

export interface SuggestPromiseMeta {
    venues: string[];
    earliestDate: string;
    today: string;
}

interface SuggestPromiseDialogProps extends SuggestPromiseMeta {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    redirectPath?: string;
}

const MAX_SOURCES = 5;

interface SourceRow {
    id: number;
    url: string;
}

interface FormState {
    speaker: SpeakerOption | null;
    newSpeaker: boolean;
    speakerName: string;
    speakerTitle: string;
    title: string;
    quote: string;
    statementDate: string;
    venue: string;
    deadlineWording: string;
    sources: SourceRow[];
    note: string;
}

const emptyForm = (): FormState => ({
    speaker: null,
    newSpeaker: false,
    speakerName: '',
    speakerTitle: '',
    title: '',
    quote: '',
    statementDate: '',
    venue: 'other',
    deadlineWording: '',
    sources: [{ id: 0, url: '' }],
    note: '',
});

export default function SuggestPromiseDialog({
    open,
    onOpenChange,
    venues,
    earliestDate,
    today,
    redirectPath = '/promises?suggest=1',
}: SuggestPromiseDialogProps) {
    const { auth } = usePage().props as { auth?: { user?: { id: number } | null } };
    const user = auth?.user ?? null;

    const [form, setForm] = useState<FormState>(emptyForm);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);
    const [done, setDone] = useState(false);
    const doneRef = useRef<HTMLDivElement>(null);
    const formRef = useRef<HTMLFormElement>(null);
    const [failedSubmit, setFailedSubmit] = useState(0);

    const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
    const sourceError = (i: number) => errors[`source_urls.${i}`];
    const nextSourceId = useRef(1);
    const sourceInputs = useRef(new Map<number, HTMLInputElement>());
    const focusSourceId = useRef<number | null>(null);

    useEffect(() => {
        if (!open) return;
        setForm(emptyForm());
        setErrors({});
        setDone(false);
    }, [open]);

    useEffect(() => {
        if (focusSourceId.current === null) return;
        sourceInputs.current.get(focusSourceId.current)?.focus();
        focusSourceId.current = null;
    }, [form.sources]);

    useEffect(() => {
        if (done) doneRef.current?.focus();
    }, [done]);

    useEffect(() => {
        if (!failedSubmit) return;
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }, [failedSubmit]);

    const addSource = () => {
        const id = nextSourceId.current;
        nextSourceId.current = id + 1;
        set('sources', [...form.sources, { id, url: '' }]);
    };

    const removeSource = (i: number) => {
        const remaining = form.sources.filter((_, j) => j !== i);
        focusSourceId.current = remaining[Math.min(i, remaining.length - 1)]?.id ?? null;
        set('sources', remaining);
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setErrors({});
        try {
            await promisesApi.suggest({
                speaker_ref: form.newSpeaker ? null : form.speaker?.ref ?? null,
                speaker_name: form.newSpeaker ? form.speakerName : null,
                speaker_title: form.newSpeaker ? form.speakerTitle || null : null,
                title: form.title,
                quote: form.quote,
                statement_date: form.statementDate,
                statement_venue: form.venue,
                deadline_wording: form.deadlineWording || null,
                source_urls: form.sources.map((s) => s.url.trim()).filter(Boolean),
                note: form.note || null,
            });
            setDone(true);
        } catch (err) {
            setErrors(apiFieldErrors(err));
            setFailedSubmit((n) => n + 1);
            notify.error(apiErrorMessage(err, 'تعذّر إرسال الاقتراح'));
        } finally {
            setSaving(false);
        }
    };

    const startOver = () => {
        setForm(emptyForm());
        setErrors({});
        setDone(false);
    };

    const isDirty =
        form.speaker !== null ||
        form.speakerName.trim() !== '' ||
        form.speakerTitle.trim() !== '' ||
        form.title.trim() !== '' ||
        form.quote.trim() !== '' ||
        form.statementDate !== '' ||
        form.deadlineWording.trim() !== '' ||
        form.note.trim() !== '' ||
        form.sources.some((s) => s.url.trim() !== '');

    const handleOpenChange = async (next: boolean) => {
        if (!next && user && !done && !saving && isDirty) {
            const ok = await confirmDialog({
                title: 'إغلاق دون إرسال؟',
                description: 'سيتم تجاهل ما أدخلته.',
                destructive: true,
                confirmText: 'تجاهل وإغلاق',
                cancelText: 'متابعة',
            });
            if (!ok) return;
        }
        onOpenChange(next);
    };

    return (
        <Dialog open={open} onOpenChange={(next) => void handleOpenChange(next)}>
            <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
                <DialogHeader className="text-start">
                    <DialogTitle>اقترح وعداً</DialogTitle>
                    <DialogDescription>
                        سمعت مسؤولاً يعد بشيء علناً منذ 8 كانون الأول 2024؟ أرسله مع رابط المصدر، وسيتحقق منه المحررون قبل إضافته إلى العداد.
                    </DialogDescription>
                </DialogHeader>

                {!user ? (
                    <SubmissionSignInPrompt
                        message="سجّل الدخول لإرسال اقتراح وعد جديد، حتى نتمكن من مراجعته والتواصل معك عند الحاجة."
                        redirectPath={redirectPath}
                        onCancel={() => onOpenChange(false)}
                    />
                ) : done ? (
                    <div
                        ref={doneRef}
                        tabIndex={-1}
                        role="status"
                        className="space-y-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-6 text-center focus:outline-none"
                    >
                        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <div className="space-y-1">
                            <p className="text-base font-bold text-foreground">شكراً لك، وصل اقتراحك</p>
                            <p className="text-sm text-muted-foreground">سيراجعه المحررون ويتحققون من مصدره قبل نشره.</p>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                                إغلاق
                            </Button>
                            <Button type="button" onClick={startOver}>
                                اقتراح وعد آخر
                            </Button>
                        </div>
                    </div>
                ) : (
                    <form ref={formRef} onSubmit={submit} className="space-y-4" noValidate>
                        {/* Speaker */}
                        <div className="space-y-3 rounded-lg border border-border/70 p-3.5">
                            <div className="space-y-0.5">
                                <h3 className="text-sm font-semibold text-foreground">من قطع الوعد؟</h3>
                                <p className="text-xs text-muted-foreground">ابحث في قائمة المسؤولين، أو أضف الاسم إن لم تجده.</p>
                            </div>
                            {!form.newSpeaker ? (
                                <div className="space-y-1.5">
                                    <Label htmlFor="modal-speaker">المسؤول</Label>
                                    <SpeakerPicker
                                        id="modal-speaker"
                                        endpoint="/api/v1/promises/speakers"
                                        value={form.speaker}
                                        onChange={(s) => set('speaker', s)}
                                        required
                                        invalid={!!errors.speaker_ref}
                                        describedBy={errors.speaker_ref ? 'modal-speaker-error' : undefined}
                                    />
                                    <FieldError id="modal-speaker-error" message={errors.speaker_ref} />
                                </div>
                            ) : (
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="modal-speaker-name">الاسم</Label>
                                        <Input
                                            id="modal-speaker-name"
                                            aria-required="true"
                                            value={form.speakerName}
                                            onChange={(e) => set('speakerName', e.target.value)}
                                            {...fieldA11y('modal-speaker-name-error', errors.speaker_name)}
                                        />
                                        <FieldError id="modal-speaker-name-error" message={errors.speaker_name} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="modal-speaker-title">المنصب وقت التصريح</Label>
                                        <Input
                                            id="modal-speaker-title"
                                            value={form.speakerTitle}
                                            onChange={(e) => set('speakerTitle', e.target.value)}
                                            placeholder="مثال: وزير الطاقة"
                                            {...fieldA11y('modal-speaker-title-error', errors.speaker_title)}
                                        />
                                        <FieldError id="modal-speaker-title-error" message={errors.speaker_title} />
                                    </div>
                                </div>
                            )}
                            <Button
                                type="button"
                                variant="link"
                                className="h-auto p-0 text-xs"
                                onClick={() => set('newSpeaker', !form.newSpeaker)}
                            >
                                {form.newSpeaker ? 'العودة إلى البحث في القائمة' : 'لم أجده في القائمة'}
                            </Button>
                        </div>

                        {/* Promise details */}
                        <div className="space-y-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="modal-title">عنوان مختصر</Label>
                                <Input
                                    id="modal-title"
                                    aria-required="true"
                                    value={form.title}
                                    onChange={(e) => set('title', e.target.value)}
                                    maxLength={200}
                                    placeholder="مثال: 12 ساعة كهرباء يومياً قبل الصيف"
                                    {...fieldA11y('modal-title-error', errors.title)}
                                />
                                <FieldError id="modal-title-error" message={errors.title} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="modal-quote">ماذا قال بالضبط؟</Label>
                                <Textarea
                                    id="modal-quote"
                                    aria-required="true"
                                    value={form.quote}
                                    onChange={(e) => set('quote', e.target.value)}
                                    rows={3}
                                    maxLength={5000}
                                    {...fieldA11y('modal-quote-error', errors.quote)}
                                />
                                <FieldError id="modal-quote-error" message={errors.quote} />
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="modal-statement-date">متى قاله؟</Label>
                                    <Input
                                        id="modal-statement-date"
                                        aria-required="true"
                                        type="date"
                                        dir="ltr"
                                        min={earliestDate}
                                        max={today}
                                        value={form.statementDate}
                                        onChange={(e) => set('statementDate', e.target.value)}
                                        {...fieldA11y('modal-statement-date-error', errors.statement_date)}
                                    />
                                    <FieldError id="modal-statement-date-error" message={errors.statement_date} />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="modal-venue">أين قاله؟</Label>
                                    <Select value={form.venue} onValueChange={(v) => set('venue', v)}>
                                        <SelectTrigger id="modal-venue" {...fieldA11y('modal-venue-error', errors.statement_venue)}>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {venues.map((v) => (
                                                <SelectItem key={v} value={v}>
                                                    {VENUE_LABEL[v] ?? v}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <FieldError id="modal-venue-error" message={errors.statement_venue} />
                                </div>
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="modal-deadline">الموعد كما ذكره (إن وُجد)</Label>
                                <Input
                                    id="modal-deadline"
                                    value={form.deadlineWording}
                                    onChange={(e) => set('deadlineWording', e.target.value)}
                                    placeholder="مثال: قبل نهاية العام، خلال ثلاثة أشهر"
                                    {...fieldA11y('modal-deadline-error', errors.deadline_wording)}
                                />
                                <FieldError id="modal-deadline-error" message={errors.deadline_wording} />
                            </div>
                        </div>

                        {/* Sources */}
                        <div className="space-y-2.5">
                            <Label>المصادر (رابط المنشور أو المقابلة أو الخبر)</Label>
                            {form.sources.map((s, i) => (
                                <div key={s.id} className="space-y-1">
                                    <div className="flex items-center gap-2">
                                        <Input
                                            type="url"
                                            dir="ltr"
                                            inputMode="url"
                                            placeholder="https://"
                                            ref={(el) => {
                                                if (el) sourceInputs.current.set(s.id, el);
                                                else sourceInputs.current.delete(s.id);
                                            }}
                                            value={s.url}
                                            onChange={(e) =>
                                                set(
                                                    'sources',
                                                    form.sources.map((v, j) => (j === i ? { ...v, url: e.target.value } : v)),
                                                )
                                            }
                                            aria-label={`رابط المصدر ${i + 1}`}
                                            aria-required={i === 0 || undefined}
                                            {...fieldA11y(
                                                `modal-source-${i}-error`,
                                                sourceError(i) ?? (i === 0 ? errors.source_urls : undefined),
                                            )}
                                        />
                                        {form.sources.length > 1 && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                aria-label={`حذف المصدر ${i + 1}`}
                                                onClick={() => removeSource(i)}
                                            >
                                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                            </Button>
                                        )}
                                    </div>
                                    <FieldError
                                        id={`modal-source-${i}-error`}
                                        message={sourceError(i) ?? (i === 0 ? errors.source_urls : undefined)}
                                    />
                                </div>
                            ))}
                            {form.sources.length < MAX_SOURCES && (
                                <Button type="button" variant="outline" size="sm" className="gap-1" onClick={addSource}>
                                    <Plus className="h-4 w-4" aria-hidden="true" />
                                    مصدر آخر
                                </Button>
                            )}
                            <div className="space-y-1.5 pt-1">
                                <Label htmlFor="modal-note">ملاحظات للمحررين (اختياري)</Label>
                                <Textarea
                                    id="modal-note"
                                    value={form.note}
                                    onChange={(e) => set('note', e.target.value)}
                                    rows={2}
                                    maxLength={2000}
                                    {...fieldA11y('modal-note-error', errors.note)}
                                />
                                <FieldError id="modal-note-error" message={errors.note} />
                            </div>
                        </div>

                        <DialogFooter className="gap-2">
                            <Button type="button" variant="outline" onClick={() => void handleOpenChange(false)} disabled={saving}>
                                إلغاء
                            </Button>
                            <Button type="submit" disabled={saving} className="gap-2">
                                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                                إرسال الاقتراح
                            </Button>
                        </DialogFooter>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    );
}
