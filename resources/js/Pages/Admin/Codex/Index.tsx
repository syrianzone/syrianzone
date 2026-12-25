import { useEffect, useMemo, useState } from 'react';
import {
    ExternalLink,
    Eye,
    EyeOff,
    FolderGit2,
    Inbox,
    Loader2,
    PencilLine,
    Plus,
    Search,
    Star,
    Trash2,
} from 'lucide-react';
import { AdminLayout } from '@/Components/admin/AdminLayout';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/Components/ui/select';
import { Switch } from '@/Components/ui/switch';
import { Textarea } from '@/Components/ui/textarea';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { normalizeArabic } from '@/Lib/arabic';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { useCan } from '@/Lib/useCan';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';
import SuggestionsReviewPanel from '@/Domain/suggestions/SuggestionsReviewPanel';
import { codexAdminApi } from '@/Domain/codex/api';
import {
    CODEX_CATEGORIES,
    CODEX_CATEGORY_LABELS,
    CODEX_STATUSES,
    CODEX_STATUS_LABELS,
    formatCodexNumber,
} from '@/Domain/codex/data';
import type {
    CodexAdminPageProps,
    CodexCategory,
    CodexProject,
    CodexProjectInput,
    CodexStatus,
} from '@/Domain/codex/types';

type AdminTab = 'projects' | 'suggestions';
type ProjectForm = Omit<CodexProjectInput,
    'docs_url' | 'maintainers' | 'stars_count' | 'forks_count' | 'open_issues_count'
    | 'is_own_repo' | 'is_hidden' | 'sort_order'
>;

const EMPTY_FORM: ProjectForm = {
    slug: '',
    name: '',
    name_ar: '',
    tagline_ar: '',
    description_ar: '',
    category: 'civic',
    status: 'active',
    github_repo: '',
    github_url: '',
    homepage_url: '',
    license: 'MIT',
    primary_language: '',
    languages: [],
    topics: [],
    looking_for_contributors: true,
    contribution_guide_ar: '',
    is_featured: false,
};

function toFormState(project: CodexProject): ProjectForm {
    return {
        slug: project.slug,
        name: project.name,
        name_ar: project.name_ar,
        tagline_ar: project.tagline_ar,
        description_ar: project.description_ar,
        category: project.category,
        status: project.status,
        github_repo: project.github_repo ?? '',
        github_url: project.github_url ?? '',
        homepage_url: project.homepage_url ?? '',
        license: project.license ?? '',
        primary_language: project.primary_language ?? '',
        languages: project.languages,
        topics: project.topics,
        looking_for_contributors: project.looking_for_contributors,
        contribution_guide_ar: project.contribution_guide_ar ?? '',
        is_featured: project.is_featured,
    };
}

function normalizeForm(form: ProjectForm): ProjectForm {
    return {
        ...form,
        github_repo: form.github_repo?.trim() || null,
        github_url: form.github_url?.trim() || null,
        homepage_url: form.homepage_url?.trim() || null,
        license: form.license?.trim() || null,
        primary_language: form.primary_language?.trim() || null,
        contribution_guide_ar: form.contribution_guide_ar?.trim() || null,
    };
}

function readListField(text: string, original: string[]): string[] {
    return text === original.join(', ')
        ? original
        : text.split(',').map((entry) => entry.trim()).filter(Boolean);
}

export default function AdminCodexIndex({
    projects: initialProjects,
    pendingSuggestionsCount: initialPendingCount,
}: CodexAdminPageProps) {
    const can = useCan();
    const canCreate = can('codex.create');
    const canEdit = can('codex.edit');
    const canToggle = can('codex.toggle');
    const canDelete = can('codex.delete');

    const [activeTab, setActiveTab] = useState<AdminTab>('projects');
    const [projects, setProjects] = useState<CodexProject[]>(initialProjects);
    const [pendingCount, setPendingCount] = useState(initialPendingCount);
    const [search, setSearch] = useState('');
    const [categoryFilter, setCategoryFilter] = useState<string>('all');

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editing, setEditing] = useState<CodexProject | null>(null);
    const [form, setForm] = useState<ProjectForm>(EMPTY_FORM);
    const [languagesText, setLanguagesText] = useState('');
    const [topicsText, setTopicsText] = useState('');
    const [saving, setSaving] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});

    const { tabListProps, tabProps, panelProps } = useTabList<AdminTab>({
        ids: ['projects', 'suggestions'],
        active: activeTab,
        onChange: setActiveTab,
    });

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams(window.location.search);
        const editId = params.get('edit_id');
        const editSlug = params.get('edit');
        if (!editId && !editSlug) return;
        const found = editId
            ? initialProjects.find((p) => String(p.id) === editId)
            : initialProjects.find((p) => p.slug === editSlug) ?? initialProjects.find((p) => String(p.id) === editSlug);
        if (found && canEdit) {
            openEditDialog(found);
        }
    }, [initialProjects, canEdit]);

    const filteredProjects = useMemo(() => {
        const q = normalizeArabic(search);
        return projects.filter((p) => {
            if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
            if (!q) return true;
            return normalizeArabic(
                [p.name, p.name_ar, p.slug, p.github_repo ?? '', p.primary_language ?? ''].join(' '),
            ).includes(q);
        });
    }, [projects, search, categoryFilter]);

    const openCreateDialog = () => {
        setEditing(null);
        setForm(EMPTY_FORM);
        setLanguagesText('');
        setTopicsText('');
        setErrors({});
        setDialogOpen(true);
    };

    const openEditDialog = (project: CodexProject) => {
        setEditing(project);
        setForm(toFormState(project));
        setLanguagesText(project.languages.join(', '));
        setTopicsText(project.topics.join(', '));
        setErrors({});
        setDialogOpen(true);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setErrors({});

        const payload = normalizeForm({
            ...form,
            languages: readListField(languagesText, form.languages),
            topics: readListField(topicsText, form.topics),
        });

        try {
            if (editing) {
                const original = normalizeForm(toFormState(editing));
                const changes = Object.fromEntries(
                    (Object.keys(payload) as (keyof ProjectForm)[])
                        .filter((key) => JSON.stringify(payload[key]) !== JSON.stringify(original[key]))
                        .map((key) => [key, payload[key]]),
                );
                if (Object.keys(changes).length > 0) {
                    const { project, message } = await codexAdminApi.updateProject(editing.id, changes);
                    setProjects((prev) => prev.map((p) => (p.id === project.id ? project : p)));
                    notify.success(message ?? 'تم تحديث المشروع.');
                }
            } else {
                const { project, message } = await codexAdminApi.createProject({
                    ...payload,
                    docs_url: null,
                    maintainers: [],
                    stars_count: 0,
                    forks_count: 0,
                    open_issues_count: 0,
                    is_own_repo: true,
                    is_hidden: false,
                    sort_order: projects.length + 1,
                });
                setProjects((prev) => [project, ...prev]);
                notify.success(message ?? 'تمت إضافة المشروع.');
            }
            setDialogOpen(false);
        } catch (err) {
            setErrors(apiFieldErrors(err));
            notify.error(apiErrorMessage(err, 'تعذّر حفظ بيانات المشروع.'));
        } finally {
            setSaving(false);
        }
    };

    const handleToggle = async (project: CodexProject) => {
        try {
            const { project: updated, message } = await codexAdminApi.toggleProject(project.id);
            setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
            notify.success(message ?? 'تم تحديث حالة الظهور.');
        } catch (err) {
            notify.error(apiErrorMessage(err, 'تعذّر تغيير حالة الظهور.'));
        }
    };

    const handleDelete = async (project: CodexProject) => {
        const confirmed = await confirmDialog({
            title: 'حذف المشروع من دليل كوديكس',
            description: `هل أنت متأكد من حذف «${project.name_ar}» نهائياً؟ لا يمكن التراجع عن هذه العملية.`,
            confirmText: 'حذف نهائي',
            destructive: true,
        });
        if (!confirmed) return;

        try {
            const { message } = await codexAdminApi.deleteProject(project.id);
            setProjects((prev) => prev.filter((p) => p.id !== project.id));
            notify.success(message ?? 'تم حذف المشروع.');
        } catch (err) {
            notify.error(apiErrorMessage(err, 'تعذّر حذف المشروع.'));
        }
    };

    return (
        <AdminLayout
            activeSection="codex"
            title="إدارة مجتمع كوديكس"
            subtitle="إدارة دليل المشاريع السورية مفتوحة المصدر ومراجعة اقتراحات المجتمع."
            publicHref="/codex"
            publicLabel="عرض صفحة كوديكس"
            actions={
                canCreate ? (
                    <Button type="button" size="sm" onClick={openCreateDialog}>
                        <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                        إضافة مشروع
                    </Button>
                ) : undefined
            }
        >
            <div className="space-y-6">
                <div
                    {...tabListProps}
                    aria-label="أقسام إدارة كوديكس"
                    className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-muted/40 p-1"
                >
                    <button
                        type="button"
                        {...tabProps('projects')}
                        className={cn(
                            'inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            activeTab === 'projects'
                                ? 'bg-background text-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <FolderGit2 className="h-4 w-4" aria-hidden="true" />
                        المشاريع ({formatCodexNumber(projects.length)})
                    </button>
                    <button
                        type="button"
                        {...tabProps('suggestions')}
                        className={cn(
                            'inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            activeTab === 'suggestions'
                                ? 'bg-background text-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        <Inbox className="h-4 w-4" aria-hidden="true" />
                        اقتراحات المجتمع
                        {pendingCount > 0 && (
                            <Badge variant="destructive" className="text-xs tabular-nums">
                                {formatCodexNumber(pendingCount)}
                            </Badge>
                        )}
                    </button>
                </div>

                {activeTab === 'projects' && (
                    <div {...panelProps('projects')} className="space-y-4">
                        <div className="flex flex-wrap items-center gap-3">
                            <div className="relative min-w-[220px] flex-1">
                                <Search
                                    className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                                    aria-hidden="true"
                                />
                                <Input
                                    type="search"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="ابحث بالاسم أو الـ slug أو المستودع..."
                                    aria-label="البحث في مشاريع كوديكس"
                                    className="ps-9"
                                />
                            </div>
                            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                                <SelectTrigger className="w-[200px]" aria-label="تصفية حسب التصنيف">
                                    <SelectValue placeholder="كل التصنيفات" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">كل التصنيفات</SelectItem>
                                    {CODEX_CATEGORIES.map((c) => (
                                        <SelectItem key={c} value={c}>
                                            {CODEX_CATEGORY_LABELS[c]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-2.5">
                            {filteredProjects.map((project) => (
                                <Card
                                    key={project.id}
                                    className={cn(
                                        'border-border/70',
                                        project.is_hidden ? 'bg-muted/35' : 'bg-card',
                                    )}
                                >
                                    <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                                        <div className="min-w-0 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h2 className="truncate text-sm font-bold text-foreground">
                                                    {project.name_ar}
                                                </h2>
                                                <Badge variant="secondary" className="text-xs">
                                                    {CODEX_CATEGORY_LABELS[project.category]}
                                                </Badge>
                                                {project.is_featured && (
                                                    <Badge variant="outline" className="text-xs">
                                                        مميز
                                                    </Badge>
                                                )}
                                                {project.is_hidden && (
                                                    <Badge variant="outline" className="text-xs">
                                                        مخفي
                                                    </Badge>
                                                )}
                                            </div>
                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                                <span dir="ltr" className="font-mono">
                                                    {project.github_repo ?? project.slug}
                                                </span>
                                                <span className="inline-flex items-center gap-1 tabular-nums">
                                                    <Star className="h-3 w-3 text-warning" aria-hidden="true" />
                                                    {formatCodexNumber(project.stars_count)}
                                                </span>
                                                <span>{CODEX_STATUS_LABELS[project.status]}</span>
                                            </div>
                                        </div>

                                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                            {project.github_url && (
                                                <Button asChild size="sm" variant="ghost">
                                                    <a
                                                        href={project.github_url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        aria-label={`فتح مستودع ${project.name_ar}`}
                                                    >
                                                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                                                    </a>
                                                </Button>
                                            )}
                                            {canEdit && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => openEditDialog(project)}
                                                >
                                                    <PencilLine className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                                                    تعديل
                                                </Button>
                                            )}
                                            {canToggle && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => handleToggle(project)}
                                                    aria-label={
                                                        project.is_hidden
                                                            ? `إظهار ${project.name_ar}`
                                                            : `إخفاء ${project.name_ar}`
                                                    }
                                                >
                                                    {project.is_hidden ? (
                                                        <Eye className="h-4 w-4" aria-hidden="true" />
                                                    ) : (
                                                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                                                    )}
                                                </Button>
                                            )}
                                            {canDelete && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="destructive"
                                                    onClick={() => handleDelete(project)}
                                                    aria-label={`حذف ${project.name_ar}`}
                                                >
                                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                </Button>
                                            )}
                                        </div>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    </div>
                )}

                {activeTab === 'suggestions' && (
                    <div {...panelProps('suggestions')}>
                        <SuggestionsReviewPanel
                            module="codex"
                            canReview={canEdit}
                            onPendingCountChange={setPendingCount}
                        />
                    </div>
                )}
            </div>

            <Dialog
                open={dialogOpen}
                onOpenChange={(open) => {
                    if (!saving) setDialogOpen(open);
                }}
            >
                <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>
                            {editing ? `تعديل مشروع: ${editing.name_ar}` : 'إضافة مشروع مفتوح المصدر'}
                        </DialogTitle>
                        <DialogDescription>
                            أدخل البيانات الأساسية للمشروع ورابط المستودع الرسمي على GitHub.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="codex-name-ar">الاسم بالعربية</Label>
                                <Input
                                    id="codex-name-ar"
                                    required
                                    value={form.name_ar}
                                    onChange={(e) => setForm({ ...form, name_ar: e.target.value })}
                                    {...fieldA11y('codex-name-ar-err', errors.name_ar)}
                                />
                                <FieldError id="codex-name-ar-err" message={errors.name_ar} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="codex-name">الاسم اللاتيني / الرسمي</Label>
                                <Input
                                    id="codex-name"
                                    dir="ltr"
                                    required
                                    value={form.name}
                                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                                    {...fieldA11y('codex-name-err', errors.name)}
                                />
                                <FieldError id="codex-name-err" message={errors.name} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="codex-slug">المعرّف (slug)</Label>
                                <Input
                                    id="codex-slug"
                                    dir="ltr"
                                    required
                                    placeholder="syrian-zone"
                                    value={form.slug}
                                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                                    {...fieldA11y('codex-slug-err', errors.slug)}
                                />
                                <FieldError id="codex-slug-err" message={errors.slug} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="codex-github-repo">المستودع (owner/repo)</Label>
                                <Input
                                    id="codex-github-repo"
                                    dir="ltr"
                                    placeholder="syrianzone/syrianzone"
                                    value={form.github_repo ?? ''}
                                    onChange={(e) => setForm({ ...form, github_repo: e.target.value })}
                                    {...fieldA11y('codex-github-repo-err', errors.github_repo)}
                                />
                                <FieldError id="codex-github-repo-err" message={errors.github_repo} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="codex-category">التصنيف</Label>
                                <Select
                                    value={form.category}
                                    onValueChange={(val) => setForm({ ...form, category: val as CodexCategory })}
                                >
                                    <SelectTrigger id="codex-category">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {CODEX_CATEGORIES.map((c) => (
                                            <SelectItem key={c} value={c}>
                                                {CODEX_CATEGORY_LABELS[c]}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="codex-status">الحالة</Label>
                                <Select
                                    value={form.status}
                                    onValueChange={(val) => setForm({ ...form, status: val as CodexStatus })}
                                >
                                    <SelectTrigger id="codex-status">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {CODEX_STATUSES.map((s) => (
                                            <SelectItem key={s} value={s}>
                                                {CODEX_STATUS_LABELS[s]}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="codex-tagline">سطر تعريفي مختصر</Label>
                            <Input
                                id="codex-tagline"
                                required
                                value={form.tagline_ar}
                                onChange={(e) => setForm({ ...form, tagline_ar: e.target.value })}
                                {...fieldA11y('codex-tagline-err', errors.tagline_ar)}
                            />
                            <FieldError id="codex-tagline-err" message={errors.tagline_ar} />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="codex-description">الوصف الكامل</Label>
                            <Textarea
                                id="codex-description"
                                rows={4}
                                required
                                value={form.description_ar}
                                onChange={(e) => setForm({ ...form, description_ar: e.target.value })}
                                {...fieldA11y('codex-description-err', errors.description_ar)}
                            />
                            <FieldError id="codex-description-err" message={errors.description_ar} />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="codex-github-url">رابط المستودع الكامل</Label>
                                <Input
                                    id="codex-github-url"
                                    type="url"
                                    dir="ltr"
                                    value={form.github_url ?? ''}
                                    onChange={(e) => setForm({ ...form, github_url: e.target.value })}
                                    {...fieldA11y('codex-github-url-err', errors.github_url)}
                                />
                                <FieldError id="codex-github-url-err" message={errors.github_url} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="codex-homepage-url">الموقع الرسمي (اختياري)</Label>
                                <Input
                                    id="codex-homepage-url"
                                    type="url"
                                    dir="ltr"
                                    value={form.homepage_url ?? ''}
                                    onChange={(e) => setForm({ ...form, homepage_url: e.target.value })}
                                    {...fieldA11y('codex-homepage-url-err', errors.homepage_url)}
                                />
                                <FieldError id="codex-homepage-url-err" message={errors.homepage_url} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="codex-primary-language">اللغة الأساسية</Label>
                                <Input
                                    id="codex-primary-language"
                                    dir="ltr"
                                    value={form.primary_language ?? ''}
                                    onChange={(e) => setForm({ ...form, primary_language: e.target.value })}
                                    {...fieldA11y('codex-primary-language-err', errors.primary_language)}
                                />
                                <FieldError
                                    id="codex-primary-language-err"
                                    message={errors.primary_language}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="codex-license">الترخيص</Label>
                                <Input
                                    id="codex-license"
                                    dir="ltr"
                                    value={form.license ?? ''}
                                    onChange={(e) => setForm({ ...form, license: e.target.value })}
                                    {...fieldA11y('codex-license-err', errors.license)}
                                />
                                <FieldError id="codex-license-err" message={errors.license} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="codex-languages">اللغات (مفصولة بفاصلة)</Label>
                                <Input
                                    id="codex-languages"
                                    dir="ltr"
                                    placeholder="TypeScript, PHP"
                                    value={languagesText}
                                    onChange={(e) => setLanguagesText(e.target.value)}
                                    {...fieldA11y('codex-languages-err', errors.languages)}
                                />
                                <FieldError id="codex-languages-err" message={errors.languages} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="codex-topics">الوسوم (مفصولة بفاصلة)</Label>
                                <Input
                                    id="codex-topics"
                                    dir="ltr"
                                    placeholder="syria, laravel, open-source"
                                    value={topicsText}
                                    onChange={(e) => setTopicsText(e.target.value)}
                                    {...fieldA11y('codex-topics-err', errors.topics)}
                                />
                                <FieldError id="codex-topics-err" message={errors.topics} />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="codex-contribution-guide">دليل المساهمة (اختياري)</Label>
                            <Textarea
                                id="codex-contribution-guide"
                                rows={2}
                                value={form.contribution_guide_ar ?? ''}
                                onChange={(e) => setForm({ ...form, contribution_guide_ar: e.target.value })}
                                {...fieldA11y('codex-contribution-guide-err', errors.contribution_guide_ar)}
                            />
                            <FieldError
                                id="codex-contribution-guide-err"
                                message={errors.contribution_guide_ar}
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="flex items-start justify-between gap-3 rounded-lg border border-border/70 px-3 py-2">
                                <div className="space-y-0.5">
                                    <Label htmlFor="codex-help" className="cursor-pointer text-sm">
                                        يبحث عن مساهمين
                                    </Label>
                                    <p className="text-[11px] leading-snug text-muted-foreground">
                                        تُطفأ تلقائياً إذا تآرشف المستودع أو لم يصله تحديث منذ 12 شهراً.
                                    </p>
                                </div>
                                <Switch
                                    id="codex-help"
                                    className="mt-0.5 shrink-0"
                                    checked={form.looking_for_contributors}
                                    onCheckedChange={(checked) =>
                                        setForm({ ...form, looking_for_contributors: checked })
                                    }
                                />
                            </div>
                            <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
                                <Label htmlFor="codex-featured" className="cursor-pointer text-sm">
                                    مشروع مميز
                                </Label>
                                <Switch
                                    id="codex-featured"
                                    checked={form.is_featured}
                                    onCheckedChange={(checked) =>
                                        setForm({ ...form, is_featured: checked })
                                    }
                                />
                            </div>
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setDialogOpen(false)}
                                disabled={saving}
                            >
                                إلغاء
                            </Button>
                            <Button type="submit" disabled={saving}>
                                {saving && <Loader2 className="me-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}
                                {editing ? 'حفظ التعديلات' : 'إضافة المشروع'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </AdminLayout>
    );
}
