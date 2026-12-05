import BrandShareFrame, {
  MADAR_DISPLAY_FONT,
  MADAR_DISPLAY_WEIGHT,
  ShareFacts,
  ShareNode,
} from '@/Components/share/BrandShareFrame';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import {
  formatTimeNeeded,
  isDisplayableCity,
  toWesternDigits,
} from '@/Domain/recipes/formatters';
import type { RecipeDetail, RecipeSummary } from '@/Domain/recipes/types';

export interface ShareRecipeDialogProps {
  recipe: RecipeSummary | RecipeDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function isRecipeDetail(recipe: RecipeSummary | RecipeDetail): recipe is RecipeDetail {
  return 'ingredient_groups' in recipe && Array.isArray(recipe.ingredient_groups);
}

export default function ShareRecipeDialog({
  recipe,
  open,
  onOpenChange,
}: ShareRecipeDialogProps) {
  const imageSrc = recipe.image_url || recipe.image_thumb_url;
  const timeText = formatTimeNeeded(recipe.time_needed);
  const cityLabel = isDisplayableCity(recipe.city) && recipe.city ? recipe.city.name : null;
  const servingsLabel = recipe.servings ? toWesternDigits(recipe.servings) : null;
  const shareUrl = `syrian.zone${recipe.url.startsWith('/') ? recipe.url : `/recipes/${recipe.slug}`}`;

  const topIngredients = isRecipeDetail(recipe)
    ? recipe.ingredient_groups
        .flatMap((group) => group.items)
        .slice(0, 6)
        .map((item) => item.name)
    : [];

  return (
    <ShareImageDialog
      open={open}
      onOpenChange={onOpenChange}
      title="مشاركة بطاقة الوصفة"
      description="معاينة البطاقة الجاهزة للمشاركة والتنزيل بصيغة قصة أو منشور."
      filename={`wasfatna-${recipe.slug}.png`}
      shareTitle={recipe.name}
      shareText={`${recipe.name} — وصفاتنا السورية`}
      allowFormatToggle
      defaultFormat="story"
      analyticsModule="recipes"
      renderCard={({ themeId, format, cardRef }) => {
        const isStory = format === 'story';

        return (
          <BrandShareFrame
            ref={cardRef}
            id={`recipe-share-${recipe.id}`}
            themeId={themeId}
            format={format}
            moduleLabel="وصفاتنا"
            shareUrl={shareUrl}
            footerLabel={recipe.author_name ? `بواسطة ${recipe.author_name}` : undefined}
          >
            {(tokens) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: isStory ? 16 : 12, color: tokens.ink }}>
                {imageSrc && (
                  <div
                    style={{
                      width: '100%',
                      height: isStory ? 210 : 150,
                      borderRadius: 12,
                      overflow: 'hidden',
                      border: `1px solid ${tokens.border}`,
                      backgroundColor: tokens.mutedSurface,
                    }}
                  >
                    <img
                      src={imageSrc}
                      alt={recipe.name}
                      crossOrigin="anonymous"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        display: 'block',
                      }}
                    />
                  </div>
                )}

                <ShareFacts
                  tokens={tokens}
                  items={[
                    cityLabel,
                    recipe.difficulty,
                    timeText || null,
                    servingsLabel,
                  ]}
                />

                <p
                  style={{
                    fontFamily: MADAR_DISPLAY_FONT,
                    fontWeight: MADAR_DISPLAY_WEIGHT,
                    fontSize: isStory ? 26 : 23,
                    lineHeight: 1.28,
                    color: tokens.ink,
                    margin: 0,
                  }}
                >
                  {recipe.name}
                </p>

                {recipe.description && (
                  <p
                    style={{
                      fontSize: 13,
                      lineHeight: 1.55,
                      color: tokens.muted,
                      margin: 0,
                    }}
                  >
                    {recipe.description}
                  </p>
                )}

                {topIngredients.length > 0 && (
                  <div
                    style={{
                      borderTop: `1px solid ${tokens.border}`,
                      paddingTop: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: tokens.muted }}>
                      أبرز المكونات
                    </span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {topIngredients.map((ingredientName, idx) => (
                        <span
                          key={idx}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            color: tokens.ink,
                            backgroundColor: tokens.card,
                            border: `1px solid ${tokens.border}`,
                            borderRadius: 999,
                            padding: '4px 10px',
                          }}
                        >
                          <ShareNode size={5} color={tokens.node} />
                          <span>{ingredientName}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </BrandShareFrame>
        );
      }}
    />
  );
}
