import { useEffect, useState, type FormEvent } from 'react';
import { router } from '@inertiajs/react';
import { Loader2 } from 'lucide-react';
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
import { Switch } from '@/Components/ui/switch';
import { governorateOptions } from '@/Domain/geography/governorates';
import { jobsAdminApi, type AdminJob, type JobWriteInput } from '@/Domain/jobs/api';
import { JOB_EMPLOYMENT_TYPES, JOB_FIELDS, JOB_ORG_TYPES, type JobTerm } from '@/Domain/jobs/vocabulary';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { notify } from '@/Lib/notify';

/** A select cannot hold an empty value, so "not stated" needs a name. */
const NONE = 'none';

interface Form {
    title: string;
    organization: string;
    org_type: string;
    unit: string;
    field: string;
    employment_type: string;
    governorate: string;
    place: string;
    country: string;
    is_remote: boolean;
    url: string;
    deadline: string;
    is_closed: boolean;
}

const formOf = (job: AdminJob | null): Form => ({
    title: job?.title ?? '',
    organization: job?.organization ?? '',
    org_type: job?.org_type ?? 'company',
    unit: job?.unit ?? '',
    field: job?.field ?? 'other',
    employment_type: job?.employment_type ?? NONE,
    governorate: job?.governorate ?? NONE,
    place: job?.place ?? '',
    country: job?.country ?? '',
    is_remote: job?.is_remote ?? false,
    url: job?.url ?? '',
    deadline: job?.deadline ?? '',
    is_closed: job?.status === 'closed',
});

const orNull = (value: string): string | null => (value === NONE ? null : value.trim() || null);

const options = (terms: readonly JobTerm[]) => terms.map((term) => ({ value: term.key, label: term.labelAr }));

const NOT_STATED = { value: NONE, label: 'غير محدد' };

/**
 * Add a job by hand, or edit one. A job copied from an official page accepts
 * only its field and governorate: the next daily check would undo the rest.
 */
export default function JobDialog({
    open,
    onOpenChange,
    job,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    job: AdminJob | null;
}) {
    const synced = job?.origin === 'sync';
    const [form, setForm] = useState<Form>(() => formOf(job));
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        setForm(formOf(job));
        setErrors({});
    }, [open, job]);

    const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setSaving(true);
        setErrors({});

        const shared = { field: form.field, governorate: orNull(form.governorate) };
        const input: JobWriteInput = {
            ...shared,
            title: form.title.trim(),
            organization: form.organization.trim(),
            org_type: form.org_type,
            unit: orNull(form.unit),
            employment_type: orNull(form.employment_type),
            place: orNull(form.place),
            country: orNull(form.country),
            is_remote: form.is_remote,
            url: form.url.trim(),
            deadline: form.deadline || null,
        };

        try {
            const message = job
                ? await jobsAdminApi.update(
                      job.slug,
                      synced ? shared : { ...input, status: form.is_closed ? 'closed' : 'open' },
                  )
                : await jobsAdminApi.create(input);
            notify.success(message);
            onOpenChange(false);
            router.reload({ only: ['jobs'] });
        } catch (err) {
            setErrors(apiFieldErrors(err));
            notify.error(apiErrorMessage(err, 'تعذّر حفظ الوظيفة'));
        } finally {
            setSaving(false);
        }
    };

    const textField = (
        key: 'title' | 'organization' | 'unit' | 'place' | 'country' | 'url' | 'deadline',
        label: string,
        props: React.ComponentProps<typeof Input> = {},
    ) => (
        <div className={key === 'title' || key === 'url' ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}>
            <Label htmlFor={`job-${key}`}>{label}</Label>
            <Input
                id={`job-${key}`}
                value={form[key]}
                onChange={(event) => set(key, event.target.value)}
                maxLength={key === 'url' ? 2048 : 200}
                {...props}
                {...fieldA11y(`job-${key}-error`, errors[key])}
            />
            <FieldError id={`job-${key}-error`} message={errors[key]} />
        </div>
    );

    const selectField = (
        key: 'org_type' | 'field' | 'employment_type' | 'governorate',
        label: string,
        choices: readonly { value: string; label: string }[],
        disabled = false,
    ) => (
        <div className="space-y-1.5">
            <Label htmlFor={`job-${key}`}>{label}</Label>
            <Select value={form[key]} onValueChange={(value) => set(key, value)} disabled={disabled}>
                <SelectTrigger id={`job-${key}`} {...fieldA11y(`job-${key}-error`, errors[key])}>
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {choices.map((choice) => (
                        <SelectItem key={choice.value} value={choice.value}>
                            {choice.label}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <FieldError id={`job-${key}-error`} message={errors[key]} />
        </div>
    );

    return (
        // Stays open while saving: the answer belongs to the job it was sent for.
        <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
            <DialogContent dir="rtl" className="max-h-[90dvh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{job ? `تعديل الوظيفة: ${job.title}` : 'إضافة وظيفة جديدة'}</DialogTitle>
                    <DialogDescription>
                        {synced
                            ? 'تُنقل هذه الوظيفة كل يوم عن صفحة الجهة الرسمية، لذا يمكنك تعديل المجال والمحافظة فقط (تُحفظ المحافظة تلقائياً عندما لا تذكرها الصفحة الرسمية).'
                            : 'انقل البيانات كما وردت في الإعلان الرسمي، وضع رابط الإعلان نفسه.'}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={submit} className="space-y-4" noValidate>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {!synced && (
                            <>
                                {textField('title', 'المسمى الوظيفي', { required: true })}
                                {textField('organization', 'الجهة صاحبة الوظيفة', { required: true })}
                                {selectField('org_type', 'نوع الجهة', options(JOB_ORG_TYPES))}
                                {textField('url', 'رابط الإعلان الرسمي', {
                                    required: true,
                                    type: 'url',
                                    dir: 'ltr',
                                    inputMode: 'url',
                                    placeholder: 'https://',
                                })}
                                {textField('unit', 'القسم أو المديرية (اختياري)')}
                                {selectField('employment_type', 'نوع العمل', [NOT_STATED, ...options(JOB_EMPLOYMENT_TYPES)])}
                            </>
                        )}
                        {selectField('field', 'المجال', options(JOB_FIELDS))}
                        {selectField('governorate', 'المحافظة', [NOT_STATED, ...governorateOptions()], form.is_remote || form.country.trim() !== '')}
                        {!synced && (
                            <>
                                {textField('place', 'المدينة أو العنوان (اختياري)')}
                                {textField('country', 'البلد، إن كان خارج سوريا (اختياري)', { maxLength: 64, disabled: form.is_remote })}
                                {textField('deadline', 'آخر موعد للتقديم (اختياري)', { type: 'date', dir: 'ltr' })}
                                <div className="flex items-center justify-between gap-3 self-end rounded-lg border border-border p-3">
                                    <Label htmlFor="job-remote">عمل عن بُعد</Label>
                                    <Switch
                                        id="job-remote"
                                        checked={form.is_remote}
                                        onCheckedChange={(checked) => set('is_remote', checked)}
                                    />
                                </div>
                                {job && (
                                    <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 sm:col-span-2">
                                        <Label htmlFor="job-closed">أُغلق باب التقديم</Label>
                                        <Switch
                                            id="job-closed"
                                            checked={form.is_closed}
                                            onCheckedChange={(checked) => set('is_closed', checked)}
                                        />
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    <DialogFooter className="gap-2 pt-2 sm:justify-start">
                        <Button type="submit" disabled={saving} className="gap-2">
                            {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                            حفظ
                        </Button>
                        <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
                            إلغاء
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
