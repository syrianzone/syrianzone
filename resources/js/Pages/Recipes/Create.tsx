import { Head, router } from '@inertiajs/react';
import { PageBody, PageHeader } from '@/Components/layout';
import type {
  RecipeAnonymousAuthor,
  RecipeCitySummary,
  RecipeDifficulty,
  RecipeTagRef,
} from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import RecipeForm from './_components/RecipeForm';

export interface RecipeCreateProps {
  cities: RecipeCitySummary[];
  tags: RecipeTagRef[];
  anonymousAuthors: RecipeAnonymousAuthor[];
  difficulties: RecipeDifficulty[];
  defaultCityId: number | null;
}

export default function RecipeCreate({
  cities,
  tags,
  anonymousAuthors,
  difficulties,
  defaultCityId,
}: RecipeCreateProps) {
  return (
    <MainLayout>
      <Head title="إضافة وصفة جديدة — وصفاتنا" />
      <div dir="rtl">
        <PageHeader
          title="إضافة وصفة جديدة"
          description="شارك وصفة سورية أصيلة مع مكوناتها وخطواتها لتُضاف إلى موسوعة وصفاتنا."
          width="narrow"
          breadcrumbs={[
            { label: 'الرئيسية', href: '/' },
            { label: 'وصفاتنا', href: '/recipes' },
            { label: 'إضافة وصفة' },
          ]}
        />

        <PageBody width="narrow">
          <RecipeForm
            mode="create"
            cities={cities}
            tags={tags}
            anonymousAuthors={anonymousAuthors}
            difficulties={difficulties}
            defaultCityId={defaultCityId}
            onSuccess={(saved) => router.visit(saved.url)}
            onCancel={() => router.visit('/recipes')}
          />
        </PageBody>
      </div>
    </MainLayout>
  );
}
