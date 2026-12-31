import React, { useEffect, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import { useJsonForm } from '@/Lib/useJsonForm';
import { Alert, AlertDescription } from '@/Components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/Components/ui/dialog';
import { Input } from '@/Components/ui/input';
import { Textarea } from '@/Components/ui/textarea';
import { Label } from '@/Components/ui/label';
import { Button } from '@/Components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { Switch } from '@/Components/ui/switch';
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
import { UploadCloud, Image as ImageIcon, Info } from 'lucide-react';
import type { AdminOfficialEntity, OfficialCategory, SocialLinks } from '@/Domain/syofficial/types';
import { syOfficialAdminApi } from '@/Domain/syofficial/api';
import { SOCIAL_PLATFORMS } from '@/Domain/syofficial/social';
import { governorateOptions } from '@/Domain/geography/governorates';

interface EntityDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    entity?: AdminOfficialEntity | null;
    categories: OfficialCategory[];
}

const PEOPLE_CATEGORIES = new Set(['ministers', 'governors', 'public_figures']);

/** One field per platform in the vocabulary, so a new platform needs no edit here. */
function toSocials(socials?: SocialLinks | null): Record<string, string> {
    return Object.fromEntries(
        SOCIAL_PLATFORMS.map((platform) => [platform.key, socials?.[platform.key] ?? '']),
    );
}

export default function EntityDialog({ open, onOpenChange, entity, categories }: EntityDialogProps) {
    const isEditing = !!entity;
    const isLegacyPeopleEntity = !!entity && PEOPLE_CATEGORIES.has(entity.category_id);
    const nonPeopleCategories = categories.filter((c) => !PEOPLE_CATEGORIES.has(c.id));
    const selectableCategories = categories.filter(
        (c) => !PEOPLE_CATEGORIES.has(c.id) || (isLegacyPeopleEntity && c.id === entity?.category_id),
    );
    const defaultCategoryId = nonPeopleCategories[0]?.id || '';
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    // Release the blob behind a local preview once it is replaced or the
    // dialog unmounts; server URLs are left alone.
    useEffect(() => () => {
        if (imagePreview?.startsWith('blob:')) URL.revokeObjectURL(imagePreview);
    }, [imagePreview]);
    const imageInputRef = useRef<HTMLInputElement>(null);

    const governorateChoices = governorateOptions();

    const { data, setData, post, put, processing, errors, reset } = useJsonForm({
        id: entity?.id || '',
        category_id: entity?.category_id || defaultCategoryId,
        governorate_id: entity?.governorate_id || '',
        name: entity?.name || '',
        name_ar: entity?.name_ar || '',
        description: entity?.description || '',
        description_ar: entity?.description_ar || '',
        image_file: null as File | null,
        is_active: entity?.is_active ?? true,
        socials: toSocials(entity?.socials),
    });

    useEffect(() => {
        if (entity) {
            setData({
                id: entity.id,
                category_id: entity.category_id,
                governorate_id: entity.governorate_id || '',
                name: entity.name,
                name_ar: entity.name_ar,
                description: entity.description || '',
                description_ar: entity.description_ar || '',
                image_file: null,
                is_active: entity.is_active,
                socials: toSocials(entity.socials),
            });
            setImagePreview(entity.image && (entity.image.startsWith('http') || entity.image.startsWith('/')) ? entity.image : null);
        } else {
            reset();
            setImagePreview(null);
        }
    }, [entity]);

    const handleSocialChange = (key: string, value: string) => {
        setData('socials', {
            ...data.socials,
            [key]: value,
        });
    };

    const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setData('image_file', file);
            setImagePreview(URL.createObjectURL(file));
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const endpoint = isEditing
            ? syOfficialAdminApi.entityEndpoint(entity.id)
            : syOfficialAdminApi.entitiesEndpoint();

        // An edit is the PUT (sent as POST with `_method` when it carries a file).
        (isEditing ? put : post)(endpoint, {
            onSuccess: () => {
                onOpenChange(false);
                reset();
            },
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto" dir="rtl">
                <DialogHeader>
                    <DialogTitle>{isEditing ? 'تعديل بيانات الجهة الرسمية' : 'إضافة جهة رسمية جديدة'}</DialogTitle>
                    <DialogDescription>بيانات الجهة وشعارها وحساباتها الرسمية كما تظهر في دليل الحسابات الرسمية.</DialogDescription>
                </DialogHeader>

                {isLegacyPeopleEntity && (
                    <Alert variant="warning">
                        <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <AlertDescription>
                            تُدار حسابات المسؤولين والشخصيات العامة حصراً من قسم{' '}
                            <Link
                                href="/admin/govtcvs"
                                className="font-semibold underline underline-offset-4 hover:text-primary"
                            >
                                السير الذاتية للمسؤولين (<span dir="ltr">/admin/govtcvs</span>)
                            </Link>
                            . إذا كان هذا السجل مرتبطاً بملف مسؤول، يُرجى تعديله من هناك.
                        </AlertDescription>
                    </Alert>
                )}

                <form onSubmit={handleSubmit} className="space-y-4 py-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {!isEditing ? (
                            <div className="space-y-2">
                                <Label htmlFor="ent_id">معرف الجهة (ID - بالإنجليزية)</Label>
                                <Input
                                    id="ent_id"
                                    placeholder="مثال: gov-damascus"
                                    value={data.id}
                                    onChange={(e) => setData('id', e.target.value)}
                                    dir="ltr" className="text-left"
                                    {...fieldA11y('entity-id-error', errors.id)}
                                />
                                <FieldError id="entity-id-error" message={errors.id} />
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <Label>معرف الجهة</Label>
                                <Input value={entity.id} disabled dir="ltr" className="bg-muted text-left" />
                            </div>
                        )}

                        <div className="space-y-2">
                            <Label htmlFor="category_id">الفئة</Label>
                            <Select value={data.category_id} onValueChange={(val) => setData('category_id', val)}>
                                <SelectTrigger className="w-full" aria-label="اختر الفئة" {...fieldA11y('entity-category-error', errors.category_id)}>
                                    <SelectValue placeholder="اختر الفئة" />
                                </SelectTrigger>
                                <SelectContent>
                                    {selectableCategories.map((c) => (
                                        <SelectItem key={c.id} value={c.id}>
                                            {c.label_ar} ({c.label_en})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <FieldError id="entity-category-error" message={errors.category_id} />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="governorate_id">المحافظة (اختياري)</Label>
                        <Select
                            value={data.governorate_id || 'none'}
                            onValueChange={(val) => setData('governorate_id', val === 'none' ? '' : val)}
                        >
                            <SelectTrigger
                                id="governorate_id"
                                className="w-full"
                                aria-label="اختر المحافظة"
                                {...fieldA11y('entity-governorate-error', errors.governorate_id)}
                            >
                                <SelectValue placeholder="وطني / بدون محافظة" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="none">وطني / بدون محافظة</SelectItem>
                                {governorateChoices.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value}>
                                        {opt.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <FieldError id="entity-governorate-error" message={errors.governorate_id} />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="name_ar">الاسم بالعربية</Label>
                            <Input
                                id="name_ar"
                                placeholder="محافظة دمشق"
                                value={data.name_ar}
                                onChange={(e) => setData('name_ar', e.target.value)}
                                {...fieldA11y('entity-name-ar-error', errors.name_ar)}
                            />
                            <FieldError id="entity-name-ar-error" message={errors.name_ar} />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="name">الاسم بالإنجليزية</Label>
                            <Input
                                id="name"
                                placeholder="Damascus Governorate"
                                value={data.name}
                                onChange={(e) => setData('name', e.target.value)}
                                dir="ltr" className="text-left"
                                {...fieldA11y('entity-name-error', errors.name)}
                            />
                            <FieldError id="entity-name-error" message={errors.name} />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="desc_ar">الوصف بالعربية (اختياري)</Label>
                            <Textarea
                                id="desc_ar"
                                rows={2}
                                value={data.description_ar}
                                onChange={(e) => setData('description_ar', e.target.value)}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="desc">الوصف بالإنجليزية (اختياري)</Label>
                            <Textarea
                                id="desc"
                                rows={2}
                                value={data.description}
                                onChange={(e) => setData('description', e.target.value)}
                                dir="ltr" className="text-left"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label id="image_file-label">الشعار / الصورة (يتم تحويلها لـ WebP ورفعها لـ R2)</Label>
                        <div className="flex items-center gap-4 border border-dashed border-border rounded-xl p-4 bg-card">
                            <div className="w-16 h-16 rounded-lg overflow-hidden bg-muted flex items-center justify-center flex-shrink-0 border">
                                {imagePreview ? (
                                    <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                                ) : (
                                    <ImageIcon className="w-8 h-8 text-muted-foreground/40" />
                                )}
                            </div>
                            <div className="flex-1">
                                <input
                                    ref={imageInputRef}
                                    type="file"
                                    accept="image/*"
                                    onChange={handleImageChange}
                                    className="hidden"
                                    aria-hidden="true"
                                    tabIndex={-1}
                                />
                                <button
                                    type="button"
                                    onClick={() => imageInputRef.current?.click()}
                                    aria-labelledby="image_file-label image_file-action"
                                    aria-invalid={errors.image_file ? true : undefined}
                                    aria-describedby={errors.image_file ? 'entity-image-error' : undefined}
                                    className="cursor-pointer inline-flex items-center gap-2 leading-none px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                >
                                    <UploadCloud className="w-4 h-4" aria-hidden="true" />
                                    <span id="image_file-action">اختر صورة جديدة</span>
                                </button>
                                <p className="text-xs text-muted-foreground mt-1">يدعم PNG, JPG, WEBP (حجم أقصى 5 ميغابايت)</p>
                            </div>
                        </div>
                        <FieldError id="entity-image-error" message={errors.image_file} />
                    </div>

                    <div className="space-y-3 pt-2 border-t">
                        <h4 className="font-bold text-sm text-foreground">روابط وسائل التواصل الاجتماعي</h4>
                        
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            {SOCIAL_PLATFORMS.map((platform) => (
                                <div key={platform.key}>
                                    <Label className="text-xs" htmlFor={`social-${platform.key}`}>
                                        {platform.formLabelAr}
                                    </Label>
                                    <Input
                                        id={`social-${platform.key}`}
                                        aria-label={platform.inputAriaLabel}
                                        value={data.socials[platform.key] ?? ''}
                                        onChange={(e) => handleSocialChange(platform.key, e.target.value)}
                                        placeholder={platform.placeholder}
                                        dir="ltr"
                                        spellCheck={false}
                                        autoCapitalize="none"
                                        autoComplete="off"
                                        className="text-start h-9"
                                    />
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t">
                        <Label htmlFor="ent_active">مفعلة وتظهر للعموم</Label>
                        <Switch
                            id="ent_active"
                            checked={data.is_active}
                            onCheckedChange={(checked) => setData('is_active', checked)}
                        />
                    </div>

                    <DialogFooter className="gap-2 sm:gap-0 pt-4">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            إلغاء
                        </Button>
                        <Button type="submit" disabled={processing}>
                            {isEditing ? 'حفظ التغييرات' : 'إضافة الجهة'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
