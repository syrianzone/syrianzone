import { useEffect, useMemo, useRef, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { Button } from '@/Components/ui/button';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { Textarea } from '@/Components/ui/textarea';
import { Switch } from '@/Components/ui/switch';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/Components/ui/select';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
import { SubmissionSignInPrompt } from '@/Components/auth/SubmissionSignInPrompt';
import { CheckCircle2, Loader2, PencilLine, PlusCircle, Search, X } from 'lucide-react';
import { normalizeArabic } from '@/Lib/arabic';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { appendQueryParams } from '@/Lib/authRedirect';
import { trackEvent } from '@/Lib/analyticsConsent';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import { suggestionsApi } from '@/Domain/suggestions/api';
import {
    JUSTICE_SECTION_OPTIONS,
    JUSTICE_VERDICT_STATUS_OPTIONS,
} from './justiceOptions';
import type {
    DirectorySuggestionPayload,
    SuggestionCategoryOption,
    SuggestionKind,
    SuggestionModule,
    SuggestionTargetOption,
} from '@/Domain/suggestions/types';

interface ModuleCopy {
    dialogTitleAdd: string;
    dialogTitleEdit: string;
    dialogDescription: string;
    addTabLabel: string;
    editTabLabel: string;
    addTitleLabel: string;
    addTitlePlaceholder: string;
    editTitleLabel: string;
    editTitlePlaceholder: string;
    targetPickerLabel: string;
    targetSearchPlaceholder: string;
    detailsPlaceholderAdd: string;
    detailsPlaceholderEdit: string;
    sourceLabel: string;
}

const MODULE_COPY: Record<SuggestionModule, ModuleCopy> = {
    govtcvs: {
        dialogTitleAdd: 'إضافة مسؤول أو اقتراح تعديل',
        dialogTitleEdit: 'اقتراح تعديل على ملف المسؤول',
        dialogDescription:
            'شاركنا معلومة موثّقة عن تعيين جديد أو تعديل في سيرة ومنصب مسؤول حكومي، وسيراجعها فريق التحرير قبل نشرها.',
        addTabLabel: 'إضافة مسؤول جديد',
        editTabLabel: 'تعديل ملف موجود',
        addTitleLabel: 'الاسم الكامل للمسؤول',
        addTitlePlaceholder: 'مثال: المهندس أحمد رواد رمضان',
        editTitleLabel: 'ملخص التعديل المقترح (اختياري)',
        editTitlePlaceholder: 'مثال: تحديث المنصب الحالي أو تصحيح السيرة الذاتية',
        targetPickerLabel: 'اختر المسؤول المراد تعديل ملفه (اختياري)',
        targetSearchPlaceholder: 'ابحث باسم المسؤول...',
        detailsPlaceholderAdd: 'اذكر السيرة الذاتية، المنصب، تاريخ التعيين، أو أي معلومات موثّقة...',
        detailsPlaceholderEdit: 'وضّح التعديل المطلوب (تغيير منصب، تصحيح اسم، معلومة ناقصة في السيرة)...',
        sourceLabel: 'رابط المصدر الرسمي مثل سانا أو الإخبارية أو موقع الوزارة (اختياري)',
    },
    syofficial: {
        dialogTitleAdd: 'إضافة حساب رسمي أو اقتراح تعديل',
        dialogTitleEdit: 'اقتراح تعديل على الحسابات الرسمية',
        dialogDescription:
            'أضف جهة أو حساباً رسمياً موثّقاً أو أبلغ عن رابط معطّل أو تغيير في الحسابات الرسمية ليراجعه المحررون.',
        addTabLabel: 'إضافة جهة أو حساب جديد',
        editTabLabel: 'تعديل جهة موجودة',
        addTitleLabel: 'اسم الجهة أو الشخصية الرسمية',
        addTitlePlaceholder: 'مثال: وزارة الاقتصاد والتجارة الخارجية',
        editTitleLabel: 'ملخص التعديل المقترح (اختياري)',
        editTitlePlaceholder: 'مثال: إضافة قناة تيليغرام الرسمية أو تصحيح رابط X',
        targetPickerLabel: 'اختر الجهة المراد تعديلها (اختياري)',
        targetSearchPlaceholder: 'ابحث باسم الجهة أو الشخصية...',
        detailsPlaceholderAdd: 'اذكر تفاصيل الجهة وروابط حساباتها الرسمية على المنصات المختلفة...',
        detailsPlaceholderEdit: 'وضّح الرابط الجديد أو الرابط المعطّل أو التصحيح المطلوب...',
        sourceLabel: 'رابط مصدر يثبت رسمية الحساب (اختياري)',
    },
    govapps: {
        dialogTitleAdd: 'إضافة تطبيق حكومي أو اقتراح تعديل',
        dialogTitleEdit: 'اقتراح تعديل على تطبيق حكومي',
        dialogDescription:
            'اقترح تطبيقاً حكومياً سورياً رسمياً جديداً أو أبلغ عن تحديث في روابط المتاجر والموقع الرسمي.',
        addTabLabel: 'إضافة تطبيق جديد',
        editTabLabel: 'تعديل تطبيق موجود',
        addTitleLabel: 'اسم التطبيق الحكومي',
        addTitlePlaceholder: 'مثال: تطبيق شام كاش أو بوابة الخدمات الحكومية',
        editTitleLabel: 'ملخص التعديل المقترح (اختياري)',
        editTitlePlaceholder: 'مثال: تحديث رابط App Store أو تصحيح الوصف',
        targetPickerLabel: 'اختر التطبيق المراد تعديله (اختياري)',
        targetSearchPlaceholder: 'ابحث باسم التطبيق...',
        detailsPlaceholderAdd: 'اشرح وظيفة التطبيق والجهة الحكومية المطوّرة له...',
        detailsPlaceholderEdit: 'وضّح التعديل المطلوب على التطبيق أو روابط التحميل...',
        sourceLabel: 'رابط الإعلان الرسمي عن التطبيق (اختياري)',
    },
    phonebook: {
        dialogTitleAdd: 'إضافة رقم رسمي أو اقتراح تعديل',
        dialogTitleEdit: 'اقتراح تعديل على رقم في الدليل',
        dialogDescription:
            'ساهم بإضافة رقم طوارئ أو خدمة رسمية أو واتساب حكومي، أو أبلغ عن رقم تغيّر أو لم يعد يعمل.',
        addTabLabel: 'إضافة رقم جديد',
        editTabLabel: 'تعديل رقم موجود',
        addTitleLabel: 'اسم الجهة أو الخدمة',
        addTitlePlaceholder: 'مثال: شكاوى كهرباء دمشق',
        editTitleLabel: 'ملخص التعديل المقترح (اختياري)',
        editTitlePlaceholder: 'مثال: تحديث الرقم الجديد أو إضافة دعم واتساب',
        targetPickerLabel: 'اختر الجهة المراد تعديل رقمها (اختياري)',
        targetSearchPlaceholder: 'ابحث باسم الجهة أو الرقم...',
        detailsPlaceholderAdd: 'اذكر أوقات العمل أو نطاق التغطية أو أي ملاحظات مفيدة للمواطنين...',
        detailsPlaceholderEdit: 'وضّح الرقم الجديد أو سبب التعديل (رقم مغلق، تغيّر التحويلة...)...',
        sourceLabel: 'رابط المصدر الرسمي للرقم (اختياري)',
    },
    abroad: {
        dialogTitleAdd: 'إضافة مصدر أو اقتراح تعديل',
        dialogTitleEdit: 'اقتراح تعديل على مصدر في الدليل',
        dialogDescription:
            'اقترح جهة حكومية أو بعثة أو منظمة مسجّلة تخدم السوريين في الخارج، أو أبلغ عن رابط معطّل أو تغيير في بيانات مصدر موجود.',
        addTabLabel: 'إضافة مصدر جديد',
        editTabLabel: 'تعديل مصدر موجود',
        addTitleLabel: 'اسم الجهة أو المصدر',
        addTitlePlaceholder: 'مثال: مفوضية اللاجئين في تركيا أو بوابة الخدمات الحكومية',
        editTitleLabel: 'ملخص التعديل المقترح (اختياري)',
        editTitlePlaceholder: 'مثال: تحديث الرابط الرسمي أو إضافة حساب موثّق',
        targetPickerLabel: 'اختر المصدر المراد تعديله (اختياري)',
        targetSearchPlaceholder: 'ابحث باسم المصدر...',
        detailsPlaceholderAdd: 'اذكر الخدمات التي تقدّمها الجهة، واللغات المتاحة، وأي ملاحظات مفيدة...',
        detailsPlaceholderEdit: 'وضّح الرابط الجديد أو الرابط المعطّل أو التصحيح المطلوب...',
        sourceLabel: 'رابط مصدر يثبت صحة الجهة أو التعديل (اختياري)',
    },
    sites: {
        dialogTitleAdd: 'إضافة موقع أو اقتراح تعديل',
        dialogTitleEdit: 'اقتراح تعديل على موقع في الدليل',
        dialogDescription:
            'اقترح موقعاً سورياً جديداً لإضافته إلى الدليل، أو أبلغ عن رابط معطّل أو تحديث في بيانات موقع موجود.',
        addTabLabel: 'إضافة موقع جديد',
        editTabLabel: 'تعديل موقع موجود',
        addTitleLabel: 'اسم الموقع',
        addTitlePlaceholder: 'مثال: ذاكرة إبداعية للثورة السورية',
        editTitleLabel: 'ملخص التعديل المقترح (اختياري)',
        editTitlePlaceholder: 'مثال: تحديث رابط الموقع أو تعديل التصنيف',
        targetPickerLabel: 'اختر الموقع المراد تعديله (اختياري)',
        targetSearchPlaceholder: 'ابحث باسم الموقع...',
        detailsPlaceholderAdd: 'اكتب وصفاً موجزاً عن الموقع وما يقدّمه...',
        detailsPlaceholderEdit: 'وضّح الرابط الجديد أو التصحيح المطلوب أو سبب الإبلاغ...',
        sourceLabel: 'رابط مصدر إضافي (اختياري)',
    },
    jobs: {
        dialogTitleAdd: 'إضافة وظيفة أو اقتراح تعديل',
        dialogTitleEdit: 'اقتراح تعديل على وظيفة',
        dialogDescription:
            'أضف وظيفة شاغرة أعلنتها جهة سورية على موقعها، أو أبلغ عن وظيفة أُغلقت أو تغيّرت بياناتها، وسيراجعها فريق التحرير قبل نشرها.',
        addTabLabel: 'إضافة وظيفة جديدة',
        editTabLabel: 'تعديل وظيفة موجودة',
        addTitleLabel: 'المسمى الوظيفي',
        addTitlePlaceholder: 'مثال: محاسب أو مهندسة برمجيات',
        editTitleLabel: 'ملخص التعديل المقترح (اختياري)',
        editTitlePlaceholder: 'مثال: أُغلق باب التقديم أو تغيّر الموعد',
        targetPickerLabel: 'اختر الوظيفة المراد تعديلها (اختياري)',
        targetSearchPlaceholder: 'ابحث بالمسمى أو الجهة...',
        detailsPlaceholderAdd: 'اذكر نوع الدوام وأهم الشروط وطريقة التقديم...',
        detailsPlaceholderEdit: 'وضّح ما تغيّر: أُغلقت الوظيفة، رابط معطّل، موعد جديد...',
        sourceLabel: 'رابط مصدر إضافي (اختياري)',
    },
    codex: {
        dialogTitleAdd: 'اقتراح مشروع مفتوح المصدر',
        dialogTitleEdit: 'اقتراح تعديل على مشروع في كوديكس',
        dialogDescription:
            'شاركنا مشروعاً سورياً مفتوح المصدر أو اقترح تحديث بيانات مشروع مدرج في الدليل ليراجعه الفريق.',
        addTabLabel: 'مشروع جديد',
        editTabLabel: 'تعديل مشروع موجود',
        addTitleLabel: 'اسم المشروع',
        addTitlePlaceholder: 'مثال: SyrOTP أو المساحة السورية',
        editTitleLabel: 'ملخص التعديل المقترح (اختياري)',
        editTitlePlaceholder: 'مثال: تحديث رابط الموقع أو تغيير حالة المشروع',
        targetPickerLabel: 'اختر المشروع المراد تعديله',
        targetSearchPlaceholder: 'ابحث باسم المشروع أو المستودع...',
        detailsPlaceholderAdd: 'اكتب وصفاً موجزاً لفكرة المشروع والفائدة التي يقدّمها...',
        detailsPlaceholderEdit: 'وضّح التعديل المطلوب (تحديث الوصف، تغيير حالة المشروع، إضافة مشرف)...',
        sourceLabel: 'رابط مرجعي أو مستودع محدّث (اختياري)',
    },
    martyrs: {
        dialogTitleAdd: 'إضافة شهيد أو طلب تصحيح',
        dialogTitleEdit: 'طلب تصحيح أو إزالة',
        dialogDescription: 'يراجع فريق التحرير كل طلب قبل أن يظهر في الصفحة.',
        addTabLabel: 'إضافة شهيد',
        editTabLabel: 'تصحيح أو إزالة',
        addTitleLabel: 'الاسم الكامل',
        addTitlePlaceholder: 'الاسم واسم الأب والكنية',
        editTitleLabel: 'الاسم أو ملخص الطلب (اختياري)',
        editTitlePlaceholder: 'مثال: تصحيح تاريخ الاستشهاد أو إزالة صورة',
        targetPickerLabel: 'اختر الاسم (اختياري)',
        targetSearchPlaceholder: 'ابحث بالاسم...',
        detailsPlaceholderAdd: 'صلتك بالشهيد، وكيف نتأكد من المعلومات، ورابط صورة واضحة إن وُجد. يقرأ المحررون هذه الملاحظات ولا تُنشر.',
        detailsPlaceholderEdit: 'ما الخطأ وما الصواب؟ وإن كنت من الأسرة وتطلب الإزالة فاذكر ذلك.',
        sourceLabel: 'رابط مصدر أو خبر (اختياري)',
    },
    justice: {
        dialogTitleAdd: 'إضافة سجل أو الإبلاغ عن خطأ',
        dialogTitleEdit: 'الإبلاغ عن خطأ أو اقتراح تحديث',
        dialogDescription:
            'شاركنا حكماً قضائياً جديداً أو تحديثاً على وضع موقوف، أو أبلغ عن خطأ في الأسماء أو المناصب أو المصادر؛ يراجع فريق التحرير كل مساهمة قبل تحديث السجل.',
        addTabLabel: 'إضافة حكم أو سجل',
        editTabLabel: 'الإبلاغ عن خطأ أو تحديث',
        addTitleLabel: 'الاسم الكامل أو عنوان السجل',
        addTitlePlaceholder: 'مثال: فلان الفلاني — حكم محكمة الجنايات الرابعة',
        editTitleLabel: 'ملخص الخطأ أو التحديث (اختياري)',
        editTitlePlaceholder: 'مثال: صدور حكم قضائي جديد أو تصحيح المنصب أو رابط لا يعمل',
        targetPickerLabel: 'اختر الشخص أو الحكم المراد تحديثه (اختياري)',
        targetSearchPlaceholder: 'ابحث بالاسم أو المنصب أو الحكم...',
        detailsPlaceholderAdd: 'اذكر ملخص الحكم أو التوقيف أو التهمة وأي تفاصيل موثّقة من مصدر رسمي...',
        detailsPlaceholderEdit:
            'وضّح الخطأ أو التحديث المطلوب بدقة (تغيّر الوضع القانوني، تصحيح معلومة، رابط معطّل، خطأ في الأرقام)...',
        sourceLabel: 'رابط المصدر الرسمي (وزارة العدل، الداخلية، الهيئة الوطنية، سانا) (اختياري)',
    },
    universities: {
        dialogTitleAdd: 'إضافة جامعة أو فرع جامعي جديد',
        dialogTitleEdit: 'اقتراح تعديل بيانات جامعة أو كلية',
        dialogDescription:
            'ساهم في تحديث بيانات الجامعات السورية: إضافة جامعة أو معهد أو كلية، تصحيح الأقساط أو أرقام التواصل أو الموقع على الخريطة، ليراجعها الفريق قبل التحديث.',
        addTabLabel: 'إضافة جامعة أو فرع',
        editTabLabel: 'تعديل بيانات موجودة',
        addTitleLabel: 'اسم الجامعة أو المعهد',
        addTitlePlaceholder: 'مثال: جامعة إيبلا الخاصة — فرع إدلب',
        editTitleLabel: 'ملخص التعديل المقترح (اختياري)',
        editTitlePlaceholder: 'مثال: تحديث أقساط العام الدراسي أو إضافة كلية جديدة',
        targetPickerLabel: 'اختر الجامعة المراد تعديل بياناتها (اختياري)',
        targetSearchPlaceholder: 'ابحث باسم الجامعة...',
        detailsPlaceholderAdd: 'اذكر المحافظة، القطاع (حكومي/خاص/معهد)، الكليات والاختصاصات، الموقع التقريبي، أو رابط الموقع الرسمي...',
        detailsPlaceholderEdit: 'وضّح التعديل المطلوب (تصحيح إحداثيات، تحديث الأقساط، إضافة اختصاص، تحديث رقم هاتف)...',
        sourceLabel: 'رابط الموقع الرسمي للجامعة أو قرار وزارة التعليم العالي (اختياري)',
    },
};

export interface DirectorySuggestionDialogProps {
    module: SuggestionModule;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    defaultKind?: SuggestionKind;
    fixedTarget?: SuggestionTargetOption | null;
    targets?: readonly SuggestionTargetOption[];
    categories?: readonly SuggestionCategoryOption[];
    defaultCategoryId?: string;
    initialTitle?: string;
    initialDetails?: string;
    /** Optional element to restore keyboard focus to when the dialog closes without a DialogTrigger. */
    returnFocusTo?: HTMLElement | null;
}

export default function DirectorySuggestionDialog({
    module,
    open,
    onOpenChange,
    defaultKind = 'add',
    fixedTarget = null,
    targets = [],
    categories = [],
    defaultCategoryId = '',
    initialTitle = '',
    initialDetails = '',
    returnFocusTo = null,
}: DirectorySuggestionDialogProps) {
    const page = usePage<{ auth?: { user?: { id: number; name?: string } | null } }>();
    const user = page.props.auth?.user ?? null;
    const copy = MODULE_COPY[module];

    const [kind, setKind] = useState<SuggestionKind>(fixedTarget ? 'edit' : defaultKind);
    const [selectedTargetId, setSelectedTargetId] = useState<string>(fixedTarget?.id ?? '');
    const [targetQuery, setTargetQuery] = useState('');
    const [title, setTitle] = useState('');
    const [details, setDetails] = useState('');
    const [sourceUrl, setSourceUrl] = useState('');

    // Module-specific structured payload fields
    const [roleTitleAr, setRoleTitleAr] = useState('');
    const [institutionNameAr, setInstitutionNameAr] = useState('');
    const [decreeRef, setDecreeRef] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [nameEn, setNameEn] = useState('');
    const [accountUrl, setAccountUrl] = useState('');
    const [officialUrl, setOfficialUrl] = useState('');
    const [androidUrl, setAndroidUrl] = useState('');
    const [appleUrl, setAppleUrl] = useState('');
    const [phoneNumber, setPhoneNumber] = useState('');
    const [isWhatsapp, setIsWhatsapp] = useState(false);
    const [abroadUrl, setAbroadUrl] = useState('');
    const [abroadPublisher, setAbroadPublisher] = useState('');
    const [siteUrl, setSiteUrl] = useState('');
    const [jobOrganization, setJobOrganization] = useState('');
    const [jobUrl, setJobUrl] = useState('');
    const [jobPlace, setJobPlace] = useState('');
    const [jobDeadline, setJobDeadline] = useState('');
    const [codexGithubUrl, setCodexGithubUrl] = useState('');
    const [codexHomepageUrl, setCodexHomepageUrl] = useState('');
    const [martyrRole, setMartyrRole] = useState('');
    const [martyrDiedOn, setMartyrDiedOn] = useState('');
    const [martyrBio, setMartyrBio] = useState('');
    const [justiceRole, setJusticeRole] = useState('');
    const [justiceVerdictStatus, setJusticeVerdictStatus] = useState('');
    const [justiceCourt, setJusticeCourt] = useState('');
    const [justiceVerdictDate, setJusticeVerdictDate] = useState('');

    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);
    const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
    const doneRef = useRef<HTMLDivElement>(null);
    const formRef = useRef<HTMLFormElement>(null);
    const openedFromRef = useRef<HTMLElement | null>(null);
    // Monotonic dialog-session token so late responses from a closed/reset form never mutate a reopened one.
    const sessionRef = useRef(0);
    // Bumped only when a submit fails, so focus moves after the errors render.
    const [failedSubmit, setFailedSubmit] = useState(0);
    // Picking or clearing a target unmounts the focused control: say where focus goes next.
    const pickerFocusRef = useRef<'change' | 'search' | null>(null);
    const changeTargetRef = useRef<HTMLButtonElement>(null);
    const targetSearchRef = useRef<HTMLInputElement>(null);

    const resetFields = (nextKind: SuggestionKind, nextTargetId: string) => {
        sessionRef.current += 1;
        setSaving(false);
        setKind(nextKind);
        setSelectedTargetId(nextTargetId);
        setTargetQuery('');
        setTitle(initialTitle);
        setDetails(initialDetails);
        setSourceUrl('');
        setRoleTitleAr('');
        setInstitutionNameAr('');
        setDecreeRef('');
        setCategoryId(defaultCategoryId);
        setNameEn('');
        setAccountUrl('');
        setOfficialUrl('');
        setAndroidUrl('');
        setAppleUrl('');
        setPhoneNumber('');
        setIsWhatsapp(false);
        setAbroadUrl('');
        setAbroadPublisher('');
        setSiteUrl('');
        setJobOrganization('');
        setJobUrl('');
        setJobPlace('');
        setJobDeadline('');
        setCodexGithubUrl('');
        setCodexHomepageUrl('');
        setMartyrRole('');
        setMartyrDiedOn('');
        setMartyrBio('');
        setJusticeRole('');
        setJusticeVerdictStatus('');
        setJusticeCourt('');
        setJusticeVerdictDate('');
        setErrors({});
        setSubmittedMessage(null);
    };

    useEffect(() => {
        if (!open) {
            sessionRef.current += 1;
            setSaving(false);
            return;
        }
        resetFields(fixedTarget ? 'edit' : defaultKind, fixedTarget?.id ?? '');
    }, [open, fixedTarget, defaultKind, defaultCategoryId, initialTitle, initialDetails]);

    useEffect(() => {
        if (submittedMessage) {
            doneRef.current?.focus();
        }
    }, [submittedMessage]);

    useEffect(() => {
        const next = pickerFocusRef.current;
        if (!next) return;
        pickerFocusRef.current = null;
        (next === 'change' ? changeTargetRef.current : targetSearchRef.current)?.focus();
    }, [selectedTargetId]);

    // After a failed submit, land on the first invalid control instead of
    // leaving focus on the submit button.
    useEffect(() => {
        if (!failedSubmit) return;
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }, [failedSubmit]);

    const filteredTargets = useMemo(() => {
        if (!targets.length) return [];
        const needle = normalizeArabic(targetQuery);
        if (!needle) return targets.slice(0, 30);
        return targets
            .filter((item) =>
                normalizeArabic([item.label, item.subtitle].filter(Boolean).join(' ')).includes(
                    needle,
                ),
            )
            .slice(0, 30);
    }, [targets, targetQuery]);

    const selectedTarget = useMemo(() => {
        if (fixedTarget) return fixedTarget;
        if (!selectedTargetId) return null;
        return targets.find((t) => t.id === selectedTargetId) ?? null;
    }, [fixedTarget, selectedTargetId, targets]);

    const effectiveKind: SuggestionKind = fixedTarget ? 'edit' : kind;

    const buildPayload = (): DirectorySuggestionPayload => {
        if (module === 'govtcvs') {
            return {
                role_title_ar: roleTitleAr.trim() || undefined,
                institution_name_ar: institutionNameAr.trim() || undefined,
                decree_ref: decreeRef.trim() || undefined,
            };
        }
        if (module === 'syofficial') {
            return {
                category_id: categoryId || undefined,
                name_en: nameEn.trim() || undefined,
                account_url: accountUrl.trim() || undefined,
            };
        }
        if (module === 'govapps') {
            return {
                official_url: officialUrl.trim() || undefined,
                android_url: androidUrl.trim() || undefined,
                apple_url: appleUrl.trim() || undefined,
            };
        }
        if (module === 'abroad') {
            return {
                country: categoryId || undefined,
                url: abroadUrl.trim() || undefined,
                publisher: abroadPublisher.trim() || undefined,
            };
        }
        if (module === 'sites') {
            return {
                url: siteUrl.trim() || undefined,
                category: categoryId || undefined,
            };
        }
        if (module === 'jobs') {
            return {
                organization: jobOrganization.trim() || undefined,
                url: jobUrl.trim() || undefined,
                place: jobPlace.trim() || undefined,
                deadline: jobDeadline || undefined,
            };
        }
        if (module === 'codex') {
            if (effectiveKind === 'edit') return {};
            return {
                github_url: codexGithubUrl.trim() || undefined,
                homepage_url: codexHomepageUrl.trim() || undefined,
                category: categoryId || undefined,
            };
        }
        if (module === 'martyrs') {
            // A correction is told in the details; only an addition carries facts to publish.
            if (effectiveKind === 'edit') return {};
            return {
                role: martyrRole.trim() || undefined,
                governorate: categoryId || undefined,
                died_on: martyrDiedOn.trim() || undefined,
                bio: martyrBio.trim() || undefined,
            };
        }
        if (module === 'justice') {
            return {
                section: categoryId || undefined,
                role: justiceRole.trim() || undefined,
                verdict_status: justiceVerdictStatus || undefined,
                court: justiceCourt.trim() || undefined,
                verdict_date: justiceVerdictDate || undefined,
            };
        }
        return {
            category_id: categoryId || undefined,
            number: phoneNumber.trim() || undefined,
            is_whatsapp: isWhatsapp,
        };
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const session = sessionRef.current;
        setSaving(true);
        setErrors({});

        const effectiveTargetId =
            effectiveKind === 'edit' ? (fixedTarget?.id ?? (selectedTargetId || null)) : null;

        try {
            const res = await suggestionsApi.submit(module, {
                kind: effectiveKind,
                target_id: effectiveTargetId,
                title: title.trim() || (selectedTarget?.label ?? '').slice(0, 200),
                details,
                source_url: sourceUrl.trim() || null,
                payload: buildPayload(),
            });
            trackEvent('directory_suggestion_submit', { module, kind: effectiveKind });
            notify.success(res.message);
            if (sessionRef.current !== session) return;
            setSubmittedMessage(res.message);
        } catch (err) {
            if (sessionRef.current !== session) return;
            setErrors(apiFieldErrors(err));
            setFailedSubmit((n) => n + 1);
            notify.error(apiErrorMessage(err, 'تعذّر إرسال الاقتراح، يرجى التحقق من الحقول.'));
        } finally {
            if (sessionRef.current === session) {
                setSaving(false);
            }
        }
    };

    const isCodexAdd = module === 'codex' && effectiveKind === 'add';
    // Mirror DirectorySuggestionRules::store(): title is required on `add` and on `edit` when no target is selected.
    const titleRequired = effectiveKind === 'add' || !selectedTarget;
    const titleLabel =
        effectiveKind === 'add'
            ? copy.addTitleLabel
            : titleRequired
              ? copy.editTitleLabel.replace(/\s*\(اختياري\)\s*$/, '')
              : copy.editTitleLabel;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                dir="rtl"
                className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-2xl border-border/80 bg-card p-0 sm:max-w-xl"
                onOpenAutoFocus={() => {
                    openedFromRef.current =
                        returnFocusTo ??
                        (document.activeElement instanceof HTMLElement
                            ? document.activeElement
                            : null);
                }}
                onCloseAutoFocus={(event) => {
                    const target = returnFocusTo ?? openedFromRef.current;
                    if (target && target.isConnected) {
                        event.preventDefault();
                        target.focus({ preventScroll: true });
                    }
                }}
            >
                <DialogHeader className="border-b border-border/60 bg-muted/20 px-6 py-5 pe-12 text-start">
                    <DialogTitle className="font-display text-lg font-bold text-foreground">
                        {fixedTarget
                            ? copy.dialogTitleEdit
                            : effectiveKind === 'edit' && module === 'codex'
                              ? copy.dialogTitleEdit
                              : copy.dialogTitleAdd}
                    </DialogTitle>
                    <DialogDescription className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        {copy.dialogDescription}
                    </DialogDescription>
                </DialogHeader>

                {!user ? (
                    <div className="min-h-0 overflow-y-auto p-6">
                        <SubmissionSignInPrompt
                            message="يتطلب إرسال الإضافات واقتراحات التعديل تسجيل الدخول بحسابك لضمان موثوقية المساهمات ومراجعتها تحريرياً."
                            redirectPath={appendQueryParams(page.url || '/', {
                                suggest: '1',
                                suggest_target: fixedTarget?.id ?? null,
                                suggest_kind: fixedTarget ? null : effectiveKind,
                                suggest_category: categoryId || defaultCategoryId || null,
                            })}
                            onCancel={() => onOpenChange(false)}
                        />
                    </div>
                ) : submittedMessage ? (
                    <div className="min-h-0 overflow-y-auto p-6">
                        <div
                            ref={doneRef}
                            tabIndex={-1}
                            role="status"
                            className="space-y-4 rounded-xl border border-success/30 bg-success/5 p-6 text-center focus:outline-none"
                        >
                            <CheckCircle2
                                className="mx-auto h-10 w-10 text-success"
                                aria-hidden="true"
                            />
                            <div className="space-y-1">
                                <h3 className="text-base font-bold text-foreground">
                                    وصلنا اقتراحك بنجاح
                                </h3>
                                <p className="text-sm text-muted-foreground">{submittedMessage}</p>
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() =>
                                        resetFields(fixedTarget ? 'edit' : defaultKind, fixedTarget?.id ?? '')
                                    }
                                >
                                    إرسال اقتراح آخر
                                </Button>
                                <Button type="button" onClick={() => onOpenChange(false)}>
                                    إغلاق
                                </Button>
                            </div>
                        </div>
                    </div>
                ) : (
                    <form
                        ref={formRef}
                        onSubmit={submit}
                        className="flex min-h-0 flex-1 flex-col"
                        noValidate
                    >
                        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
                        {/* Mode Toggle (hidden when opened for a specific item) */}
                        {fixedTarget ? (
                            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-sm">
                                <div className="min-w-0">
                                    <span className="text-muted-foreground">
                                        {module === 'codex' ? 'المشروع المحدد: ' : 'العنصر المحدد: '}
                                    </span>
                                    <strong className="font-bold text-foreground">
                                        {fixedTarget.label}
                                    </strong>
                                </div>
                                {fixedTarget.subtitle && (() => {
                                    const isLtrSubtitle = /^[A-Za-z0-9+/_.:@?#=&%-]+$/.test(
                                        fixedTarget.subtitle.trim(),
                                    );
                                    return (
                                        <span
                                            dir={isLtrSubtitle ? 'ltr' : 'auto'}
                                            className={cn(
                                                'shrink-0 truncate max-w-[45%] text-xs text-muted-foreground',
                                                isLtrSubtitle && 'font-mono',
                                            )}
                                        >
                                            {fixedTarget.subtitle}
                                        </span>
                                    );
                                })()}
                            </div>
                        ) : (
                            <div
                                role="group"
                                aria-label="نوع الاقتراح"
                                className="grid grid-cols-2 gap-1 rounded-xl border border-border/70 bg-muted/40 p-1"
                            >
                                <button
                                    type="button"
                                    aria-pressed={effectiveKind === 'add'}
                                    onClick={() => {
                                        setKind('add');
                                        setSelectedTargetId('');
                                        setErrors({});
                                    }}
                                    className={cn(
                                        'flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm',
                                        effectiveKind === 'add'
                                            ? 'bg-card text-foreground shadow-sm ring-1 ring-border/60'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    {copy.addTabLabel}
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={effectiveKind === 'edit'}
                                    onClick={() => {
                                        setKind('edit');
                                        setErrors({});
                                    }}
                                    className={cn(
                                        'flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm',
                                        effectiveKind === 'edit'
                                            ? 'bg-card text-foreground shadow-sm ring-1 ring-border/60'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    <PencilLine className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    {copy.editTabLabel}
                                </button>
                            </div>
                        )}

                        {/* Searchable Target Picker when editing from index */}
                        {effectiveKind === 'edit' && !fixedTarget && targets.length > 0 && (
                            <div className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3">
                                <Label htmlFor="suggestion-target-search">
                                    {copy.targetPickerLabel}
                                </Label>
                                {selectedTarget ? (
                                    <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/25 bg-background px-3 py-2 text-sm">
                                        <div className="min-w-0">
                                            <p className="truncate font-semibold text-foreground">
                                                {selectedTarget.label}
                                            </p>
                                            {selectedTarget.subtitle && (
                                                <p className="truncate text-xs text-muted-foreground">
                                                    {selectedTarget.subtitle}
                                                </p>
                                            )}
                                        </div>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="h-8 w-8 shrink-0"
                                            aria-label="تغيير العنصر المحدد"
                                            ref={changeTargetRef}
                                            onClick={() => {
                                                pickerFocusRef.current = 'search';
                                                setSelectedTargetId('');
                                            }}
                                        >
                                            <X className="h-4 w-4" aria-hidden="true" />
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="space-y-1.5">
                                        <div className="relative">
                                            <Search
                                                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                                                aria-hidden="true"
                                            />
                                            <Input
                                                id="suggestion-target-search"
                                                ref={targetSearchRef}
                                                value={targetQuery}
                                                onChange={(e) => setTargetQuery(e.target.value)}
                                                placeholder={copy.targetSearchPlaceholder}
                                                className="bg-background ps-9"
                                                {...fieldA11y('suggestion-target-error', errors.target_id)}
                                            />
                                        </div>
                                        <div className="max-h-36 overflow-y-auto rounded-lg border border-border/70 bg-background">
                                            {filteredTargets.length === 0 ? (
                                                <p className="p-3 text-center text-xs text-muted-foreground">
                                                    لا توجد نتائج مطابقة
                                                </p>
                                            ) : (
                                                filteredTargets.map((item) => (
                                                    <button
                                                        key={item.id}
                                                        type="button"
                                                        onClick={() => {
                                                            pickerFocusRef.current = 'change';
                                                            setSelectedTargetId(item.id);
                                                            setTargetQuery('');
                                                        }}
                                                        className="flex w-full items-center justify-between gap-2 border-b border-border/40 px-3 py-2 text-start text-sm transition-colors last:border-b-0 hover:bg-muted/60"
                                                    >
                                                        <span className="truncate font-medium text-foreground">
                                                            {item.label}
                                                        </span>
                                                        {item.subtitle && (
                                                            <span className="shrink-0 truncate text-xs text-muted-foreground max-w-[45%]">
                                                                {item.subtitle}
                                                            </span>
                                                        )}
                                                    </button>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                )}
                                <FieldError id="suggestion-target-error" message={errors.target_id} />
                            </div>
                        )}

                        {/* Title / Name (codex add mode pairs this beside category below) */}
                        {!isCodexAdd && (
                            <div className="space-y-1.5">
                                <Label htmlFor="suggestion-title">{titleLabel}</Label>
                                <Input
                                    id="suggestion-title"
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder={
                                        effectiveKind === 'add'
                                            ? copy.addTitlePlaceholder
                                            : copy.editTitlePlaceholder
                                    }
                                    required={titleRequired}
                                    aria-required={titleRequired || undefined}
                                    maxLength={200}
                                    {...fieldA11y('suggestion-title-error', errors.title)}
                                />
                                <FieldError id="suggestion-title-error" message={errors.title} />
                            </div>
                        )}

                        {/* Module-specific structured fields */}
                        {module === 'govtcvs' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-role">المنصب (اختياري)</Label>
                                    <Input
                                        id="sg-role"
                                        value={roleTitleAr}
                                        onChange={(e) => setRoleTitleAr(e.target.value)}
                                        placeholder="مثال: وزير الاقتصاد والتجارة الخارجية"
                                        maxLength={200}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-inst">الجهة أو الوزارة (اختياري)</Label>
                                    <Input
                                        id="sg-inst"
                                        value={institutionNameAr}
                                        onChange={(e) => setInstitutionNameAr(e.target.value)}
                                        placeholder="مثال: وزارة الاقتصاد"
                                        maxLength={200}
                                    />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="sg-decree">رقم المرسوم أو القرار (اختياري)</Label>
                                    <Input
                                        id="sg-decree"
                                        value={decreeRef}
                                        onChange={(e) => setDecreeRef(e.target.value)}
                                        placeholder="مثال: المرسوم الرئاسي رقم 203 لعام 2026"
                                        maxLength={200}
                                    />
                                </div>
                            </div>
                        )}

                        {module === 'syofficial' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                {categories.length > 0 && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="sg-syofficial-cat">التصنيف (اختياري)</Label>
                                        <Select value={categoryId} onValueChange={setCategoryId}>
                                            <SelectTrigger id="sg-syofficial-cat">
                                                <SelectValue placeholder="اختر التصنيف" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {categories.map((cat) => (
                                                    <SelectItem key={cat.id} value={cat.id}>
                                                        {cat.label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-name-en">الاسم بالإنكليزية (اختياري)</Label>
                                    <Input
                                        id="sg-name-en"
                                        dir="ltr"
                                        value={nameEn}
                                        onChange={(e) => setNameEn(e.target.value)}
                                        placeholder="Ministry of ..."
                                        maxLength={200}
                                    />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="sg-account-url">
                                        رابط الحساب الرسمي المقترح (اختياري)
                                    </Label>
                                    <Input
                                        id="sg-account-url"
                                        type="url"
                                        dir="ltr"
                                        inputMode="url"
                                        placeholder="https://"
                                        value={accountUrl}
                                        onChange={(e) => setAccountUrl(e.target.value)}
                                        {...fieldA11y(
                                            'sg-account-url-error',
                                            errors['payload.account_url'],
                                        )}
                                    />
                                    <FieldError
                                        id="sg-account-url-error"
                                        message={errors['payload.account_url']}
                                    />
                                </div>
                            </div>
                        )}

                        {module === 'govapps' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-android">رابط Google Play (اختياري)</Label>
                                    <Input
                                        id="sg-android"
                                        type="url"
                                        dir="ltr"
                                        inputMode="url"
                                        placeholder="https://play.google.com/..."
                                        value={androidUrl}
                                        onChange={(e) => setAndroidUrl(e.target.value)}
                                        {...fieldA11y(
                                            'sg-android-error',
                                            errors['payload.android_url'],
                                        )}
                                    />
                                    <FieldError
                                        id="sg-android-error"
                                        message={errors['payload.android_url']}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-apple">رابط App Store (اختياري)</Label>
                                    <Input
                                        id="sg-apple"
                                        type="url"
                                        dir="ltr"
                                        inputMode="url"
                                        placeholder="https://apps.apple.com/..."
                                        value={appleUrl}
                                        onChange={(e) => setAppleUrl(e.target.value)}
                                        {...fieldA11y(
                                            'sg-apple-error',
                                            errors['payload.apple_url'],
                                        )}
                                    />
                                    <FieldError
                                        id="sg-apple-error"
                                        message={errors['payload.apple_url']}
                                    />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="sg-official-url">
                                        الموقع الرسمي للتطبيق (اختياري)
                                    </Label>
                                    <Input
                                        id="sg-official-url"
                                        type="url"
                                        dir="ltr"
                                        inputMode="url"
                                        placeholder="https://"
                                        value={officialUrl}
                                        onChange={(e) => setOfficialUrl(e.target.value)}
                                        {...fieldA11y(
                                            'sg-official-url-error',
                                            errors['payload.official_url'],
                                        )}
                                    />
                                    <FieldError
                                        id="sg-official-url-error"
                                        message={errors['payload.official_url']}
                                    />
                                </div>
                            </div>
                        )}

                        {module === 'phonebook' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-phone-number">
                                        {effectiveKind === 'add'
                                            ? 'رقم الهاتف أو الواتساب'
                                            : 'الرقم الجديد (اختياري)'}
                                    </Label>
                                    <Input
                                        id="sg-phone-number"
                                        dir="ltr"
                                        inputMode="tel"
                                        placeholder="+963 ... أو 112"
                                        value={phoneNumber}
                                        onChange={(e) => setPhoneNumber(e.target.value)}
                                        maxLength={64}
                                        {...fieldA11y(
                                            'sg-phone-number-error',
                                            errors['payload.number'],
                                        )}
                                    />
                                    <FieldError
                                        id="sg-phone-number-error"
                                        message={errors['payload.number']}
                                    />
                                </div>
                                {categories.length > 0 && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="sg-phone-cat">التصنيف (اختياري)</Label>
                                        <Select value={categoryId} onValueChange={setCategoryId}>
                                            <SelectTrigger id="sg-phone-cat">
                                                <SelectValue placeholder="اختر التصنيف" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {categories.map((cat) => (
                                                    <SelectItem key={cat.id} value={cat.id}>
                                                        {cat.label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}
                                <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2 sm:col-span-2">
                                    <Label htmlFor="sg-whatsapp" className="cursor-pointer text-sm">
                                        الرقم متاح عبر واتساب
                                    </Label>
                                    <Switch
                                        id="sg-whatsapp"
                                        checked={isWhatsapp}
                                        onCheckedChange={setIsWhatsapp}
                                    />
                                </div>
                            </div>
                        )}

                        {module === 'abroad' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                {categories.length > 0 && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="sg-abroad-country">البلد (اختياري)</Label>
                                        <Select value={categoryId} onValueChange={setCategoryId}>
                                            <SelectTrigger id="sg-abroad-country">
                                                <SelectValue placeholder="اختر البلد" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {categories.map((cat) => (
                                                    <SelectItem key={cat.id} value={cat.id}>
                                                        {cat.label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-abroad-publisher">الجهة الناشرة (اختياري)</Label>
                                    <Input
                                        id="sg-abroad-publisher"
                                        placeholder="مثال: وزارة الداخلية أو UNHCR"
                                        value={abroadPublisher}
                                        onChange={(e) => setAbroadPublisher(e.target.value)}
                                        maxLength={200}
                                    />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="sg-abroad-url">رابط الموقع الرسمي (اختياري)</Label>
                                    <Input
                                        id="sg-abroad-url"
                                        type="url"
                                        dir="ltr"
                                        inputMode="url"
                                        placeholder="https://"
                                        value={abroadUrl}
                                        onChange={(e) => setAbroadUrl(e.target.value)}
                                        {...fieldA11y('sg-abroad-url-error', errors['payload.url'])}
                                    />
                                    <FieldError
                                        id="sg-abroad-url-error"
                                        message={errors['payload.url']}
                                    />
                                </div>
                            </div>
                        )}

                        {module === 'sites' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="sg-site-url">
                                        {effectiveKind === 'add' ? 'رابط الموقع' : 'رابط الموقع (اختياري)'}
                                    </Label>
                                    <Input
                                        id="sg-site-url"
                                        type="url"
                                        dir="ltr"
                                        inputMode="url"
                                        placeholder="https://"
                                        required={effectiveKind === 'add'}
                                        value={siteUrl}
                                        onChange={(e) => setSiteUrl(e.target.value)}
                                        {...fieldA11y('sg-site-url-error', errors['payload.url'])}
                                    />
                                    <FieldError
                                        id="sg-site-url-error"
                                        message={errors['payload.url']}
                                    />
                                </div>
                                {categories.length > 0 && (
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="sg-site-category">التصنيف (اختياري)</Label>
                                        <Select value={categoryId} onValueChange={setCategoryId}>
                                            <SelectTrigger id="sg-site-category">
                                                <SelectValue placeholder="اختر التصنيف" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {categories.map((cat) => (
                                                    <SelectItem key={cat.id} value={cat.id}>
                                                        {cat.label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}
                            </div>
                        )}

                        {module === 'jobs' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="sg-job-organization">
                                        {effectiveKind === 'add'
                                            ? 'الجهة صاحبة الوظيفة'
                                            : 'الجهة صاحبة الوظيفة (اختياري)'}
                                    </Label>
                                    <Input
                                        id="sg-job-organization"
                                        placeholder="مثال: وزارة الطاقة أو اسم الشركة"
                                        required={effectiveKind === 'add'}
                                        value={jobOrganization}
                                        onChange={(e) => setJobOrganization(e.target.value)}
                                        maxLength={200}
                                        {...fieldA11y('sg-job-organization-error', errors['payload.organization'])}
                                    />
                                    <FieldError
                                        id="sg-job-organization-error"
                                        message={errors['payload.organization']}
                                    />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="sg-job-url">
                                        {effectiveKind === 'add'
                                            ? 'رابط إعلان الوظيفة على موقع الجهة'
                                            : 'رابط إعلان الوظيفة (اختياري)'}
                                    </Label>
                                    <Input
                                        id="sg-job-url"
                                        type="url"
                                        dir="ltr"
                                        inputMode="url"
                                        placeholder="https://"
                                        required={effectiveKind === 'add'}
                                        value={jobUrl}
                                        onChange={(e) => setJobUrl(e.target.value)}
                                        {...fieldA11y('sg-job-url-error', errors['payload.url'])}
                                    />
                                    <FieldError id="sg-job-url-error" message={errors['payload.url']} />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-job-place">مكان العمل (اختياري)</Label>
                                    <Input
                                        id="sg-job-place"
                                        placeholder="مثال: حلب أو عن بُعد"
                                        value={jobPlace}
                                        onChange={(e) => setJobPlace(e.target.value)}
                                        maxLength={200}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-job-deadline">آخر موعد للتقديم (اختياري)</Label>
                                    <Input
                                        id="sg-job-deadline"
                                        type="date"
                                        dir="ltr"
                                        value={jobDeadline}
                                        onChange={(e) => setJobDeadline(e.target.value)}
                                        {...fieldA11y('sg-job-deadline-error', errors['payload.deadline'])}
                                    />
                                    <FieldError
                                        id="sg-job-deadline-error"
                                        message={errors['payload.deadline']}
                                    />
                                </div>
                            </div>
                        )}

                        {module === 'codex' && effectiveKind === 'add' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="suggestion-title">{copy.addTitleLabel}</Label>
                                    <Input
                                        id="suggestion-title"
                                        value={title}
                                        onChange={(e) => setTitle(e.target.value)}
                                        placeholder={copy.addTitlePlaceholder}
                                        maxLength={200}
                                        {...fieldA11y('suggestion-title-error', errors.title)}
                                    />
                                    <FieldError id="suggestion-title-error" message={errors.title} />
                                </div>
                                {categories.length > 0 && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="sg-codex-category">التصنيف (اختياري)</Label>
                                        <Select value={categoryId} onValueChange={setCategoryId}>
                                            <SelectTrigger id="sg-codex-category" aria-label="تصنيف المشروع (اختياري)">
                                                <SelectValue placeholder="اختر تصنيف المشروع" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {categories.map((cat) => (
                                                    <SelectItem key={cat.id} value={cat.id}>
                                                        {cat.label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="sg-codex-github-url">
                                        رابط المستودع (GitHub أو GitLab)
                                    </Label>
                                    <Input
                                        id="sg-codex-github-url"
                                        type="url"
                                        dir="ltr"
                                        inputMode="url"
                                        placeholder="https://github.com/owner/repo"
                                        required
                                        value={codexGithubUrl}
                                        onChange={(e) => setCodexGithubUrl(e.target.value)}
                                        {...fieldA11y('sg-codex-github-url-error', errors['payload.github_url'])}
                                    />
                                    <p className="text-[11px] text-muted-foreground">
                                        تُجلب اللغة والترخيص والإحصائيات تلقائياً من المستودع.
                                    </p>
                                    <FieldError
                                        id="sg-codex-github-url-error"
                                        message={errors['payload.github_url']}
                                    />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="sg-codex-homepage-url">
                                        رابط الموقع أو المعاينة (اختياري)
                                    </Label>
                                    <Input
                                        id="sg-codex-homepage-url"
                                        type="url"
                                        dir="ltr"
                                        inputMode="url"
                                        placeholder="https://"
                                        value={codexHomepageUrl}
                                        onChange={(e) => setCodexHomepageUrl(e.target.value)}
                                        {...fieldA11y('sg-codex-homepage-url-error', errors['payload.homepage_url'])}
                                    />
                                    <FieldError
                                        id="sg-codex-homepage-url-error"
                                        message={errors['payload.homepage_url']}
                                    />
                                </div>
                            </div>
                        )}

                        {module === 'martyrs' && effectiveKind === 'add' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="sg-martyr-role">صفته أو عمله (اختياري)</Label>
                                    <Input
                                        id="sg-martyr-role"
                                        placeholder="مثال: طالبة جامعية أو مسعف متطوع"
                                        value={martyrRole}
                                        onChange={(e) => setMartyrRole(e.target.value)}
                                        maxLength={200}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-martyr-governorate">المحافظة (اختياري)</Label>
                                    <Select value={categoryId} onValueChange={setCategoryId}>
                                        <SelectTrigger id="sg-martyr-governorate">
                                            <SelectValue placeholder="اختر المحافظة" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {categories.map((cat) => (
                                                <SelectItem key={cat.id} value={cat.id}>
                                                    {cat.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-martyr-died-on">تاريخ الاستشهاد (اختياري)</Label>
                                    <Input
                                        id="sg-martyr-died-on"
                                        placeholder="مثال: 15 آذار 2012 أو 2012"
                                        value={martyrDiedOn}
                                        onChange={(e) => setMartyrDiedOn(e.target.value)}
                                        maxLength={60}
                                    />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="sg-martyr-bio">نبذة تُنشر مع الاسم (اختياري)</Label>
                                    <Textarea
                                        id="sg-martyr-bio"
                                        rows={3}
                                        maxLength={600}
                                        value={martyrBio}
                                        onChange={(e) => setMartyrBio(e.target.value)}
                                        {...fieldA11y('sg-martyr-bio-error', errors['payload.bio'])}
                                    />
                                    <FieldError id="sg-martyr-bio-error" message={errors['payload.bio']} />
                                </div>
                            </div>
                        )}

                        {module === 'justice' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-justice-section">
                                        القسم المتعلق بالملاحظة (اختياري)
                                    </Label>
                                    <Select value={categoryId} onValueChange={setCategoryId}>
                                        <SelectTrigger
                                            id="sg-justice-section"
                                            {...fieldA11y(
                                                'sg-justice-section-error',
                                                errors['payload.section'],
                                            )}
                                        >
                                            <SelectValue placeholder="اختر القسم" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {(categories.length > 0
                                                ? categories
                                                : JUSTICE_SECTION_OPTIONS
                                            ).map((opt) => (
                                                <SelectItem key={opt.id} value={opt.id}>
                                                    {opt.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <FieldError
                                        id="sg-justice-section-error"
                                        message={errors['payload.section']}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-justice-status">
                                        الوضع القانوني أو نوع الحكم (اختياري)
                                    </Label>
                                    <Select
                                        value={justiceVerdictStatus}
                                        onValueChange={setJusticeVerdictStatus}
                                    >
                                        <SelectTrigger
                                            id="sg-justice-status"
                                            {...fieldA11y(
                                                'sg-justice-status-error',
                                                errors['payload.verdict_status'],
                                            )}
                                        >
                                            <SelectValue placeholder="اختر الوضع القانوني" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {JUSTICE_VERDICT_STATUS_OPTIONS.map((opt) => (
                                                <SelectItem key={opt.id} value={opt.id}>
                                                    {opt.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <FieldError
                                        id="sg-justice-status-error"
                                        message={errors['payload.verdict_status']}
                                    />
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="sg-justice-role">
                                        المنصب أو الصفة السابقة (اختياري)
                                    </Label>
                                    <Input
                                        id="sg-justice-role"
                                        value={justiceRole}
                                        onChange={(e) => setJusticeRole(e.target.value)}
                                        placeholder="مثال: رئيس فرع أمني سابق أو ضابط في الفرقة الرابعة"
                                        maxLength={200}
                                        {...fieldA11y(
                                            'sg-justice-role-error',
                                            errors['payload.role'],
                                        )}
                                    />
                                    <FieldError
                                        id="sg-justice-role-error"
                                        message={errors['payload.role']}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-justice-court">
                                        المحكمة أو الجهة المعلِنة (اختياري)
                                    </Label>
                                    <Input
                                        id="sg-justice-court"
                                        value={justiceCourt}
                                        onChange={(e) => setJusticeCourt(e.target.value)}
                                        placeholder="مثال: محكمة الجنايات الرابعة بدمشق أو وزارة الداخلية"
                                        maxLength={200}
                                        {...fieldA11y(
                                            'sg-justice-court-error',
                                            errors['payload.court'],
                                        )}
                                    />
                                    <FieldError
                                        id="sg-justice-court-error"
                                        message={errors['payload.court']}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="sg-justice-date">
                                        تاريخ الحكم أو الإعلان (اختياري)
                                    </Label>
                                    <Input
                                        id="sg-justice-date"
                                        type="date"
                                        dir="ltr"
                                        value={justiceVerdictDate}
                                        onChange={(e) => setJusticeVerdictDate(e.target.value)}
                                        {...fieldA11y(
                                            'sg-justice-date-error',
                                            errors['payload.verdict_date'],
                                        )}
                                    />
                                    <FieldError
                                        id="sg-justice-date-error"
                                        message={errors['payload.verdict_date']}
                                    />
                                </div>
                            </div>
                        )}

                        {/* Details */}
                        <div className="space-y-1.5">
                            <Label htmlFor="suggestion-details">
                                {isCodexAdd
                                    ? 'وصف مختصر للمشروع'
                                    : module === 'martyrs'
                                      ? 'ملاحظات للمحررين'
                                      : 'التفاصيل'}
                            </Label>
                            <Textarea
                                id="suggestion-details"
                                value={details}
                                onChange={(e) => setDetails(e.target.value)}
                                placeholder={
                                    effectiveKind === 'add'
                                        ? copy.detailsPlaceholderAdd
                                        : copy.detailsPlaceholderEdit
                                }
                                rows={module === 'codex' ? 3 : 4}
                                maxLength={2000}
                                {...fieldA11y('suggestion-details-error', errors.details)}
                            />
                            <FieldError id="suggestion-details-error" message={errors.details} />
                        </div>

                        {/* Official Source URL (not needed on codex add since repo & homepage URLs are already captured) */}
                        {!isCodexAdd && (
                            <div className="space-y-1.5">
                                <Label htmlFor="suggestion-source">{copy.sourceLabel}</Label>
                                <Input
                                    id="suggestion-source"
                                    type="url"
                                    dir="ltr"
                                    inputMode="url"
                                    placeholder="https://"
                                    value={sourceUrl}
                                    onChange={(e) => setSourceUrl(e.target.value)}
                                    {...fieldA11y('suggestion-source-error', errors.source_url)}
                                />
                                <FieldError id="suggestion-source-error" message={errors.source_url} />
                            </div>
                        )}
                        </div>

                        <DialogFooter className="gap-2 border-t border-border/60 bg-muted/15 px-6 py-4 sm:justify-start">
                            <Button type="submit" disabled={saving} className="gap-2">
                                {saving && (
                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                )}
                                إرسال للمراجعة
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => onOpenChange(false)}
                            >
                                إلغاء
                            </Button>
                        </DialogFooter>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    );
}
