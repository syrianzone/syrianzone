/**
 * How the directory chooses and checks its sources. Stable statements only:
 * nothing here may become wrong when a rule, fee or deadline changes.
 * Below the fold on every page, so its rendering is deferred.
 */
export function EditorialNote({ missionsSourceUrl }: { missionsSourceUrl: string }) {
    return (
        <section
            aria-labelledby="abroad-editorial"
            className="grid gap-3 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-5 text-sm leading-relaxed text-muted-foreground [contain-intrinsic-size:auto_none_auto_320px] [content-visibility:auto]"
        >
            <h2 id="abroad-editorial" className="font-display text-lg font-extrabold text-foreground">
                كيف نختار المصادر
            </h2>
            <ul className="grid list-disc gap-1.5 ps-5">
                <li>
                    ندرج الجهات الحكومية، ومنظمات الأمم المتحدة، والمنظمات المسجّلة، والمؤسسات الإعلامية. ولا ندرج
                    المكاتب التجارية أو الوسطاء أو المجموعات غير الرسمية.
                </li>
                <li>
                    نأخذ بيانات البعثات السورية من{' '}
                    <a
                        href={missionsSourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-foreground underline underline-offset-2"
                    >
                        قائمة البعثات في موقع وزارة الخارجية والمغتربين
                    </a>
                    ، ولا ندرج موقعاً لبعثة إلا إذا ربطته الوزارة بها.
                </li>
                <li>نذكر تاريخ آخر تحقق من كل رابط. الرسوم والمواعيد والشروط تتغير، والمرجع فيها الصفحة الرسمية.</li>
                <li>
                    تطلب وزارة الخارجية والمغتربين «عدم التعامل مع أي سمسار أو وسيط» في حجز المواعيد القنصلية، كما
                    تذكر{' '}
                    <a
                        href="https://mofaex.gov.sy/eservices-app"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-foreground underline underline-offset-2"
                    >
                        صفحة تطبيق الحجز في موقع الوزارة
                    </a>
                    .
                </li>
                <li>المساحة السورية ليست جهة رسمية، ولا تقدّم استشارات قانونية.</li>
            </ul>
        </section>
    );
}
