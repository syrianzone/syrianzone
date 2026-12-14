<?php

namespace App\Services\SyOfficial;

use App\Models\GovtOfficial;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Support\Facts;
use App\Support\JsonMap;
use Illuminate\Database\Eloquent\Collection;

/**
 * The single shape SyOfficial records are presented in, for both the admin UI
 * and agents.
 *
 * Same reasoning as PlacePresenter: a human and an agent looking at the same
 * directory must see the same field names, or a change made by one is invisible
 * to the other.
 *
 * Everything here is derived from columns already on the two tables. No new
 * queries, so presenting a listing stays a single read.
 */
class SyOfficialPresenter
{
    /**
     * @param  Collection<int, OfficialEntity>  $entities
     * @return list<array{id: string, name: string, name_ar: string, description: string, description_ar: string, image: ?string, category: string, governorate_id: ?string, socials: array<string, string>}>
     */
    public function publicEntities(Collection $entities): array
    {
        $items = [];
        foreach ($entities as $entity) {
            $items[] = $this->publicEntity($entity);
        }

        return $items;
    }

    /**
     * @return array{id: string, name: string, name_ar: string, description: string, description_ar: string, image: ?string, category: string, governorate_id: ?string, socials: array<string, string>}
     */
    public function publicEntity(OfficialEntity $entity): array
    {
        // Only the platforms that carry a link; `{}` when none does.
        $socials = [];
        foreach (is_array($entity->socials) ? $entity->socials : [] as $platform => $url) {
            if (is_string($url) && trim($url) !== '') {
                $socials[(string) $platform] = trim($url);
            }
        }

        return [
            'id' => (string) $entity->id,
            'name' => (string) $entity->name,
            'name_ar' => (string) $entity->name_ar,
            'description' => (string) ($entity->description ?? ''),
            'description_ar' => (string) ($entity->description_ar ?? ''),
            'image' => $this->publicImage($entity->image),
            'category' => (string) $entity->category_id,
            'governorate_id' => $entity->governorate_id,
            'socials' => JsonMap::of($socials),
        ];
    }

    /**
     * Project a published GovtOfficial into the public SyOfficial entity shape.
     *
     * @param  array<string, string>  $socials
     * @return array{id: string, name: string, name_ar: string, description: string, description_ar: string, image: ?string, category: string, governorate_id: ?string, socials: array<string, string>}
     */
    public function publicProjectedOfficial(GovtOfficial $official, string $categoryId, array $socials): array
    {
        $activeTenure = $official->relationLoaded('currentTenures')
            ? $official->currentTenures->first()
            : null;

        $descriptionAr = '';
        if ($activeTenure !== null) {
            $role = trim((string) $activeTenure->role_title_ar);
            $institution = trim((string) (
                $activeTenure->institution?->name_ar
                ?: $activeTenure->institution?->name
                ?: $activeTenure->institution_name_ar
                ?? ''
            ));

            if ($role !== '' && $institution !== '' && ! str_contains($role, $institution)) {
                $descriptionAr = $role.' - '.$institution;
            } else {
                $descriptionAr = $role !== '' ? $role : $institution;
            }
        }

        if ($descriptionAr === '') {
            $descriptionAr = trim((string) ($official->bio_summary_ar ?? ''));
        }

        $governorateId = $official->officialEntity?->governorate_id
            ?? $activeTenure?->institution?->governorate_id
            ?? null;

        return [
            'id' => $official->official_entity_id ?: 'official-'.$official->slug,
            'name' => (string) ($official->full_name_en ?: $official->full_name_ar),
            'name_ar' => (string) ($official->display_name_ar ?: $official->full_name_ar),
            'description' => '',
            'description_ar' => $descriptionAr,
            'image' => $this->publicImage($official->resolvedPortrait()),
            'category' => $categoryId,
            'governorate_id' => $governorateId,
            'socials' => JsonMap::of($socials),
        ];
    }

    /**
     * A stored file name is served from the public asset host; an absolute URL
     * or a site path is already usable as it is.
     */
    public static function resolvePublicImage(?string $image): ?string
    {
        if ($image !== null && $image !== '' && ! str_starts_with($image, 'http') && ! str_starts_with($image, '/')) {
            $r2Url = config('filesystems.disks.r2.url') ?: Facts::media()['public_base'];

            return rtrim($r2Url, '/').'/'.SyOfficialDirectoryService::IMAGE_DIR.'/'.basename($image);
        }

        return $image;
    }

    private function publicImage(?string $image): ?string
    {
        return self::resolvePublicImage($image);
    }

    /**
     * @param  Collection<int, OfficialCategory>  $categories
     * @return list<array{id: string, label_ar: string, label_en: string, icon: string|null, order_column: int, is_active: bool}>
     */
    public function categories(Collection $categories): array
    {
        return $categories->map(fn (OfficialCategory $c) => [
            'id' => $c->id,
            'label_ar' => $c->label_ar,
            'label_en' => $c->label_en,
            'icon' => $c->icon,
            'order_column' => (int) $c->order_column,
            'is_active' => (bool) $c->is_active,
        ])->values()->all();
    }

    /**
     * @param  Collection<int, OfficialEntity>  $entities
     * @return list<array{id: string, category_id: string, category_label_ar: string|null, category_label_en: string|null, governorate_id: string|null, name: string, name_ar: string, description: string|null, description_ar: string|null, image: string|null, socials: array<string, string>, order_column: int, is_active: bool}>
     */
    public function entities(Collection $entities): array
    {
        return $entities->map(fn (OfficialEntity $e) => $this->entity($e))->values()->all();
    }

    /**
     * An entity as the dashboard and the agent tools show it. The category
     * labels are filled only when the category is loaded; `socials` is keyed
     * by platform, an empty object when there are none.
     *
     * @return array{id: string, category_id: string, category_label_ar: string|null, category_label_en: string|null, governorate_id: string|null, name: string, name_ar: string, description: string|null, description_ar: string|null, image: string|null, socials: array<string, string>, order_column: int, is_active: bool}
     */
    public function entity(OfficialEntity $entity): array
    {
        return [
            'id' => $entity->id,
            'category_id' => $entity->category_id,
            'category_label_ar' => $entity->relationLoaded('category') ? $entity->category?->label_ar : null,
            'category_label_en' => $entity->relationLoaded('category') ? $entity->category?->label_en : null,
            'governorate_id' => $entity->governorate_id,
            'name' => $entity->name,
            'name_ar' => $entity->name_ar,
            'description' => $entity->description,
            'description_ar' => $entity->description_ar,
            'image' => $entity->image,
            'socials' => JsonMap::of((array) ($entity->socials ?? [])),
            'order_column' => (int) $entity->order_column,
            'is_active' => (bool) $entity->is_active,
        ];
    }

    /**
     * @return array{id: string, label_ar: string, label_en: string, icon: string|null, order_column: int, is_active: bool}
     */
    public function category(OfficialCategory $category): array
    {
        return $this->categories(new Collection([$category]))[0];
    }
}
