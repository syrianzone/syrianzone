import React, { useEffect, useMemo, useState } from 'react';
import { Link, router } from '@inertiajs/react';
import OfficialEntitySelect from '@/Components/admin/OfficialEntitySelect';
import { Alert, AlertDescription, AlertTitle } from '@/Components/ui/alert';
import { Badge } from '@/Components/ui/badge';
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
import { FilterChip } from '@/Components/ui/filter-chip';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { Switch } from '@/Components/ui/switch';
import { Textarea } from '@/Components/ui/textarea';
import {
    abroadAdminApi,
    type AbroadResourceWriteInput,
    type AdminAbroadChannel,
    type AdminAbroadCountry,
    type AdminAbroadOfficialEntity,
    type AdminAbroadResource,
} from '@/Domain/abroad/api';
import {
    ABROAD_CHANNELS,
    ABROAD_KINDS,
    ABROAD_LANGUAGES,
    ABROAD_TOPICS,
    ABROAD_VERIFIED_VIA,
} from '@/Domain/abroad/vocabulary';
import { socialPlatformLabel } from '@/Domain/syofficial/social';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { useCan } from '@/Lib/useCan';
import { ExternalLink, Info, Loader2, Plus, Trash2 } from 'lucide-react';

interface ResourceDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    resource: AdminAbroadResource | null;
    countries: AdminAbroadCountry[];
    officialEntities?: AdminAbroadOfficialEntity[];
}

const INHERITED_ALLOWED_PLATFORMS = new Set([
    ...ABROAD_CHANNELS.filter((platform) => platform !== 'website'),
    'linkedin',
    'tiktok',
]);

function deriveInheritedChannels(socials: Record<string, string> | undefined): AdminAbroadChannel[] {
    if (!socials) return [];
    const seenUrls = new Set<string>();
    const out: AdminAbroadChannel[] = [];

    for (const [platform, rawUrl] of Object.entries(socials)) {
        if (typeof platform !== 'string' || typeof rawUrl !== 'string') continue;

        let key = platform.trim().toLowerCase().replace(/_secondary$/, '');
        if (key === 'x') {
            key = 'twitter';
        }
        if (!key || key === 'website' || !INHERITED_ALLOWED_PLATFORMS.has(key)) {
            continue;
        }

        const trimmedUrl = rawUrl.trim();
        if (!/^https?:\/\/.+/i.test(trimmedUrl) || seenUrls.has(trimmedUrl)) {
            continue;
        }

        seenUrls.add(trimmedUrl);
        out.push({ platform: key, url: trimmedUrl });
    }

    return out;
}

export default function ResourceDialog({
    open,
    onOpenChange,
    resource,
    countries,
    officialEntities = [],
}: ResourceDialogProps) {
    const isEditing = resource !== null;
    const can = useCan();
    const canToggle = can('abroad.toggle');

    const [slug, setSlug] = useState('');
    const [country, setCountry] = useState('global');
    const [officialEntityId, setOfficialEntityId] = useState('');
    const [kind, setKind] = useState(ABROAD_KINDS[0]?.key ?? 'host_gov');
    const [nameAr, setNameAr] = useState('');
    const [nameOriginal, setNameOriginal] = useState('');
    const [nameOriginalLang, setNameOriginalLang] = useState('');
    const [publisher, setPublisher] = useState('');
    const [url, setUrl] = useState('');
    const [sourceUrl, setSourceUrl] = useState('');
    const [descriptionAr, setDescriptionAr] = useState('');
    const [languages, setLanguages] = useState<string[]>(['ar']);
    const [topics, setTopics] = useState<string[]>(['residence']);
    const [channels, setChannels] = useState<AdminAbroadChannel[]>([]);
    const [internalPath, setInternalPath] = useState('');
    const [verifiedAt, setVerifiedAt] = useState('');
    const [verifiedVia, setVerifiedVia] = useState('browser');
    const [sensitive, setSensitive] = useState(false);
    const [isActive, setIsActive] = useState(true);
    const [saving, setSaving] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});

    useEffect(() => {
        if (!open) return;
        setErrors({});
        if (resource) {
            setSlug(resource.slug);
            setCountry(resource.country ?? 'global');
            setOfficialEntityId(resource.official_entity_id ?? '');
            setKind(resource.kind);
            setNameAr(resource.name_ar);
            setNameOriginal(resource.name_original ?? '');
            setNameOriginalLang(resource.name_original_lang ?? '');
            setPublisher(resource.publisher ?? '');
            setUrl(resource.url);
            setSourceUrl(resource.source_url ?? '');
            setDescriptionAr(resource.description_ar);
            setLanguages(resource.languages.length > 0 ? resource.languages : ['ar']);
            setTopics(resource.topics.length > 0 ? resource.topics : ['residence']);
            setChannels((resource.stored_channels ?? resource.channels).map((ch) => ({ ...ch })));
            setInternalPath(resource.internal_path ?? '');
            setVerifiedAt(resource.verified_at ?? new Date().toISOString().slice(0, 10));
            setVerifiedVia(resource.verified_via || 'browser');
            setSensitive(resource.sensitive);
            setIsActive(resource.is_active);
        } else {
            setSlug('');
            setCountry('global');
            setOfficialEntityId('');
            setKind(ABROAD_KINDS[0]?.key ?? 'host_gov');
            setNameAr('');
            setNameOriginal('');
            setNameOriginalLang('');
            setPublisher('');
            setUrl('');
            setSourceUrl('');
            setDescriptionAr('');
            setLanguages(['ar']);
            setTopics(['residence']);
            setChannels([]);
            setInternalPath('');
            setVerifiedAt(new Date().toISOString().slice(0, 10));
            setVerifiedVia('browser');
            setSensitive(false);
            setIsActive(true);
        }
    }, [open, resource]);

    const isLinked = officialEntityId.trim() !== '';

    const linkedEntity = useMemo(
        () => (isLinked ? officialEntities.find((entity) => entity.id === officialEntityId) ?? null : null),
        [isLinked, officialEntities, officialEntityId],
    );

    const inheritedChannels = useMemo(() => {
        if (!isLinked) return [];
        if (linkedEntity) {
            return deriveInheritedChannels(linkedEntity.socials);
        }
        if (resource && resource.official_entity_id === officialEntityId) {
            return resource.channels;
        }
        return [];
    }, [isLinked, linkedEntity, resource, officialEntityId]);

    const toggleListValue = (list: string[], value: string, setter: (next: string[]) => void) => {
        setter(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
    };

    const addChannel = () => {
        setChannels((prev) => [...prev, { platform: ABROAD_CHANNELS[0] ?? 'facebook', url: '' }]);
    };

    const updateChannel = (index: number, patch: Partial<AdminAbroadChannel>) => {
        setChannels((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
    };

    const removeChannel = (index: number) => {
        setChannels((prev) => prev.filter((_, i) => i !== index));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setErrors({});

        const cleanedChannels = channels
            .map((ch) => ({ platform: ch.platform, url: ch.url.trim() }))
            .filter((ch) => ch.url !== '');

        const payload: AbroadResourceWriteInput = {
            country: country === 'global' ? null : country,
            official_entity_id: officialEntityId.trim() || null,
            kind,
            name_ar: nameAr.trim(),
            name_original: nameOriginal.trim() || null,
            name_original_lang: nameOriginalLang.trim() || null,
            publisher: publisher.trim() || null,
            url: url.trim(),
            source_url: sourceUrl.trim() || null,
            description_ar: descriptionAr.trim(),
            languages,
            topics,
            ...(isLinked ? {} : { channels: cleanedChannels }),
            internal_path: internalPath.trim() || null,
            verified_at: verifiedAt || null,
            verified_via: verifiedVia || 'browser',
            sensitive,
            ...(!isEditing || canToggle ? { is_active: isActive } : {}),
        };

        try {
            const res = isEditing
                ? await abroadAdminApi.updateResource(resource.slug, payload)
                : await abroadAdminApi.createResource({
                      ...payload,
                      slug: slug.trim() || null,
                  });

            notify.success(res.message);
            onOpenChange(false);
            router.reload({ only: ['resources', 'countries'] });
        } catch (err) {
            setErrors(apiFieldErrors(err));
            notify.error(apiErrorMessage(err, 'تعذّر حفظ بيانات المصدر'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent dir="rtl" className="max-h-[90vh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{isEditing ? `تعديل المصدر: ${resource.name_ar}` : 'إضافة مصدر جديد'}</DialogTitle>
                    <DialogDescription>
                        أدخل بيانات المصدر الرسمي دون أرقام أو رسوم أو مواعيد متغيرة، مع تحديد تاريخ آخر تحقق.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="abroad-name-ar">الاسم بالعربية</Label>
                            <Input
                                id="abroad-name-ar"
                                value={nameAr}
                                onChange={(e) => setNameAr(e.target.value)}
                                required
                                maxLength={200}
                                {...fieldA11y('abroad-name-ar-error', errors.name_ar)}
                            />
                            <FieldError id="abroad-name-ar-error" message={errors.name_ar} />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="abroad-country">البلد</Label>
                            <Select value={country} onValueChange={setCountry}>
                                <SelectTrigger id="abroad-country">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="global">لكل السوريين في الخارج</SelectItem>
                                    {countries.map((c) => (
                                        <SelectItem key={c.slug} value={c.slug}>
                                            {c.name_ar}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <FieldError id="abroad-country-error" message={errors.country} />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="abroad-kind">التصنيف</Label>
                            <Select value={kind} onValueChange={setKind}>
                                <SelectTrigger id="abroad-kind">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {ABROAD_KINDS.map((k) => (
                                        <SelectItem key={k.key} value={k.key}>
                                            {k.labelAr}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <FieldError id="abroad-kind-error" message={errors.kind} />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="abroad-publisher">الجهة الناشرة (اختياري)</Label>
                            <Input
                                id="abroad-publisher"
                                value={publisher}
                                onChange={(e) => setPublisher(e.target.value)}
                                maxLength={200}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="abroad-name-original">الاسم باللغة الأصلية (اختياري)</Label>
                            <Input
                                id="abroad-name-original"
                                dir="ltr"
                                value={nameOriginal}
                                onChange={(e) => setNameOriginal(e.target.value)}
                                maxLength={200}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="abroad-name-original-lang">رمز اللغة الأصلية (مثل tr أو de)</Label>
                            <Input
                                id="abroad-name-original-lang"
                                dir="ltr"
                                value={nameOriginalLang}
                                onChange={(e) => setNameOriginalLang(e.target.value)}
                                placeholder="en"
                                maxLength={8}
                                {...fieldA11y('abroad-name-original-lang-error', errors.name_original_lang)}
                            />
                            <FieldError id="abroad-name-original-lang-error" message={errors.name_original_lang} />
                        </div>

                        {!isEditing && (
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label htmlFor="abroad-slug">المعرّف slug (اختياري — يُولّد تلقائياً)</Label>
                                <Input
                                    id="abroad-slug"
                                    dir="ltr"
                                    value={slug}
                                    onChange={(e) => setSlug(e.target.value)}
                                    placeholder="tr-goc-idare"
                                    maxLength={96}
                                    {...fieldA11y('abroad-slug-error', errors.slug)}
                                />
                                <FieldError id="abroad-slug-error" message={errors.slug} />
                            </div>
                        )}

                        <div className="space-y-1.5 sm:col-span-2">
                            <Label htmlFor="abroad-official-entity">
                                الجهة الرسمية المرتبطة في الحسابات الرسمية (اختياري)
                            </Label>
                            <OfficialEntitySelect
                                id="abroad-official-entity"
                                entities={officialEntities}
                                value={officialEntityId}
                                onChange={setOfficialEntityId}
                                emptyLabel="بدون ربط"
                                invalid={Boolean(errors.official_entity_id)}
                                describedBy={errors.official_entity_id ? 'abroad-official-entity-error' : undefined}
                            />
                            <FieldError id="abroad-official-entity-error" message={errors.official_entity_id} />
                        </div>

                        <div className="space-y-1.5 sm:col-span-2">
                            <Label htmlFor="abroad-url">الرابط الرسمي</Label>
                            <Input
                                id="abroad-url"
                                type="url"
                                dir="ltr"
                                value={url}
                                onChange={(e) => setUrl(e.target.value)}
                                required
                                placeholder="https://"
                                {...fieldA11y('abroad-url-error', errors.url)}
                            />
                            <FieldError id="abroad-url-error" message={errors.url} />
                        </div>

                        <div className="space-y-1.5 sm:col-span-2">
                            <Label htmlFor="abroad-source-url">رابط مصدر التحقق (اختياري — يُستخدم الرابط الرسمي افتراضياً)</Label>
                            <Input
                                id="abroad-source-url"
                                type="url"
                                dir="ltr"
                                value={sourceUrl}
                                onChange={(e) => setSourceUrl(e.target.value)}
                                placeholder="https://"
                                {...fieldA11y('abroad-source-url-error', errors.source_url)}
                            />
                            <FieldError id="abroad-source-url-error" message={errors.source_url} />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="abroad-description">الوصف بالعربية</Label>
                        <Textarea
                            id="abroad-description"
                            rows={3}
                            value={descriptionAr}
                            onChange={(e) => setDescriptionAr(e.target.value)}
                            required
                            maxLength={1000}
                            {...fieldA11y('abroad-description-error', errors.description_ar)}
                        />
                        <FieldError id="abroad-description-error" message={errors.description_ar} />
                    </div>

                    <div className="space-y-2">
                        <Label>اللغات المتاحة</Label>
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="اللغات المتاحة">
                            {ABROAD_LANGUAGES.map((lang) => (
                                <FilterChip
                                    key={lang.key}
                                    active={languages.includes(lang.key)}
                                    onClick={() => toggleListValue(languages, lang.key, setLanguages)}
                                >
                                    {lang.labelAr}
                                </FilterChip>
                            ))}
                        </div>
                        <FieldError id="abroad-languages-error" message={errors.languages} />
                    </div>

                    <div className="space-y-2">
                        <Label>المواضيع</Label>
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="المواضيع">
                            {ABROAD_TOPICS.map((topic) => (
                                <FilterChip
                                    key={topic.key}
                                    active={topics.includes(topic.key)}
                                    onClick={() => toggleListValue(topics, topic.key, setTopics)}
                                >
                                    {topic.labelAr}
                                </FilterChip>
                            ))}
                        </div>
                        <FieldError id="abroad-topics-error" message={errors.topics} />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="space-y-1.5">
                            <Label htmlFor="abroad-verified-at">تاريخ آخر تحقق</Label>
                            <Input
                                id="abroad-verified-at"
                                type="date"
                                dir="ltr"
                                value={verifiedAt}
                                onChange={(e) => setVerifiedAt(e.target.value)}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="abroad-verified-via">طريقة التحقق</Label>
                            <Select value={verifiedVia} onValueChange={setVerifiedVia}>
                                <SelectTrigger id="abroad-verified-via">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {ABROAD_VERIFIED_VIA.map((v) => (
                                        <SelectItem key={v.key} value={v.key}>
                                            {v.labelAr}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="abroad-internal-path">مسار داخلي (اختياري)</Label>
                            <Input
                                id="abroad-internal-path"
                                dir="ltr"
                                value={internalPath}
                                onChange={(e) => setInternalPath(e.target.value)}
                                placeholder="/govapps/mofaex"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <Label>الحسابات الرسمية (اختياري)</Label>
                            {!isLinked && (
                                <Button type="button" variant="outline" size="sm" onClick={addChannel}>
                                    <Plus className="me-1 size-3.5" aria-hidden="true" />
                                    <span>إضافة حساب</span>
                                </Button>
                            )}
                        </div>

                        {isLinked ? (
                            <div className="space-y-2">
                                <Alert variant="info" role="note">
                                    <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                                    <div className="space-y-1">
                                        <AlertTitle>حسابات موروثة تلقائياً</AlertTitle>
                                        <AlertDescription className="leading-relaxed">
                                            تُورَث الحسابات الرسمية تلقائياً من صفحة{' '}
                                            <span dir="ltr">/syofficial</span> لهذه الجهة (باستثناء رابط الموقع
                                            الرسمي).{' '}
                                            <Link
                                                href="/admin/syofficial"
                                                className="font-medium text-primary underline underline-offset-4"
                                            >
                                                إدارة الحسابات الرسمية
                                            </Link>
                                        </AlertDescription>
                                    </div>
                                </Alert>

                                {inheritedChannels.length > 0 ? (
                                    <ul className="space-y-1.5 rounded-lg border border-border bg-muted/30 p-3">
                                        {inheritedChannels.map((ch, index) => (
                                            <li
                                                key={`${ch.platform}-${ch.url}-${index}`}
                                                className="flex flex-wrap items-center justify-between gap-2 text-sm"
                                            >
                                                <Badge variant="outline" className="font-normal">
                                                    {socialPlatformLabel(ch.platform, 'ar')}
                                                </Badge>
                                                <a
                                                    href={ch.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    dir="ltr"
                                                    className="inline-flex max-w-full items-center gap-1 truncate text-xs text-primary hover:underline"
                                                >
                                                    <span className="truncate">{ch.url}</span>
                                                    <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                                                </a>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                                        لا توجد حسابات تواصل اجتماعي مسجّلة لهذه الجهة في{' '}
                                        <span dir="ltr">/syofficial</span> حالياً.
                                    </p>
                                )}
                            </div>
                        ) : (
                            channels.length > 0 && (
                                <div className="space-y-2">
                                    {channels.map((ch, index) => {
                                        const rowError =
                                            errors[`channels.${index}.url`] ?? errors[`channels.${index}.platform`];
                                        return (
                                            <div key={index} className="space-y-1">
                                                <div className="flex items-center gap-2">
                                                    <Select
                                                        value={ch.platform}
                                                        onValueChange={(value) => updateChannel(index, { platform: value })}
                                                    >
                                                        <SelectTrigger
                                                            className="w-36 shrink-0"
                                                            aria-label={`منصة الحساب ${index + 1}`}
                                                        >
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {ABROAD_CHANNELS.map((platform) => (
                                                                <SelectItem key={platform} value={platform}>
                                                                    {socialPlatformLabel(platform, 'ar')}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                    <Input
                                                        type="url"
                                                        dir="ltr"
                                                        value={ch.url}
                                                        onChange={(e) => updateChannel(index, { url: e.target.value })}
                                                        placeholder="https://"
                                                        aria-label={`رابط الحساب ${index + 1}`}
                                                        {...fieldA11y(`abroad-channel-${index}-error`, rowError)}
                                                    />
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => removeChannel(index)}
                                                        aria-label="حذف الحساب"
                                                    >
                                                        <Trash2 className="size-4" aria-hidden="true" />
                                                    </Button>
                                                </div>
                                                <FieldError id={`abroad-channel-${index}-error`} message={rowError} />
                                            </div>
                                        );
                                    })}
                                </div>
                            )
                        )}
                        <FieldError id="abroad-channels-error" message={errors.channels} />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
                            <Label htmlFor="abroad-sensitive" className="cursor-pointer text-sm">
                                تنبيه خاص (برامج العودة أو الحماية)
                            </Label>
                            <Switch id="abroad-sensitive" checked={sensitive} onCheckedChange={setSensitive} />
                        </div>

                        {(!isEditing || canToggle) && (
                            <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
                                <Label htmlFor="abroad-active" className="cursor-pointer text-sm">
                                    ظاهر في الدليل العام
                                </Label>
                                <Switch id="abroad-active" checked={isActive} onCheckedChange={setIsActive} />
                            </div>
                        )}
                    </div>

                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                            إلغاء
                        </Button>
                        <Button type="submit" disabled={saving}>
                            {saving && <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />}
                            <span>{isEditing ? 'حفظ التعديلات' : 'إضافة المصدر'}</span>
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
