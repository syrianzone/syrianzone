import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/Components/ui/dialog';
import { Button } from '@/Components/ui/button';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { Textarea } from '@/Components/ui/textarea';
import { Switch } from '@/Components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
import { notify } from '@/Lib/notify';
import { adminWrite } from '@/Lib/useJsonForm';
import { ImagePlus } from 'lucide-react';
import type { GuessWhoCategoryData } from './CategoryDialog';

export interface GuessWhoCharacterData {
    id: number;
    category_id: number;
    name_ar: string;
    name_en: string;
    image_path: string;
    image_url?: string;
    attributes?: Record<string, string> | null;
    is_active: boolean;
    category?: { id: number; name_ar: string };
}

export function guessWhoImageSrc(ch: Pick<GuessWhoCharacterData, 'image_path' | 'image_url'>): string {
    if (ch.image_url) return ch.image_url;
    if (ch.image_path.startsWith('http://') || ch.image_path.startsWith('https://') || ch.image_path.startsWith('/')) {
        return ch.image_path;
    }
    return `/storage/${ch.image_path}`;
}

/** Parse `key: value` lines into an object (Filament KeyValue equivalent). */
function parseAttributes(text: string): Record<string, string> | null {
    const out: Record<string, string> = {};
    for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const sep = trimmed.indexOf(':');
        if (sep === -1) continue;
        const key = trimmed.slice(0, sep).trim();
        const value = trimmed.slice(sep + 1).trim();
        if (key) out[key] = value;
    }
    return Object.keys(out).length > 0 ? out : null;
}

function stringifyAttributes(attrs?: Record<string, string> | null): string {
    if (!attrs) return '';
    return Object.entries(attrs).map(([k, v]) => `${k}: ${v}`).join('\n');
}

interface CharacterDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    character: GuessWhoCharacterData | null;
    categories: GuessWhoCategoryData[];
    defaultCategoryId?: number | null;
}

export default function CharacterDialog({ open, onOpenChange, character, categories, defaultCategoryId }: CharacterDialogProps) {
    const isEdit = !!character;

    const [categoryId, setCategoryId] = useState<string>('');
    const [nameAr, setNameAr] = useState('');
    const [nameEn, setNameEn] = useState('');
    const [attributesText, setAttributesText] = useState('');
    const [isActive, setIsActive] = useState(true);
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    // Release the blob behind a local preview once it is replaced or the
    // dialog unmounts; server URLs are left alone.
    useEffect(() => () => {
        if (imagePreview?.startsWith('blob:')) URL.revokeObjectURL(imagePreview);
    }, [imagePreview]);
    const [processing, setProcessing] = useState(false);
    const [imageError, setImageError] = useState<string | null>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const imageTriggerRef = useRef<HTMLButtonElement>(null);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const formRef = useRef<HTMLFormElement>(null);

    // After the server rejects the save, focus the first invalid field so its
    // message is announced where it can be fixed.
    useEffect(() => {
        if (Object.keys(errors).length === 0) return;
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }, [errors]);

    useEffect(() => {
        if (character) {
            setCategoryId(String(character.category_id));
            setNameAr(character.name_ar || '');
            setNameEn(character.name_en || '');
            setAttributesText(stringifyAttributes(character.attributes));
            setIsActive(character.is_active ?? true);
            setImagePreview(guessWhoImageSrc(character));
        } else {
            setCategoryId(defaultCategoryId ? String(defaultCategoryId) : (categories[0] ? String(categories[0].id) : ''));
            setNameAr('');
            setNameEn('');
            setAttributesText('');
            setIsActive(true);
            setImagePreview(null);
        }
        setImageFile(null);
        setImageError(null);
        setErrors({});
    }, [character, open]);

    const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setImageFile(file);
            setImageError(null);
            setImagePreview(URL.createObjectURL(file));
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!categoryId) return;
        // The picker input is hidden, so the browser cannot focus it to show
        // its own "required" bubble; report a missing image beside the button.
        if (!isEdit && !imageFile) {
            setImageError('اختر صورة للشخصية');
            imageTriggerRef.current?.focus();
            return;
        }
        setProcessing(true);

        const formData = new FormData();
        formData.append('category_id', categoryId);
        formData.append('name_ar', nameAr);
        formData.append('name_en', nameEn);
        formData.append('is_active', isActive ? '1' : '0');
        const attrs = parseAttributes(attributesText);
        if (attrs) {
            Object.entries(attrs).forEach(([k, v]) => formData.append(`attributes[${k}]`, v));
        }
        if (imageFile) {
            formData.append('image_file', imageFile);
        }

        const opts = {
            onSuccess: () => onOpenChange(false),
            onFieldErrors: (errs: Record<string, string>) => {
                setErrors(errs);
                const shown = ['category_id', 'name_ar', 'name_en', 'image_file'];
                if (!Object.keys(errs).some((key) => shown.includes(key))) {
                    notify.error(Object.values(errs)[0] ?? 'تعذر حفظ الشخصية');
                }
            },
        };
        if (isEdit) {
            // A PUT carrying a file goes as POST with Laravel's `_method` override.
            formData.append('_method', 'PUT');
            void adminWrite('post', `/api/v1/admin/guesswho/characters/${character.id}`, formData, opts).finally(() => setProcessing(false));
        } else {
            void adminWrite('post', '/api/v1/admin/guesswho/characters', formData, opts).finally(() => setProcessing(false));
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-xl max-h-[90dvh] overflow-y-auto" dir="rtl">
                <DialogHeader>
                    <DialogTitle className="text-xl font-bold">
                        {isEdit ? `تعديل الشخصية: ${character.name_ar}` : 'إضافة شخصية جديدة'}
                    </DialogTitle>
                    <DialogDescription>بيانات الشخصية وصورتها وسماتها (مثال: gender: male).</DialogDescription>
                </DialogHeader>

                <form ref={formRef} onSubmit={handleSubmit} className="space-y-4 pt-2">
                    <div className="space-y-1.5">
                        <Label htmlFor="gw-char-category" className="font-semibold text-xs">الفئة</Label>
                        <Select value={categoryId} onValueChange={setCategoryId}>
                            <SelectTrigger id="gw-char-category" {...fieldA11y('gw-char-category-error', errors.category_id)}>
                                <SelectValue placeholder="اختر الفئة" />
                            </SelectTrigger>
                            <SelectContent>
                                {categories.map((c) => (
                                    <SelectItem key={c.id} value={String(c.id)}>{c.name_ar}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <FieldError id="gw-char-category-error" message={errors.category_id} />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label htmlFor="gw-char-nameAr" className="font-semibold text-xs">الاسم (بالعربية)</Label>
                            <Input id="gw-char-nameAr" value={nameAr} onChange={(e) => setNameAr(e.target.value)} required {...fieldA11y('gw-char-nameAr-error', errors.name_ar)} />
                            <FieldError id="gw-char-nameAr-error" message={errors.name_ar} />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="gw-char-nameEn" className="font-semibold text-xs">الاسم (بالإنكليزية)</Label>
                            <Input id="gw-char-nameEn" value={nameEn} onChange={(e) => setNameEn(e.target.value)} required dir="ltr" {...fieldA11y('gw-char-nameEn-error', errors.name_en)} />
                            <FieldError id="gw-char-nameEn-error" message={errors.name_en} />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label id="gw-char-image-label" className="font-semibold text-xs">صورة الشخصية {isEdit ? '(اتركها فارغة للإبقاء على الحالية)' : ''}</Label>
                        <div className="flex items-center gap-4">
                            <div className="w-16 h-16 rounded-full overflow-hidden bg-muted border flex items-center justify-center flex-shrink-0">
                                {imagePreview ? (
                                    <img src={imagePreview} alt="" className="w-full h-full object-cover" />
                                ) : (
                                    <ImagePlus className="w-8 h-8 text-muted-foreground/40" />
                                )}
                            </div>
                            <div className="flex-1">
                                <button
                                    ref={imageTriggerRef}
                                    type="button"
                                    onClick={() => imageInputRef.current?.click()}
                                    aria-labelledby="gw-char-image-label gw-char-image-action"
                                    aria-invalid={imageError || errors.image_file ? true : undefined}
                                    aria-describedby={imageError || errors.image_file ? 'gw-char-image-error' : undefined}
                                    className="cursor-pointer inline-flex items-center gap-2 leading-none px-3 py-2 border border-border rounded-xl text-xs font-semibold hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                >
                                    <ImagePlus className="w-4 h-4" aria-hidden="true" />
                                    <span id="gw-char-image-action">اختر صورة</span>
                                </button>
                                <input ref={imageInputRef} type="file" accept="image/*" className="hidden" aria-hidden="true" tabIndex={-1} onChange={handleImageChange} />
                                <FieldError id="gw-char-image-error" message={imageError ?? errors.image_file} />
                            </div>
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="gw-char-attrs" className="font-semibold text-xs">السمات (سطر لكل سمة بصيغة key: value)</Label>
                        <Textarea
                            id="gw-char-attrs"
                            rows={3}
                            dir="ltr"
                            value={attributesText}
                            onChange={(e) => setAttributesText(e.target.value)}
                            placeholder={'gender: male\nglasses: true'}
                        />
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t">
                        <Label htmlFor="gw-char-active" className="cursor-pointer font-semibold text-xs">تفعيل الظهور في اللعبة</Label>
                        <Switch id="gw-char-active" checked={isActive} onCheckedChange={setIsActive} />
                    </div>

                    <div className="flex justify-end gap-2 pt-4">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
                        <Button type="submit" disabled={processing}>
                            {processing ? 'جاري الحفظ...' : (isEdit ? 'حفظ التغييرات' : 'إضافة الشخصية')}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
