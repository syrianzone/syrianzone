import { Link } from '@inertiajs/react';
import { Plus } from 'lucide-react';
import { PageBody, PageHeader } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import type { RecipeDetail, RecipeSummary } from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import RecipeGrid from './_components/RecipeGrid';

export interface RecipeVariationsProps {
  recipe: RecipeDetail;
  sameName: RecipeSummary[];
  similarIngredients: RecipeSummary[];
}

export default function RecipeVariations({
  recipe,
  sameName,
  similarIngredients,
}: RecipeVariationsProps) {
  return (
    <MainLayout>
      <div dir="rtl">
        <PageHeader
          title={`نسخ أخرى: ${recipe.name}`}
          description="استعرض طرق تحضير مختلفة للطبق نفسه بين المدن السورية، أو وصفات قريبة بمكونات مشابهة."
          breadcrumbs={[
            { label: 'الرئيسية', href: '/' },
            { label: 'وصفاتنا', href: '/recipes' },
            { label: recipe.name, href: `/recipes/${recipe.slug}` },
            { label: 'نسخ أخرى' },
          ]}
          actions={
            <Button asChild size="sm" className="gap-1.5">
              <Link href="/recipes/create">
                <Plus className="h-4 w-4" aria-hidden="true" />
                أضف نسختك للوصفة
              </Link>
            </Button>
          }
        />

        <PageBody width="default" className="space-y-10">
          <section aria-labelledby="same-name-heading" className="space-y-4">
            <div>
              <h2
                id="same-name-heading"
                className="font-display text-xl font-extrabold text-foreground"
              >
                وصفات بنفس الاسم
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                طرق تحضير متعددة للطبق نفسه بحسب كل مدينة أو بيت سوري.
              </p>
            </div>

            <RecipeGrid
              recipes={sameName}
              emptyTitle="لا توجد نسخ أخرى بنفس الاسم بعد"
              emptyDescription="يمكنك إضافة طريقتك الخاصة لتحضير هذا الطبق لتوثيق تنوّع المطبخ السوري."
            />
          </section>

          <section aria-labelledby="similar-ingredients-heading" className="space-y-4">
            <div>
              <h2
                id="similar-ingredients-heading"
                className="font-display text-xl font-extrabold text-foreground"
              >
                وصفات بمكونات مشابهة
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                أطباق أخرى تشترك مع هذه الوصفة في أبرز مكوناتها الأساسية.
              </p>
            </div>

            <RecipeGrid
              recipes={similarIngredients}
              emptyTitle="لا توجد وصفات بمكونات مشابهة حالياً"
              emptyDescription="جرّب تصفح دليل الوصفات أو استخدام أداة «شو نطبخ اليوم؟» للعثور على أطباق قريبة."
            />
          </section>
        </PageBody>
      </div>
    </MainLayout>
  );
}
