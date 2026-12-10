<?php

namespace App\Services\Sitemap;

use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\OfficialEntity;
use App\Models\Place;
use App\Models\Promise;
use App\Models\Recipe;
use App\Services\Ghars\GharsData;
use App\Services\Governorates\GovernorateDataService;
use App\Services\Ministries\MinistryDirectoryService;
use App\Services\Places\PlaceIndexability;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Services\Wildlife\WildlifeData;
use App\Support\Facts;
use Illuminate\Database\Eloquent\Collection;

/**
 * Collects indexable public pages alongside the record images actually
 * rendered in their HTML, structured as small per-source methods so new
 * image sources can be added independently.
 */
class ImageSitemapBuilder
{
    /**
     * @return list<ImageSitemapUrl>
     */
    public function build(): array
    {
        $byPath = [];

        foreach ($this->sources() as $entries) {
            foreach ($entries as $entry) {
                if ($entry->images === []) {
                    continue;
                }

                $existing = $byPath[$entry->path] ?? [];
                $byPath[$entry->path] = array_values(array_unique(array_merge($existing, $entry->images)));
            }
        }

        $result = [];
        foreach ($byPath as $path => $images) {
            if ($images !== []) {
                $result[] = new ImageSitemapUrl($path, $images);
            }
        }

        return $result;
    }

    /**
     * @return list<list<ImageSitemapUrl>>
     */
    private function sources(): array
    {
        return [
            $this->officialImages(),
            $this->ministryImages(),
            $this->govAppDetailImages(),
            $this->govAppIndexImages(),
            $this->promiseDetailImages(),
            $this->promiseIndexImages(),
            $this->syOfficialImages(),
            $this->ramadanImages(),
            $this->currencyImages(),
            $this->governorateIconImages(),
            $this->syidImages(),
            $this->placeImages(),
            $this->wildlifeImages(),
            $this->gharsImages(),
            $this->recipeImages(),
        ];
    }

    /**
     * The photo on each wildlife species page (`/wild/{slug}`), once
     * `wildlife:mirror-images` has copied it to the site's media store;
     * species still served from Wikimedia Commons are left out.
     *
     * @return list<ImageSitemapUrl>
     */
    private function wildlifeImages(): array
    {
        $entries = [];
        foreach (app(WildlifeData::class)->all() as $species) {
            $key = $species['image']['r2Key'] ?? null;
            if (! is_string($key) || $key === '') {
                continue;
            }

            $entries[] = new ImageSitemapUrl('/wild/'.$species['slug'], [$this->mediaBase().'/'.ltrim($key, '/')]);
        }

        return $entries;
    }

    /**
     * The photo on each Ghars plant page (`/ghars/{slug}`), once
     * `ghars:mirror-images` has copied it to the site's media store.
     *
     * @return list<ImageSitemapUrl>
     */
    private function gharsImages(): array
    {
        $entries = [];
        foreach (app(GharsData::class)->all() as $plant) {
            $key = $plant['image']['r2Key'] ?? null;
            if (! is_string($key) || $key === '') {
                continue;
            }

            $entries[] = new ImageSitemapUrl('/ghars/'.$plant['slug'], [$this->mediaBase().'/'.ltrim($key, '/')]);
        }

        return $entries;
    }

    /**
     * The SANA photo on each Ramadan city page (`/muslim/ramadan/{id}`); the
     * hub shows all of them on its city cards.
     *
     * @return list<ImageSitemapUrl>
     */
    private function ramadanImages(): array
    {
        $governorateIds = array_map(
            fn (array $gov) => (string) ($gov['id'] ?? ''),
            Facts::governorates(),
        );

        $entries = [];
        $all = [];
        foreach (Facts::ramadanImages() as $id => $image) {
            $file = $this->normalizeImage($image['file'] ?? null, false);
            if ($file === null || ! in_array((string) $id, $governorateIds, true)) {
                continue;
            }
            $entries[] = new ImageSitemapUrl('/muslim/ramadan/'.$id, [$file]);
            $all[] = $file;
        }

        if ($all !== []) {
            $entries[] = new ImageSitemapUrl('/muslim/ramadan', array_values(array_unique($all)));
        }

        return $entries;
    }

    /**
     * Banknote images on `/currency`. Only the front faces are in the
     * server-rendered gallery; backs appear on a toggle, so they are left out.
     *
     * @return list<ImageSitemapUrl>
     */
    private function currencyImages(): array
    {
        $data = Facts::currency();
        $images = [];

        foreach (['new_denominations', 'old_denominations'] as $group) {
            foreach ($data[$group] ?? [] as $note) {
                $front = $this->normalizeImage($note['front_image']['path'] ?? null, false);
                if ($front !== null) {
                    $images[] = $front;
                }
            }
        }

        return $images === [] ? [] : [new ImageSitemapUrl('/currency', array_values(array_unique($images)))];
    }

    /**
     * Governorate landmark icons rendered on `/governorates` and `/governorates/{id}`.
     *
     * @return list<ImageSitemapUrl>
     */
    private function governorateIconImages(): array
    {
        $entries = [];
        $all = [];

        foreach (GovernorateDataService::allIconPaths() as $id => $rawPath) {
            $file = $this->normalizeImage($rawPath, false);
            if ($file === null) {
                continue;
            }
            $entries[] = new ImageSitemapUrl('/governorates/'.$id, [$file]);
            $all[] = $file;
        }

        if ($all !== []) {
            $entries[] = new ImageSitemapUrl('/governorates', array_values(array_unique($all)));
        }

        return $entries;
    }

    /**
     * Syrian visual identity emblem, flag, wallpaper and hub images rendered
     * across `/syid`, `/syid/logo` and `/syid/flag`.
     *
     * @return list<ImageSitemapUrl>
     */
    private function syidImages(): array
    {
        $data = Facts::syid();
        $entries = [];

        $logoImages = [];
        $logoHero = $data['logo']['hero_image'] ?? [];
        foreach ([$logoHero['full_path'] ?? null, $logoHero['path'] ?? null] as $raw) {
            $img = $this->normalizeImage(is_string($raw) ? $raw : null, false);
            if ($img !== null) {
                $logoImages[] = $img;
            }
        }
        foreach ($data['logo']['variants'] ?? [] as $variant) {
            $preview = $this->normalizeImage($variant['preview_path'] ?? null, false);
            if ($preview !== null) {
                $logoImages[] = $preview;
            }
            foreach ($variant['downloads'] ?? [] as $dl) {
                $path = is_string($dl['path'] ?? null) ? $dl['path'] : '';
                if (preg_match('/\.(png|webp|svg)$/i', $path) === 1) {
                    $img = $this->normalizeImage($path, false);
                    if ($img !== null) {
                        $logoImages[] = $img;
                    }
                }
            }
        }
        $logoImages = array_values(array_unique($logoImages));
        if ($logoImages !== []) {
            $entries[] = new ImageSitemapUrl('/syid/logo', $logoImages);
        }

        $flagImages = [];
        $flagHero = $data['flag']['hero_image'] ?? [];
        foreach ([$flagHero['full_path'] ?? null, $flagHero['path'] ?? null] as $raw) {
            $img = $this->normalizeImage(is_string($raw) ? $raw : null, false);
            if ($img !== null) {
                $flagImages[] = $img;
            }
        }
        foreach ($data['flag']['downloads'] ?? [] as $dl) {
            $path = is_string($dl['path'] ?? null) ? $dl['path'] : '';
            if (preg_match('/\.(png|webp|svg)$/i', $path) === 1) {
                $img = $this->normalizeImage($path, false);
                if ($img !== null) {
                    $flagImages[] = $img;
                }
            }
        }
        foreach ($data['flag']['wallpapers'] ?? [] as $wp) {
            $img = $this->normalizeImage($wp['preview_path'] ?? null, false);
            if ($img !== null) {
                $flagImages[] = $img;
            }
        }
        $guideImg = $this->normalizeImage($data['flag']['guide']['preview_path'] ?? null, false);
        if ($guideImg !== null) {
            $flagImages[] = $guideImg;
        }
        $flagImages = array_values(array_unique($flagImages));
        if ($flagImages !== []) {
            $entries[] = new ImageSitemapUrl('/syid/flag', $flagImages);
        }

        $hubImages = $this->normalizeList([
            $logoHero['path'] ?? null,
            '/syid-assets/materials/logo.ai.svg',
            $flagHero['path'] ?? null,
            $data['flag']['guide']['preview_path'] ?? null,
            '/syid-assets/materials/qomra2.webp',
        ], allowBareEntityFilename: false);
        if ($hubImages !== []) {
            $entries[] = new ImageSitemapUrl('/syid', $hubImages);
        }

        return $entries;
    }

    /**
     * Published government official profiles (`/govtcvs/{slug}`).
     *
     * @return list<ImageSitemapUrl>
     */
    private function officialImages(): array
    {
        $entries = [];

        $officials = GovtOfficial::published()
            ->with([
                'officialEntity',
                'candidate',
                'promiseSpeaker.candidate',
                'promiseSpeaker.officialEntity',
            ])
            ->orderBy('slug')
            ->get();

        foreach ($officials as $official) {
            if (! filled($official->slug)) {
                continue;
            }

            $portrait = $this->normalizeImage($official->resolvedPortrait(), allowBareEntityFilename: true);
            if ($portrait === null) {
                continue;
            }

            $entries[] = new ImageSitemapUrl('/govtcvs/'.$official->slug, [$portrait]);
        }

        return $entries;
    }

    /**
     * Minister and sovereign-body leader portraits rendered on `/ministries` and `/ministries/{slug}`.
     *
     * @return list<ImageSitemapUrl>
     */
    private function ministryImages(): array
    {
        $entries = [];

        foreach (app(MinistryDirectoryService::class)->portraitsByPath() as $path => $rawPortraits) {
            $images = $this->normalizeList($rawPortraits, allowBareEntityFilename: true);
            if ($images !== []) {
                $entries[] = new ImageSitemapUrl($path, $images);
            }
        }

        return $entries;
    }

    /**
     * Government apps with a rich guide (`/govapps/{id}`), matching the main sitemap.
     *
     * @return list<ImageSitemapUrl>
     */
    private function govAppDetailImages(): array
    {
        $entries = [];

        $apps = GovApp::query()
            ->where('is_active', true)
            ->whereNotNull('overview_ar')
            ->orderBy('order_column')
            ->get()
            ->filter(fn (GovApp $app): bool => $app->hasRichGuide());

        foreach ($apps as $app) {
            $rawImages = [$app->icon];
            if (is_array($app->images)) {
                array_push($rawImages, ...$app->images);
            }

            $images = $this->normalizeList($rawImages, allowBareEntityFilename: false);
            if ($images === []) {
                continue;
            }

            $entries[] = new ImageSitemapUrl('/govapps/'.$app->id, $images);
        }

        return $entries;
    }

    /**
     * Active government app icons rendered on the `/govapps` directory index.
     *
     * @return list<ImageSitemapUrl>
     */
    private function govAppIndexImages(): array
    {
        $rawIcons = GovApp::query()
            ->where('is_active', true)
            ->orderBy('order_column')
            ->pluck('icon')
            ->all();

        $images = $this->normalizeList($rawIcons, allowBareEntityFilename: false);

        return $images === [] ? [] : [new ImageSitemapUrl('/govapps', $images)];
    }

    /**
     * Published promises (`/promises/{number}`) with speaker and co-speaker portraits.
     *
     * @return list<ImageSitemapUrl>
     */
    private function promiseDetailImages(): array
    {
        $entries = [];

        foreach ($this->publishedPromises() as $promise) {
            $images = $this->normalizeList($this->promiseSpeakerImages($promise), allowBareEntityFilename: true);
            if ($images === []) {
                continue;
            }

            $entries[] = new ImageSitemapUrl('/promises/'.$promise->number, $images);
        }

        return $entries;
    }

    /**
     * Speaker portraits rendered across cards on `/promises`.
     *
     * @return list<ImageSitemapUrl>
     */
    private function promiseIndexImages(): array
    {
        $rawImages = [];

        foreach ($this->publishedPromises() as $promise) {
            array_push($rawImages, ...$this->promiseSpeakerImages($promise));
        }

        $images = $this->normalizeList($rawImages, allowBareEntityFilename: true);

        return $images === [] ? [] : [new ImageSitemapUrl('/promises', $images)];
    }

    /**
     * @return Collection<int, Promise>
     */
    private function publishedPromises()
    {
        return Promise::published()
            ->with([
                'speaker.candidate',
                'speaker.officialEntity',
                'coSpeakerRows.speaker.candidate',
                'coSpeakerRows.speaker.officialEntity',
            ])
            ->orderBy('number')
            ->get();
    }

    /**
     * @return list<?string>
     */
    private function promiseSpeakerImages(Promise $promise): array
    {
        $images = [$promise->speaker?->resolvedImage()];
        foreach ($promise->coSpeakerRows as $coSpeakerRow) {
            $images[] = $coSpeakerRow->speaker?->resolvedImage();
        }

        return $images;
    }

    /**
     * Indexable approved Mishwar place pages with their display-size photo URLs.
     *
     * @return list<ImageSitemapUrl>
     */
    private function placeImages(): array
    {
        $entries = [];
        $base = rtrim((string) config('seo.base_url'), '/');

        $places = Place::query()
            ->where('status', 'approved')
            ->with('photos')
            ->orderBy('id')
            ->get(['id', 'name', 'description', 'status']);

        foreach ($places as $place) {
            if (! PlaceIndexability::isIndexable($place)) {
                continue;
            }

            $rawImages = [];
            foreach ($place->photos as $photo) {
                $url = $this->normalizeImage($photo->display_url, allowBareEntityFilename: false);
                if ($url === null) {
                    continue;
                }
                if (str_starts_with($url, '/')) {
                    $url = $base.$url;
                }
                $rawImages[] = $url;
            }

            $images = array_values(array_unique($rawImages));
            if ($images === []) {
                continue;
            }

            $entries[] = new ImageSitemapUrl($place->publicPath(), $images);
        }

        return $entries;
    }

    /**
     * Approved recipes that have a photograph (`/recipes/{slug}`).
     *
     * @return list<ImageSitemapUrl>
     */
    private function recipeImages(): array
    {
        $entries = [];
        $base = rtrim((string) config('seo.base_url'), '/');

        $recipes = Recipe::approved()
            ->whereNotNull('image_path')
            ->where('image_path', '!=', '')
            ->orderBy('id')
            ->get(['id', 'slug', 'image_path']);

        foreach ($recipes as $recipe) {
            $url = $this->normalizeImage($recipe->image_url, allowBareEntityFilename: false);
            if ($url === null) {
                continue;
            }
            if (str_starts_with($url, '/')) {
                $url = $base.$url;
            }

            $entries[] = new ImageSitemapUrl($recipe->publicPath(), [$url]);
        }

        return $entries;
    }

    /**
     * Active official directory entity logos/portraits rendered on `/syofficial`.
     *
     * @return list<ImageSitemapUrl>
     */
    private function syOfficialImages(): array
    {
        $rawImages = OfficialEntity::query()
            ->where('is_active', true)
            ->whereHas('category', fn ($q) => $q->where('is_active', true))
            ->orderBy('order_column')
            ->pluck('image')
            ->all();

        $images = $this->normalizeList($rawImages, allowBareEntityFilename: true);

        return $images === [] ? [] : [new ImageSitemapUrl('/syofficial', $images)];
    }

    /**
     * @param  array<int, mixed>  $rawImages
     * @return list<string>
     */
    private function normalizeList(array $rawImages, bool $allowBareEntityFilename): array
    {
        $normalized = [];

        foreach ($rawImages as $raw) {
            if (! is_string($raw)) {
                continue;
            }

            $image = $this->normalizeImage($raw, $allowBareEntityFilename);
            if ($image !== null) {
                $normalized[] = $image;
            }
        }

        return array_values(array_unique($normalized));
    }

    private function normalizeImage(?string $raw, bool $allowBareEntityFilename): ?string
    {
        $trimmed = trim((string) $raw);
        if ($trimmed === '') {
            return null;
        }

        if (preg_match('/^(data|blob|javascript):/i', $trimmed) === 1) {
            return null;
        }

        $pathOnly = (string) (parse_url($trimmed, PHP_URL_PATH) ?? $trimmed);
        $basename = strtolower(basename($pathOnly));
        if ($basename === '' || str_starts_with($basename, 'placeholder')) {
            return null;
        }

        if (str_starts_with($trimmed, '//')) {
            return 'https:'.$trimmed;
        }

        if (preg_match('#^https?://#i', $trimmed) === 1) {
            return $trimmed;
        }

        if (str_starts_with($trimmed, '/')) {
            return $trimmed;
        }

        if ($allowBareEntityFilename) {
            return $this->mediaBase().'/'.SyOfficialDirectoryService::IMAGE_DIR.'/'.rawurlencode(basename($trimmed));
        }

        return '/'.ltrim($trimmed, '/');
    }

    private function mediaBase(): string
    {
        $r2Url = config('filesystems.disks.r2.url') ?: Facts::media()['public_base'];

        return rtrim((string) $r2Url, '/');
    }
}
