import React from 'react';
import { Link } from '@inertiajs/react';
import { Eye, Users, MapPin, Activity, Database, Lock, Globe, KeyRound, Compass, Camera } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { Separator } from '@/Components/ui/separator';
import { Label } from '@/Components/ui/label';
import { Switch } from '@/Components/ui/switch';
import {
    setConsent,
    useAnalyticsConsent,
    useMeasurementId,
    usePrivacySignal,
} from '@/Lib/analyticsConsent';
import { PageHeader, ReaderLayout } from '@/Components/layout';

export default function Privacy() {
    // Analytics controls only exist where analytics could run at all.
    const analyticsId = useMeasurementId();
    const analyticsConsent = useAnalyticsConsent();
    const privacySignal = usePrivacySignal();

    return (
        <MainLayout>
            <PageHeader
                width="narrow"
                divider
                title="سياسة الخصوصية"
                description="آخر تحديث: 29 كانون الأول 2026"
            />

            <ReaderLayout>
                <div className="space-y-8" dir="rtl">
                    <section className="space-y-3">
                        <div>
                            <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                                <Eye className="w-5 h-5 text-primary" aria-hidden="true" />
                                مقدمة عامة
                            </h2>
                            <p className="mt-1 text-xs text-muted-foreground">لمحة عن الخصوصية في منصة المساحة السورية</p>
                        </div>
                        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                تلتزم منصة <strong>المساحة السورية (Syrian Zone)</strong> بحماية خصوصية مستخدميها. نحن منصة مجتمعية مفتوحة المصدر وغير تجارية، تهدف إلى تقديم أدوات تفاعلية وموارد مفتوحة للسوريين.
                            </p>
                            <p>
                                توضّح هذه السياسة البيانات التي نجمعها، وكيفية استخدامها، والخيارات المتاحة لك للتحكم ببياناتك عند استخدام موقعنا أو تطبيقَي أندرويد وiOS وخدماتنا التفاعلية، ومنها «مشوار» و«ترانزيت» و«عداد الوعود» و«بوصلة سوريا» و«الركن الإسلامي» و«وصفاتنا» و«أمان» و«غرس» و«الأطلس» و«الوظائف» و«مرصد المواقع الحكومية» و«خريطة الاتصالات» و«دليل المغتربين» و«لوح» والأدلة العامة والألعاب وواجهات البيانات المفتوحة.
                            </p>
                        </div>
                    </section>

                    <section className="border-t border-border pt-6 space-y-3">
                        <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                            <Users className="w-5 h-5 text-primary" aria-hidden="true" />
                            حسابات المستخدمين والمصادقة (Google OAuth)
                        </h2>
                        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                لا يتطلب تصفح المنصة أو البحث في الخرائط والأدلة والاستطلاعات والوظائف والوصفات تسجيل الدخول. ولتسهيل مساهمتك في «استوديو ترانزيت» و«وصفاتنا» واقتراحات الأدلة وتعديلاتها و«عداد الوعود»، وحفظ الأماكن في «مشوار»، واللعب الجماعي المصنّف عبر الإنترنت، ومزامنة إعداداتك، نتيح تسجيل الدخول الاختياري عبر حساب Google (Google OAuth).
                            </p>
                            <ul className="list-disc list-inside space-y-2 ms-4">
                                <li><strong>البيانات التي نجمعها:</strong> الاسم الكامل، والبريد الإلكتروني، ومعرّف Google الفريد (Google ID)، ورابط الصورة الشخصية (Avatar URL).</li>
                                <li><strong>الغرض:</strong> التحقق من الهوية، وحفظ تفضيلاتك ومساهماتك، وإدارة مسودات النقل والأماكن والوصفات واقتراحات الأدلة، وتخصيص معرّف عام للّعب الجماعي.</li>
                                <li><strong>جلسات تطبيقات الجوال:</strong> عند تسجيل الدخول عبر تطبيقَي أندرويد وiOS، نصدر رمز وصول خاصاً بالجهاز عبر <span dir="ltr">Sanctum</span> ينتهي تلقائياً بعد 90 يوماً مع إمكانية تجديده، ويُلغى فوراً عند تسجيل الخروج أو حذف الحساب.</li>
                                <li>
                                    <strong>حذف الحساب والبيانات:</strong> يمكنك في أي وقت الانتقال إلى{' '}
                                    <Link href="/dashboard" className="text-primary hover:underline font-semibold">
                                        لوحة التحكم
                                    </Link>{' '}
                                    لحذف حسابك. يؤدي الحذف فوراً إلى تعطيل الحساب، وإلغاء جميع رموز الوصول والجلسات المرتبطة به، وحذف صورتك الشخصية المخزَّنة على Cloudflare R2، وإخفاء ملفّك من قوائم متصدري الألعاب. يمكنك استعادة الحساب بتسجيل الدخول مجدداً خلال 30 يوماً؛ وبعدها تُمحى بياناتك الشخصية نهائياً (الاسم، والبريد الإلكتروني، ومعرّف Google، والإعدادات، والأماكن المحفوظة، وعلامات الآيات، ولوحتك، ونتائج البوصلة، ومعرّف الألعاب العام وتصنيفات <span dir="ltr">Elo</span>، وقوائم الوصفات وخطط الوجبات الخاصة، ومسودات الوصفات وصورها، وبلاغات الأماكن والوصفات واقتراحات تعديل الأماكن). أما المساهمات العامة المنشورة (الأماكن المعتمدة والوصفات المنشورة وقوائمها وخططها العامة واستطلاعات الرأي ومسارات النقل العام) فتبقى متاحة للمجتمع دون اسمك.
                                </li>
                            </ul>
                        </div>
                    </section>

                    <section className="border-t border-border pt-6 space-y-4">
                        <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                            <Database className="w-5 h-5 text-primary" aria-hidden="true" />
                            البيانات التي نخزّنها
                        </h2>
                        <div className="space-y-4 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                نخزّن الحد الأدنى من البيانات اللازمة لتشغيل الخدمات التفاعلية:
                            </p>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-2">
                                <div className="p-4 bg-card rounded-xl border border-border">
                                    <h3 className="font-bold text-foreground mb-1.5 text-sm">استطلاعات الرأي والتقييمات</h3>
                                    <p className="text-xs">لا تتطلب المشاركة في التصويت تسجيل الدخول. ولحماية النتائج من التكرار، نولّد مفتاح تعريف فريداً في المتصفح وبصمة مجزأة مؤقتة لعنوان IP دون ربطها بهويتك.</p>
                                </div>
                                <div className="p-4 bg-card rounded-xl border border-border">
                                    <h3 className="font-bold text-foreground mb-1.5 text-sm">مسودات «استوديو ترانزيت»</h3>
                                    <p className="text-xs">عند اقتراح مسارات أو مواقف جديدة للنقل العام أو تعديلات على مسارات قائمة، نحفظ المسودة في قاعدة البيانات ليراجعها المشرفون ويعتمدوها.</p>
                                </div>
                                <div className="p-4 bg-card rounded-xl border border-border">
                                    <h3 className="font-bold text-foreground mb-1.5 text-sm">دليل الأماكن (مشوار)</h3>
                                    <p className="text-xs">نحفظ اقتراحات الأماكن الجديدة، واقتراحات التعديل والبلاغات، والأماكن المحفوظة في حسابك، وتُرفع الصور المرفقة وتُخزَّن على Cloudflare R2.</p>
                                </div>
                                <div className="p-4 bg-card rounded-xl border border-border">
                                    <h3 className="font-bold text-foreground mb-1.5 text-sm">اقتراحات الأدلة</h3>
                                    <p className="text-xs">عند اقتراح إضافة أو تعديل في «السير الذاتية للمسؤولين» أو «الحسابات الرسمية» أو «التطبيقات الحكومية» أو «دليل الهاتف» أو «دليل المغتربين» أو «دليل المواقع السورية» أو «الوظائف»، نحفظ نص الاقتراح والمصدر وربطه بحسابك لمراجعته تحريرياً.</p>
                                </div>
                                <div className="p-4 bg-card rounded-xl border border-border">
                                    <h3 className="font-bold text-foreground mb-1.5 text-sm">عداد الوعود</h3>
                                    <p className="text-xs">نحفظ اقتراحات الوعود الجديدة والبلاغات والتحديثات المرتبطة بها لمراجعتها، كما نسجّل أصوات التأييد والرفض لحساب النسب المجمَّعة ومنع التكرار.</p>
                                </div>
                                <div className="p-4 bg-card rounded-xl border border-border">
                                    <h3 className="font-bold text-foreground mb-1.5 text-sm">موسوعة «وصفاتنا»</h3>
                                    <p className="text-xs">نحفظ الوصفات المقترحة وسجلّ تعديلاتها وصورها على Cloudflare R2، وقوائم الوصفات وخطط الوجبات (الخاصة أو العامة أو المشتركة عبر رابط)، والبلاغات، مع خيار النشر المجهول. كما نربط الحسابات المنقولة من <span dir="ltr">food.syrian.zone</span> بحسابك عند الدمج.</p>
                                </div>
                                <div className="p-4 bg-card rounded-xl border border-border">
                                    <h3 className="font-bold text-foreground mb-1.5 text-sm">مركز «أمان» للسلامة الرقمية</h3>
                                    <p className="text-xs">يُحفظ تقدّمك في قوائم الفحص والريلز ومحاكي الاحتيال ووضع القراءة المريح على جهازك وحده في <span dir="ltr">localStorage</span>. ويسجّل المحاكي والريلز واختبار «هل تميّزها؟» عدّادات مجمَّعة مجهولة للإجابات والنتائج دون ربطها بحسابك أو بعنوان IP. أما «فحص الروابط» (<span dir="ltr">/aman/links</span>) فلا يخزّن الروابط التي تفحصها ولا يفتحها من الخادم ولا يدرجها في سجلات الأخطاء أو المراقبة؛ وإذا اخترت «الإبلاغ عن رابط» طوعاً، نحتفظ بالرابط وملاحظتك الاختيارية في قائمة المراجعة الخاصة دون أي حساب أو عنوان IP، وتُمسح ملاحظتك الخام تلقائياً فور إتمام المراجعة.</p>
                                </div>
                                <div className="p-4 bg-card rounded-xl border border-border">
                                    <h3 className="font-bold text-foreground mb-1.5 text-sm">تفضيلات المظهر والتخزين المؤقت</h3>
                                    <p className="text-xs">تُحفظ اختياراتك من بين 14 مظهراً ونوع الخط محلياً في <span dir="ltr">localStorage</span> وتُزامَن مع حسابك عند تسجيل الدخول. وتبقى خطتك في «أولويات سوريا» على جهازك وحده، ما لم تشارك رابطها. ويخزّن المتصفح (عبر Service Worker) الصفحات العامة واستجابات القراءة العامة مؤقتاً للعمل السريع، دون تخزين أي بيانات حساب خاصة.</p>
                                </div>
                                <div className="p-4 bg-card rounded-xl border border-border">
                                    <h3 className="font-bold text-foreground mb-1.5 text-sm">الإشعارات</h3>
                                    <p className="text-xs">إذا فعّلت الإشعارات، نحفظ عنوان الاشتراك الذي يولّده متصفحك والمواضيع التي اخترتها ومحافظتك إن طلبت مواقيت الصلاة، دون ربطها بحسابك. تصل الإشعارات مشفّرة عبر خدمة متصفحك (Google أو Apple أو Mozilla أو Microsoft)، ويُحذف الاشتراك من خوادمنا عندما توقف كل المواضيع. وإن حظرت الإشعارات من المتصفح نفسه، نحذفه عند أول إرسال تخبرنا فيه خدمة المتصفح بانتهائه.</p>
                                </div>
                                <div className="p-4 bg-card rounded-xl border border-border">
                                    <h3 className="font-bold text-foreground mb-1.5 text-sm">الركن الإسلامي</h3>
                                    <p className="text-xs">للمستخدم المسجَّل، تُحفظ علامات الآيات وتفضيلات القارئ (المدينة وطريقة الحساب وآخر صفحة والقارئ) وعدّادات استهلاك التلاوة في حسابه لمزامنتها. وتبقى عدّادات أذكار الصباح والمساء اليومية وموضع المشغّل المصغّر وبيانات الزائر غير المسجَّل على جهازك وحده.</p>
                                </div>
                                <div className="p-4 bg-card rounded-xl border border-border">
                                    <h3 className="font-bold text-foreground mb-1.5 text-sm">بوصلة سوريا</h3>
                                    <p className="text-xs">تُحفظ إجابات الاختبار لحساب نتيجتك. يمكنك اختيار مشاركة نتيجتك عبر رابط عام، كما نعرض إحصاءات مجمَّعة مجهولة الهوية لا تكشف أي نتيجة فردية.</p>
                                </div>
                                <div className="p-4 bg-card rounded-xl border border-border md:col-span-2">
                                    <h3 className="font-bold text-foreground mb-1.5 text-sm">الألعاب الفردية والجماعية</h3>
                                    <p className="text-xs">تُحفظ نتائج الألعاب الفردية (2048 وسوليتير و«جسر» وأوضاع اللعب ضد الحاسوب) وتفضيلات مظهر الشطرنج وأصواته على جهازك وحده. وتسجّل لعبة «وجوه الدولة» عدّادات مجمَّعة مجهولة للإجابات والنتائج دون ربطها بحسابك أو بعنوان IP. أما اللعب الجماعي عبر الإنترنت في «الأربعة تربح» و«شطرنج» و«طرنيب» و«تركس» و«لودو» و«برسيس» فيتطلب تسجيل الدخول واختيار معرّف ألعاب عام واحد يظهر دون اسمك أو بريدك أو صورتك، ونحفظ نقلات المباريات وتصنيفات <span dir="ltr">Elo</span> وسجلّ النتائج لقوائم المتصدرين، دون دردشة بين اللاعبين (وتُخزَّن تفاعلات الشطرنج الجاهزة مؤقتاً لـ 5 ثوانٍ فقط دون سجلّ). وتُدار غرف «من هو؟» مؤقتاً وتُحذف الغرف القديمة يومياً.</p>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section className="border-t border-border pt-6 space-y-3">
                        <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                            <KeyRound className="w-5 h-5 text-primary" aria-hidden="true" />
                            الواجهات البرمجية ورموز الوصول (API وMCP)
                        </h2>
                        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                            <ul className="list-disc list-inside space-y-2 ms-4">
                                <li>
                                    <strong>الواجهات العامة للقراءة فقط (<span dir="ltr">/api/v1/*</span> و<span dir="ltr">/mcp/public</span>):</strong> متاحة للجميع دون تسجيل دخول أو جمع بيانات شخصية، وتخضع لحدود معدل الطلبات (Rate Limiting) لحماية الخدمة من الإغراق.
                                </li>
                                <li>
                                    <strong>رموز وصول تطبيقات الجوال والوكلاء (<span dir="ltr">Sanctum</span> و<span dir="ltr">/mcp/admin</span>):</strong> تصدر رموز تطبيقات الجوال لصاحب الحساب بصلاحية 90 يوماً، وتصدر رموز الوكلاء حصراً للمحررين والمشرفين المخوَّلين؛ نحفظ بصمة الرمز وصلاحياته وتاريخ آخر استخدام له لتأمين الوصول، ويمكن لصاحب الحساب أو الإدارة إلغاء أي رمز في أي وقت.
                                </li>
                            </ul>
                        </div>
                    </section>

                    <section className="border-t border-border pt-6 space-y-3">
                        <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                            <Activity className="w-5 h-5 text-primary" aria-hidden="true" />
                            ميزات خاصة وصلاحيات المتصفح
                        </h2>
                        <div className="space-y-4 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                تتطلب بعض أجزاء المنصة استخدام أدوات وصلاحيات خاصة في المتصفح:
                            </p>
                            <div className="space-y-4">
                                <div className="border-s-2 border-primary/50 ps-4">
                                    <h3 className="font-bold text-foreground text-sm flex items-center gap-1.5">
                                        <MapPin className="w-4 h-4 text-primary" aria-hidden="true" />
                                        صلاحيات الموقع الجغرافي (Geolocation API) وتحديد المدينة عبر IP
                                    </h3>
                                    <p className="text-xs mt-1">
                                        تطلب أقسام «ترانزيت» و«مشوار» صلاحية الموقع الجغرافي لعرض موقعك الحالي والمواقف والأماكن القريبة منك، وتطلبها صفحة «سوريا في الليل» لتقدير ظلمة السماء فوقك إن اخترت «استخدم موقعي»، وتطلبها صفحة «ما الذي تغيّر؟» لتجد أقرب بلدة إليك إن اخترت «حولي»، وتُعالَج هذه البيانات محلياً في جهازك. أما في «الركن الإسلامي» وأداة الطقس، فيحصل المتصفح على إحداثيات جهازك (عبر GPS) أو مدينتك التقريبية مباشرة من خدمة <span dir="ltr">ipwho.is</span>، ثم يرسل الإحداثيات إلى خادم المساحة السورية حصراً لتمرير الطلب إلى واجهات AlAdhan وOpen-Meteo وOpenWeatherMap دون تخزين تلك الإحداثيات على خوادمنا.
                                    </p>
                                </div>

                                <div className="border-s-2 border-primary/50 ps-4">
                                    <h3 className="font-bold text-foreground text-sm flex items-center gap-1.5">
                                        <Compass className="w-4 h-4 text-primary" aria-hidden="true" />
                                        مستشعر اتجاه الجهاز في بوصلة القبلة
                                    </h3>
                                    <p className="text-xs mt-1">
                                        تطلب صفحة «بوصلة القبلة» (<span dir="ltr">/muslim/qibla</span>) وحدها صلاحية مستشعر اتجاه الجهاز وقراءة واحدة للموقع الجغرافي لحساب زاوية القبلة وتصحيح الانحراف المغناطيسي محلياً في ذاكرة الصفحة، دون إرسال إحداثياتك أو اتجاه هاتفك إلى خوادمنا. وعند فتح الخريطة الاختيارية، تُحمَّل شرائح الخريطة لمنطقة العرض الحالية فقط.
                                    </p>
                                </div>

                                <div className="border-s-2 border-primary/50 ps-4">
                                    <h3 className="font-bold text-foreground text-sm flex items-center gap-1.5">
                                        <Camera className="w-4 h-4 text-primary" aria-hidden="true" />
                                        صلاحية الكاميرا في فحص رمز QR
                                    </h3>
                                    <p className="text-xs mt-1">
                                        تسمح صفحة «فحص رمز QR» (<span dir="ltr">/aman/qr</span>) وحدها بصلاحية الكاميرا للنطاق نفسه عبر سياسة <span dir="ltr">Permissions-Policy</span> (<span dir="ltr">camera=(self)</span>)، وتبقى الكاميرا معطّلة في سائر صفحات الموقع، والميكروفون معطّلاً دائماً، مع منع تضمين الصفحة داخل إطارات خارجية. لا تُطلَب الكاميرا إلا عند نقرك الصريح على زر البدء (مع تفضيل الكاميرا الخلفية)، وتُغلق تلقائياً فور قراءة الرمز أو الإيقاف أو إخفاء التبويب أو مغادرة الصفحة. يجري فكّ تشفير الرمز محلياً داخل جهازك دون إرسال أي صور أو لقطات فيديو إلى خوادمنا؛ وتبقى محتويات الرموز غير الويب (كالنصوص وبيانات Wi-Fi) محليةً لا تغادر متصفحك، بينما يُرسَل رابط الويب وحده إلى أداة فحص الروابط المجهولة دون فتحه تلقائياً أو حفظه.
                                    </p>
                                </div>

                                <div className="border-s-2 border-primary/50 ps-4">
                                    <h3 className="font-bold text-foreground text-sm flex items-center gap-1.5">
                                        <Globe className="w-4 h-4 text-primary" aria-hidden="true" />
                                        الاتصال اللحظي (Laravel Reverb) والألعاب الجماعية
                                    </h3>
                                    <p className="text-xs mt-1">
                                        تستخدم الألعاب الجماعية («من هو؟» و«الأربعة تربح» و«شطرنج» و«طرنيب» و«تركس» و«لودو» و«برسيس») خادم Laravel Reverb المستضاف ذاتياً لبثّ حالة المباريات والطاولات لحظياً. تُعالَج القواعد والأوراق والأدوار على خوادمنا دون اتصال مباشر بين الأجهزة (Peer-to-Peer)، ودون نقل صوت أو صورة، ودون دردشة بين اللاعبين.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section className="border-t border-border pt-6 space-y-3">
                        <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-foreground flex items-center gap-2">
                            <Lock className="w-5 h-5 text-primary" aria-hidden="true" />
                            أدوات الطرف الثالث ومعالجة البيانات
                        </h2>
                        <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                            <p>
                                نستعين بعدد من الخدمات الخارجية الموثوقة لتقديم تجربة متكاملة:
                            </p>
                            <ul className="list-disc list-inside space-y-2 ms-4">
                                <li><strong>Google OAuth:</strong> لإدارة تسجيل الدخول الآمن.</li>
                                <li><strong>Laravel Reverb (WebSockets):</strong> لبثّ حالة الألعاب الجماعية والتحديثات اللحظية عبر خادم مستضاف ذاتياً.</li>
                                <li><strong>خرائط MapLibre GL JS وCARTO وOpenStreetMap:</strong> لعرض الخرائط التفاعلية المتجهة في «ترانزيت» و«مشوار» وخريطة بوصلة القبلة (عند الطلب) ولعبة «جسر»، مع جلب شرائح الخريطة الأساسية من <span dir="ltr">CARTO</span>.</li>
                                <li><strong>تخزين Cloudflare R2:</strong> لتخزين صور الأماكن والوصفات والنباتات والشخصيات وملفات الهوية البصرية والصور الشخصية عبر نطاق الوسائط <span dir="ltr">media.syrian.zone</span>.</li>
                                <li><strong>بوابة F3alia:</strong> لجلب الفعاليات والأنشطة المحلية.</li>
                                <li><strong>مواقيت الصلاة (AlAdhan API):</strong> لحساب أوقات الصلاة بدقة عبر خادمنا الوسيط استناداً إلى الإحداثيات المرسلة، دون تخزينها.</li>
                                <li><strong>التلاوة الصوتية (MP3Quran v4 وEveryAyah):</strong> لبثّ ملفات التلاوة من شبكات توصيل المحتوى التابعة لهما، مع بيانات توقيتات الآيات والكلمات والحروف.</li>
                                <li><strong>تحديد الموقع التقريبي (ipwho.is):</strong> يستعلم المتصفح مباشرة من <span dir="ltr">ipwho.is</span> لتقدير المدينة والإحداثيات عند اختيار التحديد التلقائي، وتُرسل الإحداثيات إلى خادمنا لتمريرها إلى خدمات المواقيت والطقس فقط دون تخزين.</li>
                                <li><strong>خدمات الطقس وجودة الهواء والمناخ (Open-Meteo وOpenWeatherMap):</strong> لجلب حالة الطقس المحلية، ومؤشرات جودة الهواء الحية، والبيانات المناخية التاريخية (ERA5) في «الأطلس» والروزنامة.</li>
                                <li><strong>المصادر المفتوحة المزامَنة من الخادم:</strong> تُحدَّث بيانات «الوظائف» يومياً من بوابات التوظيف الرسمية و«جَرد» والمنظمات، وتُستورَد بيانات «الأطلس» و«غرس» من مصادر مفتوحة (مثل IOM DTM وWorldPop وWFP/CHIRPS وFAO GIEWS/EcoCrop وPOWO وGBIF وWikimedia Commons) من الخادم مباشرة دون إرسال أي بيانات للزوار.</li>
                                <li><strong>Google Gemini API (تحرير «وصفاتنا» فقط):</strong> يستعين به المحررون المخوَّلون حصراً لتنسيق نصوص الوصفات وتصنيفها أثناء المراجعة التحريرية؛ لا يتصل به الزوار مباشرة ولا تُرسَل إليه أي بيانات شخصية للحسابات.</li>
                                <li><strong>أيقونات المواقع (Google Favicons):</strong> لعرض أيقونات المواقع الخارجية في «دليل المواقع».</li>
                                <li><strong>واجهة GitHub API:</strong> لجلب قائمة المساهمين وإحصاءات المشاريع مفتوحة المصدر في صفحة «عن المنصة» وصفحة المساهمين.</li>
                                <li>
                                    <strong>إحصاءات الزيارات (Google Analytics 4):</strong> لقياس الزيارات وفهم استخدام الأقسام عبر بيانات مجمَّعة و13 حدثاً هيكلياً خالياً تماماً من أي معلومات تعريف شخصية (Zero-PII). لا تُحمَّل الإحصاءات ولا يُرسَل أي شيء إلى Google قبل موافقتك، ونحترم إشارة الخصوصية في متصفحك (Global Privacy Control). تُرسَل مسارات الصفحات وحدها دون سلاسل الاستعلام (أي ما يأتي بعد علامة «?» في رابط الصفحة)، ويمكنك تغيير اختيارك من هنا في أي وقت. راجع{' '}
                                    <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline font-semibold">
                                        سياسة خصوصية Google
                                    </a>{' '}
                                    لمزيد من التفاصيل.
                                    {analyticsId && (
                                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-muted/35 px-3 py-2">
                                            <Switch
                                                id="analytics-consent"
                                                checked={analyticsConsent === 'granted'}
                                                disabled={privacySignal}
                                                onCheckedChange={(checked) => setConsent(checked ? 'granted' : 'denied')}
                                            />
                                            <Label htmlFor="analytics-consent" className="cursor-pointer text-xs font-semibold">
                                                إحصاءات الزيارات
                                            </Label>
                                            <span className="text-xs text-muted-foreground">
                                                {privacySignal
                                                    ? 'أوقفتها إشارة الخصوصية في متصفحك (Global Privacy Control).'
                                                    : analyticsConsent === 'granted'
                                                        ? 'مفعّلة'
                                                        : analyticsConsent === 'denied'
                                                            ? 'متوقفة'
                                                            : 'لم تختر بعد'}
                                            </span>
                                        </div>
                                    )}
                                </li>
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
