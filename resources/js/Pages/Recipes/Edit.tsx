import { useState } from 'react';
import { Head, router } from '@inertiajs/react';
import { History } from 'lucide-react';
import { PageBody, PageHeader } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import type {
  RecipeAnonymousAuthor,
  RecipeCitySummary,
  RecipeDetail,
  RecipeDifficulty,
  RecipeTagRef,
} from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import RecipeForm from './_components/RecipeForm';
import RecipeRevisionsDialog from './_components/RecipeRevisionsDialog';

export interface RecipeEditProps {
  recipe: RecipeDetail;
  cities: RecipeCitySummary[];
  tags: RecipeTagRef[];
  anonymousAuthors: RecipeAnonymousAuthor[];
  difficulties: RecipeDifficulty[];
  defaultCityId: number | null;
}

export default function RecipeEdit({
  recipe,
  cities,
  tags,
  anonymousAuthors,
  difficulties,
  defaultCityId,
}: RecipeEditProps) {
  const [revisionsOpen, setRevisionsOpen] = useState(false);

  return (
    <MainLayout>
      <Head title={`تعديل ${recipe.name} — وصفاتنا`} />
      <div dir="rtl">
        <PageHeader
          title="تعديل الوصفة"
          description={`تحديث بيانات ومكونات وخطوات وصفة «${recipe.name}».`}
          width="narrow"
          breadcrumbs={[
            { label: 'الرئيسية', href: '/' },
            { label: 'وصفاتنا', href: '/recipes' },
            { label: recipe.name, href: `/recipes/${recipe.slug}` },
            { label: 'تعديل' },
          ]}
          actions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRevisionsOpen(true)}
              className="gap-1.5"
            >
              <History className="h-4 w-4" aria-hidden="true" />
              سجل التعديلات
            </Button>
          }
        />

        <PageBody width="narrow">
          <RecipeForm
            mode="edit"
            initialRecipe={recipe}
            cities={cities}
            tags={tags}
            anonymousAuthors={anonymousAuthors}
            difficulties={difficulties}
            defaultCityId={defaultCityId}
            onSuccess={(saved) => router.visit(saved.url)}
            onCancel={() => router.visit(recipe.url)}
          />
        </PageBody>
      </div>

      <RecipeRevisionsDialog
        recipeId={recipe.id}
        recipeName={recipe.name}
        open={revisionsOpen}
        onOpenChange={setRevisionsOpen}
      />
    </MainLayout>
  );
}
