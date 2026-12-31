import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/Components/ui/dialog';
import { Button } from '@/Components/ui/button';
import { Badge } from '@/Components/ui/badge';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { Textarea } from '@/Components/ui/textarea';
import { Switch } from '@/Components/ui/switch';
import { Plus, Smartphone, Trash2, Upload } from 'lucide-react';
import { notify } from '@/Lib/notify';
import { govAppsAdminApi } from '@/Domain/govapps/api';
import type { GovApp, GovAppFaq, GovAppNoticeTone, OfficialEntityOption } from '@/Domain/govapps/types';

interface AppDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    app: GovApp | null;
    officialEntities?: OfficialEntityOption[];
}

export default function AppDialog({ open, onOpenChange, app, officialEntities = [] }: AppDialogProps) {
    const isEdit = !!app;

    const [id, setId] = useState('');
    const [name, setName] = useState('');
    const [nameAr, setNameAr] = useState('');
    const [description, setDescription] = useState('');
    const [descriptionAr, setDescriptionAr] = useState('');
    const [officialLink, setOfficialLink] = useState('');
    const [androidLink, setAndroidLink] = useState('');
    const [appleLink, setAppleLink] = useState('');
    const [officialEntityId, setOfficialEntityId] = useState('');
    const [overviewAr, setOverviewAr] = useState('');
    const [featuresText, setFeaturesText] = useState('');
    const [requirementsText, setRequirementsText] = useState('');
    const [faqs, setFaqs] = useState<GovAppFaq[]>([]);
    const [noticeTone, setNoticeTone] = useState<GovAppNoticeTone>('warning');
    const [noticeTitle, setNoticeTitle] = useState('');
    const [noticeBody, setNoticeBody] = useState('');
    const [noticeExpiresAt, setNoticeExpiresAt] = useState('');
    const [verifiedAt, setVerifiedAt] = useState('');
    const [isActive, setIsActive] = useState(true);

    const [iconFile, setIconFile] = useState<File | null>(null);
    const [iconPreview, setIconPreview] = useState<string | null>(null);
    // Release the blob behind a local preview once it is replaced or the
    // dialog unmounts; server URLs are left alone.
    useEffect(() => () => {
        if (iconPreview?.startsWith('blob:')) URL.revokeObjectURL(iconPreview);
    }, [iconPreview]);
    const iconInputRef = useRef<HTMLInputElement>(null);

    const [processing, setProcessing] = useState(false);

    useEffect(() => {
        if (app) {
            setId(app.id || '');
            setName(app.name || '');
            setNameAr(app.name_ar || app.name || '');
            setDescription(app.description || '');
            setDescriptionAr(app.description_ar || app.description || '');
            setOfficialLink(app.links?.official || '');
            setAndroidLink(app.links?.android || '');
            setAppleLink(app.links?.apple || '');
            setOfficialEntityId(app.official_entity_id || '');
            setOverviewAr(app.overview_ar || '');
            setFeaturesText((app.features ?? []).join('\n'));
            setRequirementsText((app.requirements ?? []).join('\n'));
            setFaqs((app.faqs ?? []).map((item) => ({ q: item.q || '', a: item.a || '' })));
            setNoticeTone(app.notice?.tone || 'warning');
            setNoticeTitle(app.notice?.title || '');
            setNoticeBody(app.notice?.body || '');
            setNoticeExpiresAt(app.notice?.expires_at || '');
            setVerifiedAt(app.verified_at || '');
            setIsActive(app.is_active ?? true);
            setIconPreview(app.icon || null);
        } else {
            setId('');
            setName('');
            setNameAr('');
            setDescription('');
            setDescriptionAr('');
            setOfficialLink('');
            setAndroidLink('');
            setAppleLink('');
            setOfficialEntityId('');
            setOverviewAr('');
            setFeaturesText('');
            setRequirementsText('');
            setFaqs([]);
            setNoticeTone('warning');
            setNoticeTitle('');
            setNoticeBody('');
            setNoticeExpiresAt('');
            setVerifiedAt('');
            setIsActive(true);
            setIconPreview(null);
        }
        setIconFile(null);
    }, [app, open]);

    const parsedFeaturesCount = featuresText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean).length;
    const isRichGuideReady = overviewAr.trim().length > 0 && parsedFeaturesCount >= 3;

    const handleAddFaq = () => {
        setFaqs((prev) => [...prev, { q: '', a: '' }]);
    };

    const handleUpdateFaq = (index: number, field: keyof GovAppFaq, value: string) => {
        setFaqs((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
    };

    const handleRemoveFaq = (index: number) => {
        setFaqs((prev) => prev.filter((_, i) => i !== index));
    };

    const handleIconChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setIconFile(file);
            setIconPreview(URL.createObjectURL(file));
        }
    };

    const handleError = (errors: Record<string, string>) => {
        setProcessing(false);
        notify.error(Object.values(errors)[0] ?? 'تعذر حفظ بيانات التطبيق');
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setProcessing(true);

        const formData = new FormData();
        if (!isEdit) {
            formData.append('id', id);
        }
        formData.append('name', name);
        formData.append('name_ar', nameAr);
        formData.append('description', description);
        formData.append('description_ar', descriptionAr);
        formData.append('is_active', isActive ? '1' : '0');

        // Always submit all three keys so clearing a link (or clearing every
        // link) sends an explicit links map instead of omitting the field.
        formData.append('links[official]', officialLink.trim());
        formData.append('links[android]', androidLink.trim());
        formData.append('links[apple]', appleLink.trim());

        // Rich guide & SEO fields (always sent so clearing an existing field persists).
        formData.append('official_entity_id', officialEntityId.trim());
        formData.append('overview_ar', overviewAr.trim());
        formData.append('verified_at', verifiedAt.trim());

        const features = featuresText
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);
        if (features.length > 0) {
            features.forEach((item, idx) => formData.append(`features[${idx}]`, item));
        } else {
            formData.append('features', '');
        }

        const requirements = requirementsText
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);
        if (requirements.length > 0) {
            requirements.forEach((item, idx) => formData.append(`requirements[${idx}]`, item));
        } else {
            formData.append('requirements', '');
        }

        const submittedFaqs = faqs
            .map((item) => ({ q: item.q.trim(), a: item.a.trim() }))
            .filter((item) => item.q !== '' || item.a !== '');
        if (submittedFaqs.length > 0) {
            submittedFaqs.forEach((item, idx) => {
                formData.append(`faqs[${idx}][q]`, item.q);
                formData.append(`faqs[${idx}][a]`, item.a);
            });
        } else {
            formData.append('faqs', '');
        }

        if (noticeTitle.trim() !== '' || noticeBody.trim() !== '') {
            formData.append('notice[tone]', noticeTone);
            formData.append('notice[title]', noticeTitle.trim());
            formData.append('notice[body]', noticeBody.trim());
            if (noticeExpiresAt.trim() !== '') {
                formData.append('notice[expires_at]', noticeExpiresAt.trim());
            }
        } else {
            formData.append('notice', '');
        }

        if (iconFile) {
            formData.append('icon_file', iconFile);
        }

        // A PUT carrying a file goes as POST with Laravel's `_method` override.
        if (isEdit) {
            formData.append('_method', 'PUT');
        }

        void govAppsAdminApi.saveApp(isEdit ? app.id : null, formData, {
            onSuccess: () => onOpenChange(false),
            onFieldErrors: handleError,
        }).finally(() => setProcessing(false));
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto" dir="rtl">
                <DialogHeader>
                    <DialogTitle className="text-xl font-bold">
                        {isEdit ? `تعديل التطبيق: ${app.name}` : 'إضافة تطبيق حكومي جديد'}
                    </DialogTitle>
                    <DialogDescription>
                        أدخل بيانات التطبيق وشعاره وروابط التحميل الرسمية وحقول دليل SEO لصفحة التطبيق.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4 pt-2">
                    {!isEdit && (
                        <div className="space-y-1.5">
                            <Label htmlFor="id" className="font-semibold text-xs">معرّف التطبيق الفريد (Slug)</Label>
                            <Input
                                id="id"
                                placeholder="مثال: e-services, syrian-post"
                                value={id}
                                onChange={(e) => setId(e.target.value.toLowerCase().replace(/[^a-z0-9\-]/g, ''))}
                                required
                            />
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label htmlFor="nameAr" className="font-semibold text-xs">اسم التطبيق (بالعربية)</Label>
                            <Input
                                id="nameAr"
                                value={nameAr}
                                onChange={(e) => setNameAr(e.target.value)}
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="name" className="font-semibold text-xs">اسم التطبيق (بالإنكليزية)</Label>
                            <Input
                                id="name"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                required
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="descriptionAr" className="font-semibold text-xs">الوصف (بالعربية)</Label>
                        <Textarea
                            id="descriptionAr"
                            rows={3}
                            value={descriptionAr}
                            onChange={(e) => setDescriptionAr(e.target.value)}
                            placeholder="وصف الخدمات التي يقدمها التطبيق..."
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label id="icon_file-label" className="font-semibold text-xs">أيقونة التطبيق (Logo)</Label>
                        <div className="flex items-center gap-4">
                            <div className="w-16 h-16 rounded-2xl overflow-hidden bg-muted border flex items-center justify-center relative flex-shrink-0">
                                {iconPreview ? (
                                    <img src={iconPreview} alt="" className="w-full h-full object-cover" />
                                ) : (
                                    <Smartphone className="w-8 h-8 text-muted-foreground/40" />
                                )}
                            </div>
                            <div className="flex-1">
                                <button
                                    type="button"
                                    onClick={() => iconInputRef.current?.click()}
                                    aria-labelledby="icon_file-label icon_file-action"
                                    className="cursor-pointer inline-flex items-center gap-2 leading-none px-3 py-2 border border-border rounded-xl text-xs font-semibold hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                >
                                    <Upload className="w-4 h-4" aria-hidden="true" />
                                    <span id="icon_file-action">اختر صورة أو أيقونة</span>
                                </button>
                                <input ref={iconInputRef} type="file" accept="image/*" className="hidden" aria-hidden="true" tabIndex={-1} onChange={handleIconChange} />
                            </div>
                        </div>
                    </div>

                    <div className="space-y-3 pt-2 border-t">
                        <Label className="font-bold text-xs">روابط التحميل والموقع</Label>

                        <div className="space-y-1.5">
                            <Label htmlFor="officialLink" className="text-xs text-muted-foreground">رابط الموقع الرسمي</Label>
                            <Input id="officialLink" type="url" placeholder="https://..." value={officialLink} onChange={(e) => setOfficialLink(e.target.value)} />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="androidLink" className="text-xs text-muted-foreground">رابط Google Play (أندرويد)</Label>
                                <Input id="androidLink" type="url" placeholder="https://play.google.com/..." value={androidLink} onChange={(e) => setAndroidLink(e.target.value)} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="appleLink" className="text-xs text-muted-foreground">رابط App Store (آيفون)</Label>
                                <Input id="appleLink" type="url" placeholder="https://apps.apple.com/..." value={appleLink} onChange={(e) => setAppleLink(e.target.value)} />
                            </div>
                        </div>
                    </div>

                    <div className="space-y-3 pt-3 border-t">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-xs text-foreground">دليل التطبيق وتحسين محركات البحث (SEO)</span>
                            {isRichGuideReady ? (
                                <Badge variant="success">دليل SEO مكتمل</Badge>
                            ) : (
                                <Badge variant="warning">دليل ناقص — يحتاج نبذة + 3 ميزات</Badge>
                            )}
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                            تعبئة النبذة التفصيلية و3 ميزات على الأقل تفعّل الفهرسة المستقلة لصفحة التطبيق (/govapps/{id || 'id'}) وتوليد بيانات SoftwareApplication وFAQPage المنظّمة.
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="officialEntityId" className="font-semibold text-xs">الجهة الرسمية الصادر عنها التطبيق</Label>
                                <Select
                                    value={officialEntityId || '__sz:none__'}
                                    onValueChange={(value) => setOfficialEntityId(value === '__sz:none__' ? '' : value)}
                                >
                                    <SelectTrigger id="officialEntityId" className="h-10 w-full bg-card">
                                        <SelectValue placeholder="بدون جهة مرتبطة" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__sz:none__">بدون جهة مرتبطة</SelectItem>
                                        {officialEntities.map((entity) => (
                                            <SelectItem key={entity.id} value={entity.id}>
                                                {entity.name_ar || entity.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="verifiedAt" className="font-semibold text-xs">تاريخ آخر مراجعة وتحقق</Label>
                                <Input
                                    id="verifiedAt"
                                    type="date"
                                    value={verifiedAt}
                                    onChange={(e) => setVerifiedAt(e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="overviewAr" className="font-semibold text-xs">النبذة التفصيلية (دليل التطبيق بالعربية)</Label>
                            <Textarea
                                id="overviewAr"
                                rows={4}
                                value={overviewAr}
                                onChange={(e) => setOverviewAr(e.target.value)}
                                placeholder="اكتب نبذة واضحة (فقرة أو فقرتين) عن التطبيق والجهة المسؤولة وأبرز خدماته..."
                            />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="featuresText" className="font-semibold text-xs">أبرز الميزات (ميزة في كل سطر)</Label>
                                <Textarea
                                    id="featuresText"
                                    rows={4}
                                    value={featuresText}
                                    onChange={(e) => setFeaturesText(e.target.value)}
                                    placeholder="اكتب كل ميزة في سطر مستقل (3 ميزات على الأقل)..."
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="requirementsText" className="font-semibold text-xs">متطلبات الاستخدام (متطلب في كل سطر)</Label>
                                <Textarea
                                    id="requirementsText"
                                    rows={4}
                                    value={requirementsText}
                                    onChange={(e) => setRequirementsText(e.target.value)}
                                    placeholder="اكتب كل متطلب في سطر مستقل..."
                                />
                            </div>
                        </div>

                        <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-xs text-foreground">الأسئلة الشائعة (FAQPage)</span>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={handleAddFaq}
                                    className="gap-1.5 h-8 text-xs"
                                >
                                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>إضافة سؤال</span>
                                </Button>
                            </div>

                            {faqs.length === 0 ? (
                                <p className="text-xs text-muted-foreground rounded-lg border border-dashed border-border p-3 text-center">
                                    لا توجد أسئلة شائعة بعد. أضف أسئلة وإجابات شائعة لتحسين ظهور الصفحة في نتائج البحث.
                                </p>
                            ) : (
                                <div className="space-y-2.5">
                                    {faqs.map((faq, index) => (
                                        <div key={index} className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                                                    سؤال {index + 1}
                                                </span>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-7 w-7"
                                                    aria-label={`حذف السؤال ${index + 1}`}
                                                    onClick={() => handleRemoveFaq(index)}
                                                >
                                                    <Trash2 className="w-4 h-4 text-destructive" aria-hidden="true" />
                                                </Button>
                                            </div>
                                            <div className="space-y-1">
                                                <Label htmlFor={`faq-q-${index}`} className="text-xs text-muted-foreground">السؤال</Label>
                                                <Input
                                                    id={`faq-q-${index}`}
                                                    value={faq.q}
                                                    onChange={(e) => handleUpdateFaq(index, 'q', e.target.value)}
                                                    placeholder="مثال: كيف أتأكد من تحميل النسخة الرسمية؟"
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <Label htmlFor={`faq-a-${index}`} className="text-xs text-muted-foreground">الإجابة</Label>
                                                <Textarea
                                                    id={`faq-a-${index}`}
                                                    rows={2}
                                                    value={faq.a}
                                                    onChange={(e) => handleUpdateFaq(index, 'a', e.target.value)}
                                                    placeholder="إجابة دقيقة ومختصرة..."
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="space-y-3 pt-3 border-t">
                        <span className="font-bold text-xs text-foreground">تنويه أو تحذير أعلى الصفحة (اختياري)</span>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="noticeTone" className="font-semibold text-xs">نوع التنويه</Label>
                                <Select
                                    value={noticeTone}
                                    onValueChange={(value) => setNoticeTone(value as GovAppNoticeTone)}
                                >
                                    <SelectTrigger id="noticeTone" className="h-10 w-full bg-card">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="destructive">تحذير أمني عاجل</SelectItem>
                                        <SelectItem value="warning">تنبيه مهم</SelectItem>
                                        <SelectItem value="info">معلومة إرشادية</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="noticeExpiresAt" className="font-semibold text-xs">تاريخ انتهاء العرض (اختياري)</Label>
                                <Input
                                    id="noticeExpiresAt"
                                    type="date"
                                    value={noticeExpiresAt}
                                    onChange={(e) => setNoticeExpiresAt(e.target.value)}
                                />
                            </div>
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="noticeTitle" className="font-semibold text-xs">عنوان التنويه</Label>
                            <Input
                                id="noticeTitle"
                                value={noticeTitle}
                                onChange={(e) => setNoticeTitle(e.target.value)}
                                placeholder="مثال: تنويه أمني مهم حول رابط مزيّف"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="noticeBody" className="font-semibold text-xs">نص التنويه</Label>
                            <Textarea
                                id="noticeBody"
                                rows={3}
                                value={noticeBody}
                                onChange={(e) => setNoticeBody(e.target.value)}
                                placeholder="اترك العنوان والنص فارغين لإخفاء التنويه..."
                            />
                        </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t">
                        <Label htmlFor="is_active" className="cursor-pointer font-semibold text-xs">تفعيل الظهور في الدليل العام</Label>
                        <Switch id="is_active" checked={isActive} onCheckedChange={setIsActive} />
                    </div>

                    <div className="flex justify-end gap-2 pt-4">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
                        <Button type="submit" disabled={processing}>
                            {processing ? 'جاري الحفظ...' : (isEdit ? 'حفظ التغييرات' : 'إضافة التطبيق')}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
