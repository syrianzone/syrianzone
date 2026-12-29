import React from 'react';
import { UserX, AlertTriangle, HelpCircle, Scale, Map, Compass, Code2 } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { Separator } from '@/Components/ui/separator';
import { PageHeader, ReaderLayout } from '@/Components/layout';

export default function Terms() {
    return (
        <MainLayout>
            <PageHeader
                width="narrow"
                divider
                title="الشروط والأحكام"
                description="آخر تحديث: 29 كانون الأول 2026"
            />

            <ReaderLayout>
                <div className="space-y-8" dir="rtl">
                    <section className="space-y-3">
                        <div>
                            <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                                <Scale className="w-5 h-5 text-primary" aria-hidden="true" />
                                قبول الشروط والاستخدام العام
                            </h2>
                            <p className="mt-1 text-xs text-muted-foreground">شروط تصفح منصة المساحة السورية واستخدامها</p>
                        </div>
                        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                بوصولك إلى منصة <strong>المساحة السورية (Syrian Zone)</strong> أو استخدامك تطبيقَي أندرويد وiOS التابعين لها أو واجهاتها البرمجية العامة، فإنك توافق على الالتزام بهذه الشروط والأحكام كاملة.
                            </p>
                            <p>
                                المساحة السورية منصة مجتمعية مفتوحة المصدر وغير تجارية. جميع الأدوات والخدمات المقدَّمة مجانية وتهدف إلى خدمة المجتمع السوري وتيسير وصوله إلى المعلومات.
                            </p>
                        </div>
                    </section>

                    <section className="border-t border-border pt-6 space-y-3">
                        <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                            <UserX className="w-5 h-5 text-primary" aria-hidden="true" />
                            حسابات المستخدمين والسلوك المقبول
                        </h2>
                        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                عند إنشاء حساب عبر Google OAuth، تتحمّل وحدك مسؤولية استخدام الحساب والحفاظ على أمانه.
                            </p>
                            <ul className="list-disc list-inside space-y-2 ms-4">
                                <li><strong>منع التلاعب والغش:</strong> يُمنع منعاً باتاً استخدام البرامج الآلية (Bots) أو محرّكات الشطرنج أو الحسابات المتعددة أو أي سكربتات لتزييف نتائج التصويت أو استطلاعات الرأي أو تصويتات «عداد الوعود»، أو التلاعب بتصنيفات <span dir="ltr">Elo</span> ونتائج المباريات في الألعاب الجماعية.</li>
                                <li><strong>تعليق الحسابات وحظرها:</strong> تحتفظ المنصة بالحق الكامل في حظر أي حساب أو عنوان IP يثبت تورطه في أنشطة ضارة مثل محاولات الاختراق، أو إغراق الخادم بالطلبات (DDoS)، أو اختيار معرّف ألعاب مسيء، أو نشر محتوى مسيء في الألعاب الجماعية أو «وصفاتنا» أو أي مساهمة مجتمعية. ويؤدي الحظر إلى منع الحساب من المساهمة واللعب الجماعي وإزالته من قوائم المتصدرين.</li>
                                <li><strong>دقة البيانات:</strong> عند اقتراح إضافة أو تعديل في أي دليل أو مسار نقل أو مكان أو وظيفة أو وصفة، يجب أن تكون المعلومات صحيحة وموثّقة قدر الإمكان لمساعدة الآخرين.</li>
                            </ul>
                        </div>
                    </section>

                    <section className="border-t border-border pt-6 space-y-3">
                        <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                            <Map className="w-5 h-5 text-primary" aria-hidden="true" />
                            المساهمات المجتمعية وحقوق النشر
                        </h2>
                        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                تتيح المنصة المساهمة المجتمعية في عدة أقسام: «استوديو ترانزيت» لرسم خطوط النقل والمواقف وتعديلها، ودليل «مشوار» لإضافة الأماكن واقتراح تعديلاتها والإبلاغ عنها، وموسوعة «وصفاتنا» لإضافة الوصفات وتعديلها وإنشاء القوائم وخطط الوجبات العامة والإبلاغ عن الأخطاء، و«اقتراحات الأدلة» (السير الذاتية للمسؤولين، والحسابات الرسمية، والتطبيقات الحكومية، ودليل الهاتف، ودليل المغتربين، ودليل المواقع السورية، والوظائف)، و«عداد الوعود» لاقتراح الوعود والإبلاغ عن تحديثاتها.
                            </p>
                            <ul className="list-disc list-inside space-y-2 ms-4">
                                <li><strong>الترخيص المفتوح للمساهمات:</strong> بإرسالك مسودة خط نقل، أو مكاناً، أو وصفة أو صورتها، أو قائمة عامة، أو اقتراح دليل، أو تحديث وعد، فإنك تمنح <strong>المساحة السورية</strong> حقاً دائماً وغير حصري ومجانياً لنشر هذه البيانات وتعديلها ودمجها وإتاحتها للعموم ضمن الموارد المفتوحة.</li>
                                <li><strong>معايير المحتوى والصور:</strong> يجب أن تكون النصوص والصور المرفقة دقيقة، ومناسبة للاستخدام العام، وخالية من المواد المسيئة أو المخالفة للقانون أو المنتهكة لحقوق الملكية الفكرية للآخرين. وتخضع المساهمات وتعديلاتها للمراجعة التحريرية، وتحتفظ المنصة بحق تعديل أي مساهمة أو رفضها أو حذفها إذا خالفت معايير الدقة والجودة المجتمعية.</li>
                                <li><strong>الروابط المشتركة لخطط الوجبات والقوائم:</strong> عند تفعيل رابط عام لقائمة وصفات أو خطة وجبات في «وصفاتنا»، يصبح محتواها مرئياً لكل من يملك الرابط، وتتحمّل مسؤولية ما تشاركه.</li>
                            </ul>
                        </div>
                    </section>

                    <section className="border-t border-border pt-6 space-y-3">
                        <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                            <Code2 className="w-5 h-5 text-primary" aria-hidden="true" />
                            الواجهات البرمجية المفتوحة ورموز الوصول
                        </h2>
                        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                            <ul className="list-disc list-inside space-y-2 ms-4">
                                <li><strong>البيانات المفتوحة وحدود المعدل (<span dir="ltr">/api/v1/*</span> و<span dir="ltr">/mcp/public</span> وتصدير Markdown):</strong> تتيح المنصة واجهات برمجية عامة وملفات نصية منظّمة للقراءة فقط للاستخدام البحثي والبرمجي والمجتمعي. يجب الالتزام بحدود معدل الطلبات (Rate Limits) وعدم التحايل عليها أو إثقال الخوادم باستعلامات آلية مفرطة، مع نسب المصدر إلى «المساحة السورية» عند إعادة النشر.</li>
                                <li><strong>رموز تطبيقات الجوال والوكلاء (<span dir="ltr">Sanctum</span> و<span dir="ltr">/mcp/admin</span>):</strong> تصدر رموز تطبيقات الجوال بصلاحية 90 يوماً لصاحب الحساب، وتُمنح رموز الوصول الإدارية للمحررين المخوَّلين شخصياً. يلتزم حامل الرمز بالحفاظ على سريته وعدم مشاركته، وتحتفظ المنصة بحق إلغاء أي رمز فوراً عند انتهاء الصلاحية أو الاشتباه بتسريبه أو إساءة استخدامه.</li>
                            </ul>
                        </div>
                    </section>

                    <section className="border-t border-border pt-6 space-y-3">
                        <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                            <HelpCircle className="w-5 h-5 text-primary" aria-hidden="true" />
                            الألعاب والسلوك فيها
                        </h2>
                        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                تُدار الألعاب الجماعية («من هو؟» و«الأربعة تربح» و«شطرنج» و«طرنيب» و«تركس» و«لودو» و«برسيس») على خوادم المنصة وتُبثّ حالتها لحظياً عبر Laravel Reverb، دون اتصال مباشر بين اللاعبين (Peer-to-Peer) ودون نقل للصوت أو الصورة، ودون دردشة نصية بين اللاعبين (مع إتاحة تفاعلات جاهزة محدودة في الشطرنج). ويعرض اللعب الجماعي المصنّف معرّف الألعاب العام وتصنيفات <span dir="ltr">Elo</span> وقوائم المتصدرين وسجلّ آخر المباريات. أما الألعاب الفردية (2048 وسوليتير و«جسر» وأوضاع اللعب ضد الحاسوب) فتُحفظ نتائجها على جهازك وحده، فيما تعرض لعبتا «هل تميّزها؟» (ضمن مركز «أمان») و«وجوه الدولة» إحصاءات مجمَّعة ومجهولة لمتوسط النتائج.
                            </p>
                            <p>
                                يجب على اللاعبين اختيار معرّفات غير مسيئة والالتزام باللعب النظيف دون استخدام محرّكات أو برامج مساعدة أو تعمّد تعطيل المباريات. ويُمنع منعاً باتاً استخدام الألعاب لنشر محتوى يحضّ على الكراهية أو التحرش أو يخالف القوانين العامة. وتحتفظ المنصة بالحق في إنهاء أي غرفة أو طاولة أو استبعاد أي حساب من قوائم المتصدرين أو حظره عند مخالفة هذه الشروط.
                            </p>
                        </div>
                    </section>

                    <section className="border-t border-border pt-6 space-y-3">
                        <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                            <Compass className="w-5 h-5 text-primary" aria-hidden="true" />
                            بوصلة سوريا والنتائج المشتركة
                        </h2>
                        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                يمنحك اختبار «بوصلة سوريا» نتيجة شخصية، ويمكنك اختيار مشاركتها عبر رابط عام يُظهر إجاباتك ونتيجتك لكل من يملك الرابط، فتكون مسؤولاً عن هذه المشاركة.
                            </p>
                            <p>
                                تعرض المنصة إحصاءات مجمَّعة مجهولة الهوية من النتائج التي اختار أصحابها مشاركتها للإحصاء، دون كشف أي نتيجة فردية أو معرّف.
                            </p>
                        </div>
                    </section>

                    <section className="border-t border-border pt-6 space-y-3">
                        <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                            <AlertTriangle className="w-5 h-5 text-primary" aria-hidden="true" />
                            إخلاء المسؤولية وحدودها
                        </h2>
                        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                تُقدَّم منصة <strong>المساحة السورية</strong> وأدواتها «كما هي» دون أي ضمانات صريحة أو ضمنية.
                            </p>
                            <ul className="list-disc list-inside space-y-2 ms-4">
                                <li><strong>دقة خرائط النقل والأدلة:</strong> نظراً إلى اعتماد بيانات «ترانزيت» و«مشوار» ودليل الهاتف والمنافذ الحدودية على المساهمات المجتمعية والمصادر الخارجية، لا نضمن دقة مواعيد الحافلات أو استمرار عمل الأرقام أو ثبات الأسعار وحالة المعابر لحظياً.</li>
                                <li><strong>الوظائف (<span dir="ltr">/jobs</span>):</strong> تُجمَّع الشواغر آلياً من بوابات التوظيف الرسمية و«جَرد» والمنظمات، وليست المساحة السورية جهة توظيف أو وسيطاً؛ يجري التقديم حصراً عبر المصدر الرسمي الأصلي، وقد تتغير الشواغر أو مواعيدها دون إشعار مسبق.</li>
                                <li><strong>دليل المغتربين (<span dir="ltr">/abroad</span>):</strong> يقتصر الدليل على فهرسة الروابط الرسمية الموثّقة ولا يقدّم استشارة قانونية أو قنصلية أو متعلقة بالهجرة واللجوء؛ وقد يؤثر التقديم على برامج العودة في وضع الإقامة أو الحماية، لذا يجب التحقق مباشرة من الجهة الرسمية المختصة.</li>
                                <li><strong>المحتوى التوعوي والنباتي والغذائي («أمان» و«غرس» و«وصفاتنا»):</strong> تُقدَّم قوائم السلامة الرقمية والمحاكاة وأداتا فحص الروابط ورمز QR في «أمان» (التي تعتمد على أدلة المساحة السورية والتحذيرات المُراجَعة؛ إذ لا يعني وجود رابط ضمن دليل رسمي أن كل محتوى الموقع آمن، ولا يعني غياب التحذير أن الرابط موثوق)، ومعلومات النباتات وتنبيهات السمّية في «غرس»، والوصفات المجتمعية في «وصفاتنا» لأغراض معرفية وتوعوية فقط، ولا تُغني عن الاستشارة القانونية أو التقنية المتخصصة أو الطبية أو البيطرية أو الغذائية.</li>
                                <li><strong>المراصد والخرائط التحليلية («مرصد المواقع الحكومية» و«خريطة الاتصالات» و«الأطلس»):</strong> تعكس الفحوص الدورية الآلية والتصنيفات التحريرية والبيانات الإنسانية والفضائية المفتوحة مؤشراتٍ في وقت جمعها، ولا تمثّل ضماناً لحظياً لتوافر المواقع أو قياساً ميدانياً رسمياً.</li>
                                <li><strong>انقطاع الخدمة:</strong> لا نتحمل المسؤولية عن أي انقطاع مؤقت أو دائم للخدمة أو فقدان للبيانات نتيجة أعطال تقنية أو أعمال صيانة.</li>
                            </ul>
                        </div>
                    </section>
                </div>

                <div className="mt-8 text-center text-xs text-muted-foreground">
                    <Separator className="my-6" />
                </div>
            </ReaderLayout>
        </MainLayout>
    );
}
