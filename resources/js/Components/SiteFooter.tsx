import React from 'react';
import { Link } from '@inertiajs/react';
import { Logo } from '@/Components/brand/Logo';
import { trackEvent } from '@/Lib/analyticsConsent';

const FOOTER_COLUMNS = [
    {
        title: 'اليوم والخدمات',
        links: [
            { href: '/roznama', label: 'الروزنامة' },
            { href: '/muslim', label: 'الركن الإسلامي' },
            { href: '/aman', label: 'أمان الرقمي' },
            { href: '/currency', label: 'محوّل الليرة' },
            { href: '/phonebook', label: 'دليل الهاتف' },
            { href: '/crossings', label: 'المنافذ الحدودية' },
            { href: '/jobs', label: 'فرص العمل' },
        ],
    },
    {
        title: 'سوريا والخرائط',
        links: [
            { href: '/transit', label: 'ترانزيت' },
            { href: '/mishwar', label: 'مشوار' },
            { href: '/governorates', label: 'محافظات سوريا' },
            { href: '/atlas', label: 'أطلس سوريا' },
            { href: '/atlas/telecom', label: 'خريطة الاتصالات' },
            { href: '/wild', label: 'الحياة البرية' },
            { href: '/ghars', label: 'غرس' },
        ],
    },
    {
        title: 'الدولة والمرصد',
        links: [
            { href: '/ministries', label: 'وزارات سوريا' },
            { href: '/gov-web', label: 'مرصد المواقع الحكومية' },
            { href: '/govtcvs', label: 'السير الذاتية' },
            { href: '/promises', label: 'عداد الوعود' },
            { href: '/house', label: 'مجلس الشعب 2026' },
            { href: '/syofficial', label: 'الحسابات الرسمية' },
            { href: '/govapps', label: 'التطبيقات الحكومية' },
        ],
    },
    {
        title: 'التفاعل والهوية',
        links: [
            { href: '/syid', label: 'الهوية البصرية السورية' },
            { href: '/compass', label: 'بوصلة سوريا' },
            { href: '/tierlist', label: 'التقييم والاستبيانات' },
            { href: '/games', label: 'الألعاب' },
            { href: '/sites', label: 'دليل المواقع' },
            { href: '/codex', label: 'مجتمع كوديكس' },
            { href: '/codex/explore', label: 'المساهمون السوريون' },
        ],
    },
    {
        title: 'عن المنصة',
        links: [
            { href: '/about', label: 'عن المساحة السورية' },
            { href: '/notifications', label: 'الإشعارات' },
            { href: '/changelog', label: 'سجلّ التحديثات' },
            { href: '/stats', label: 'الإحصاءات' },
            { href: '/board', label: 'لوحتي' },
            { href: '/privacy', label: 'سياسة الخصوصية' },
            { href: '/terms', label: 'الشروط والأحكام' },
        ],
    },
] as const;

const SLIM_FOOTER_LINKS = [
    { href: '/about', label: 'عن المنصة' },
    { href: '/notifications', label: 'الإشعارات' },
    { href: '/changelog', label: 'سجلّ التحديثات' },
    { href: '/stats', label: 'الإحصاءات' },
    { href: '/privacy', label: 'الخصوصية' },
    { href: '/terms', label: 'الشروط' },
] as const;

const SiteFooter = React.memo(function SiteFooter({
    variant = 'full',
}: {
    variant?: 'full' | 'slim';
}) {
    if (variant === 'slim') {
        return (
            <footer
                className="border-t border-border/60 bg-background text-foreground"
                dir="rtl"
            >
                <div className="mx-auto flex w-full max-w-[76rem] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5 text-xs text-muted-foreground md:px-8">
                    <nav aria-label="روابط المنصة" className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        {SLIM_FOOTER_LINKS.map((item, idx) => (
                            <React.Fragment key={item.href}>
                                {idx > 0 && (
                                    <span aria-hidden="true" className="text-border">
                                        ·
                                    </span>
                                )}
                                <Link
                                    href={item.href}
                                    prefetch
                                    cacheFor="30s"
                                    onClick={() =>
                                        trackEvent('nav_select', {
                                            module: item.href.replace(/^\/+/, '') || 'home',
                                            surface: 'footer_slim',
                                            is_external: false,
                                        })
                                    }
                                    className="transition-colors hover:text-foreground"
                                >
                                    {item.label}
                                </Link>
                            </React.Fragment>
                        ))}
                    </nav>
                    <span dir="ltr" translate="no" className="font-mono text-[11px] tabular-nums">
                        syrian.zone
                    </span>
                </div>
            </footer>
        );
    }

    return (
        <footer
            className="border-t border-border bg-background text-foreground"
            dir="rtl"
        >
            <div className="mx-auto w-full max-w-[76rem] px-4 py-10 md:px-8 md:py-12">
                <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
                    <div className="space-y-3 md:col-span-3">
                        <Link href="/" prefetch cacheFor="30s" className="inline-flex items-center">
                            <Logo className="h-8 w-auto" title="المساحة السورية" />
                        </Link>
                        <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                            مبادرة مجتمعية مفتوحة المصدر وغير تجارية تجمع الأدوات والبيانات والخدمات السورية في مكان واحد.
                        </p>
                    </div>

                    <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5 md:col-span-9">
                        {FOOTER_COLUMNS.map((col) => (
                            <nav key={col.title} aria-label={col.title} className="space-y-2.5">
                                <p className="font-display text-sm font-bold text-foreground">
                                    {col.title}
                                </p>
                                <ul className="space-y-1.5">
                                    {col.links.map((item) => (
                                        <li key={item.href}>
                                            <Link
                                                href={item.href}
                                                prefetch
                                                cacheFor="30s"
                                                onClick={() =>
                                                    trackEvent('nav_select', {
                                                        module: item.href.replace(/^\/+/, '') || 'home',
                                                        surface: 'footer_full',
                                                        is_external: false,
                                                    })
                                                }
                                                className="text-xs text-muted-foreground transition-colors hover:text-foreground"
                                            >
                                                {item.label}
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </nav>
                        ))}
                    </div>
                </div>

                <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-5 text-xs text-muted-foreground">
                    <span>المساحة السورية، مبادرة مجتمعية مفتوحة المصدر</span>
                    <span dir="ltr" translate="no" className="font-mono text-[11px] tabular-nums">
                        syrian.zone
                    </span>
                </div>
            </div>
        </footer>
    );
});

export default SiteFooter;
