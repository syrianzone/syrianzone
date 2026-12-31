import { useState, type FormEvent } from 'react';
import { router } from '@inertiajs/react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/Components/ui/dialog';
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { Textarea } from '@/Components/ui/textarea';
import { governorateOptions } from '@/Domain/geography/governorates';
import { martyrsAdminApi, type AdminMartyr } from '@/Domain/martyrs/api';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { notify } from '@/Lib/notify';

/** A select cannot hold an empty value, so "not stated" needs a name. */
const NONE = 'none';

const FIELDS = [
    { key: 'name', label: 'الاسم', max: 200 },
    { key: 'role', label: 'الصفة أو العمل', max: 200 },
    { key: 'died_on', label: 'تاريخ الاستشهاد', max: 60 },
    { key: 'source_url', label: 'رابط المصدر', max: 2048 },
] as const;

/** Corrects a person a visitor added. Mounted per person, so its state starts from the record. */
export default function EditMartyrDialog({ martyr, onClose }: { martyr: AdminMartyr; onClose: () => void }) {
    const [form, setForm] = useState({
        name: martyr.name,
        role: martyr.role ?? '',
        died_on: martyr.died_on ?? '',
        source_url: martyr.source_url ?? '',
        bio: martyr.bio ?? '',
        governorate: martyr.governorate ?? NONE,
    });
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);

    const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setSaving(true);
        setErrors({});
        try {
            const message = await martyrsAdminApi.update(martyr.slug, {
                name: form.name.trim(),
                role: form.role.trim() || null,
                died_on: form.died_on.trim() || null,
                source_url: form.source_url.trim() || null,
                bio: form.bio.trim() || null,
                governorate: form.governorate === NONE ? null : form.governorate,
            });
            notify.success(message);
            router.reload({ only: ['martyrs'] });
            onClose();
        } catch (err) {
            setErrors(apiFieldErrors(err));
            notify.error(apiErrorMessage(err, 'تعذّر الحفظ'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto" dir="rtl">
                <DialogHeader>
                    <DialogTitle>تعديل: {martyr.name}</DialogTitle>
                    <DialogDescription>يظهر التعديل في صفحة شهداء الثورة مباشرة.</DialogDescription>
                </DialogHeader>
                <form onSubmit={submit} className="space-y-3">
                    {FIELDS.map(({ key, label, max }) => (
                        <div key={key} className="space-y-1.5">
                            <Label htmlFor={`martyr-${key}`}>{label}</Label>
                            <Input
                                id={`martyr-${key}`}
                                value={form[key]}
                                maxLength={max}
                                required={key === 'name'}
                                dir={key === 'source_url' ? 'ltr' : undefined}
                                onChange={(event) => set(key, event.target.value)}
                                {...fieldA11y(`martyr-${key}-error`, errors[key])}
                            />
                            <FieldError id={`martyr-${key}-error`} message={errors[key]} />
                        </div>
                    ))}
                    <div className="space-y-1.5">
                        <Label htmlFor="martyr-governorate">المحافظة</Label>
                        <Select value={form.governorate} onValueChange={(value) => set('governorate', value)}>
                            <SelectTrigger id="martyr-governorate">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value={NONE}>غير محددة</SelectItem>
                                {governorateOptions().map((option) => (
                                    <SelectItem key={option.value} value={option.value}>
                                        {option.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="martyr-bio">النبذة</Label>
                        <Textarea
                            id="martyr-bio"
                            rows={4}
                            maxLength={600}
                            value={form.bio}
                            onChange={(event) => set('bio', event.target.value)}
                            {...fieldA11y('martyr-bio-error', errors.bio)}
                        />
                        <FieldError id="martyr-bio-error" message={errors.bio} />
                    </div>
                    <DialogFooter>
                        <Button type="submit" disabled={saving} className="gap-2">
                            {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                            حفظ
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
