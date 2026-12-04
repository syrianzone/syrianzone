import { Link } from '@inertiajs/react';
import { BookOpen, FileText, Plus, ShieldCheck, UtensilsCrossed } from 'lucide-react';
import { KpiGrid, PageBody, PageHeader } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/Components/ui/card';
import { toWesternDigits } from '@/Domain/recipes/formatters';
import type { RecipeStats } from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';

export interface RecipeAboutProps {
  stats: RecipeStats;
}

export default function RecipeAbout({ stats }: RecipeAboutProps) {
  return (
    <MainLayout>
      <div dir="rtl">
        <PageHeader
          title="عن وصفاتنا"
          description="مشروع مجتمعي ضمن Syrian Zone لتوثيق المطبخ السوري بمكوناته وطرقه المتنوّعة بين المدن والأجيال."
          width="narrow"
          breadcrumbs={[
            { label: 'الرئيسية', href: '/' },
            { label: 'وصفاتنا', href: '/recipes' },
            { label: 'عن وصفاتنا' },
          ]}
        />

        <PageBody width="narrow" className="space-y-8">
          <KpiGrid
            items={[
              {
                label: 'الوصفات المنشورة',
                value: toWesternDigits(stats.recipes_count),
              },
              {
                label: 'المدن السورية',
                value: toWesternDigits(stats.cities_count),
                tone: 'info',
              },
              {
                label: 'الوسوم والتصنيفات',
                value: toWesternDigits(stats.tags_count),
              },
              {
                label: 'المساهمون',
                value: toWesternDigits(stats.contributors_count),
                tone: 'success',
              },
            ]}
          />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <BookOpen className="h-5 w-5 text-primary" aria-hidden="true" />
                فكرة المبادرة
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
              <p>
                «وصفاتنا» هي مساحة مفتوحة لحفظ الوصفات السورية البيتية والتقليدية بصيغة منظّمة
                وسهلة القراءة: مكوّنات دقيقة، خطوات واضحة، ونسبة كل طبق إلى مدينته أو منطقته مع
                الاحتفاظ بتنوّع النسخ بين البيوت.
              </p>
              <p>
                يمكنك تصفّح الوصفات حسب المدينة أو الوسم، استخدام أداة «شو نطبخ اليوم؟» للاقتراح
                العشوائي، حفظ قوائمك المفضلة، أو تخطيط وجبات الأسبوع والشهر.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
                إرشادات المساهمة والمراجعة
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
              <ul className="space-y-2">
                <li className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                  />
                  <span>
                    <strong className="text-foreground">مسودّة ثم مراجعة:</strong> يمكنك حفظ وصفتك
                    كـ«مسودة» والعودة لإكمالها، وعند إرسالها للمراجعة يطّلع عليها فريق التحرير قبل
                    نشرها للجميع.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                  />
                  <span>
                    <strong className="text-foreground">توثيق التعديلات:</strong> عند تعديل وصفة
                    منشورة يُحتفظ بسجل للنسخ السابقة وتمرّ التعديلات بمراجعة سريعة مع بقاء النسخة
                    المنشورة متاحة.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                  />
                  <span>
                    <strong className="text-foreground">البلاغات والملاحظات:</strong> إذا لاحظت
                    خطأ في مقدار أو خطوة يمكنك إرسال بلاغ مباشر من صفحة الوصفة ليُعالجه المحررون.
                  </span>
                </li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileText className="h-5 w-5 text-primary" aria-hidden="true" />
                البيانات المفتوحة ونسخ Markdown
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
              <p>
                تتوفر كل وصفة منشورة بصيغة Markdown قابلة للقراءة والاستخدام في أدوات المعرفة
                والنماذج اللغوية، كما يتوفر الفهرس الكامل للوصفات المنشورة عبر الرابط التالي:
              </p>
              <div>
                <a
                  href="/recipes/llms-full.txt"
                  className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  <span>/recipes/llms-full.txt — الفهرس الكامل بصيغة Markdown</span>
                </a>
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-wrap items-center gap-3">
            <Button asChild className="gap-1.5">
              <Link href="/recipes/create">
                <Plus className="h-4 w-4" aria-hidden="true" />
                أضف وصفتك الأولى
              </Link>
            </Button>
            <Button asChild variant="outline" className="gap-1.5">
              <Link href="/recipes">
                <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
                تصفّح الوصفات
              </Link>
            </Button>
          </div>
        </PageBody>
      </div>
    </MainLayout>
  );
}
