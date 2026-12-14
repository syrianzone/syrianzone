<?php

namespace App\Services\Abroad;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Directories\DirectoryActionException;
use App\Models\AbroadCountry;
use App\Models\AbroadResource;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * Transport-free admin mutations and filtered reads for the Syrians-abroad
 * directory. Shared by AbroadAdminController and the Abroad MCP tools.
 */
final class AbroadService
{
    /**
     * @return Collection<int, AbroadCountry>
     */
    public function countries(): Collection
    {
        return AbroadCountry::query()->ordered()->get();
    }

    /**
     * @return Collection<int, AbroadResource>
     */
    public function listResources(
        ?string $country = null,
        ?string $kind = null,
        ?string $linkStatus = null,
        ?bool $isActive = null,
        ?string $q = null,
    ): Collection {
        $query = AbroadResource::query()
            ->with(['country:id,slug,name_ar', 'officialEntity:id,socials,is_active'])
            ->ordered();

        if ($country === 'global') {
            $query->whereNull('abroad_country_id');
        } elseif ($country !== null && $country !== '') {
            $countryRow = AbroadCountry::query()->where('slug', $country)->first(['id']);
            if (! $countryRow) {
                return collect();
            }
            $query->where('abroad_country_id', $countryRow->id);
        }

        if ($kind !== null && $kind !== '') {
            $query->where('kind', $kind);
        }

        if ($linkStatus === 'unchecked') {
            $query->whereNull('link_status');
        } elseif ($linkStatus !== null && $linkStatus !== '') {
            $query->where('link_status', $linkStatus);
        }

        if ($isActive !== null) {
            $query->where('is_active', $isActive);
        }

        $rows = $query->get();

        $needle = trim((string) $q);
        if ($needle !== '') {
            $folded = ArabicSearch::fold($needle);
            $rows = $rows->filter(function (AbroadResource $r) use ($folded): bool {
                $haystack = ArabicSearch::fold(implode(' ', array_filter([
                    $r->slug,
                    $r->name_ar,
                    $r->name_original,
                    $r->publisher,
                    $r->description_ar,
                    $r->country?->name_ar,
                    $r->country?->slug,
                ])));

                return str_contains($haystack, $folded);
            })->values();
        }

        return $rows;
    }

    /**
     * Create a new host country in the Syrians-abroad directory.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws DirectoryActionException
     */
    public function createCountry(Actor $actor, array $data): AbroadCountry
    {
        $this->authorize($actor, PermissionCatalogue::ABROAD_CREATE);

        $slug = strtolower(trim((string) $data['slug']));
        $iso2 = strtoupper(trim((string) $data['iso2']));

        if (AbroadCountry::query()->where('slug', $slug)->exists()) {
            throw DirectoryActionException::idTaken("يوجد بلد بنفس المعرّف ({$slug}) مسبقاً.");
        }

        if (AbroadCountry::query()->where('iso2', $iso2)->exists()) {
            throw DirectoryActionException::idTaken("يوجد بلد بنفس رمز الدولة ({$iso2}) مسبقاً.");
        }

        $nextOrder = isset($data['sort_order'])
            ? (int) $data['sort_order']
            : ((int) AbroadCountry::query()->max('sort_order') + 1);

        try {
            $country = AbroadCountry::create([
                'slug' => $slug,
                'iso2' => $iso2,
                'name_ar' => trim((string) $data['name_ar']),
                'name_en' => trim((string) $data['name_en']),
                'sort_order' => $nextOrder,
                'is_active' => array_key_exists('is_active', $data) ? (bool) $data['is_active'] : true,
            ]);
        } catch (UniqueConstraintViolationException) {
            throw DirectoryActionException::idTaken("يوجد بلد بنفس المعرّف ({$slug}) أو رمز الدولة ({$iso2}) مسبقاً.");
        }

        AbroadDirectory::forgetCache();

        return $country;
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws DirectoryActionException
     */
    public function createResource(Actor $actor, array $data): AbroadResource
    {
        $this->authorize($actor, PermissionCatalogue::ABROAD_CREATE);

        $countryId = $this->resolveCountryId($data['country'] ?? null);

        $slug = trim((string) ($data['slug'] ?? ''));
        if ($slug === '') {
            $base = trim((string) ($data['name_original'] ?? '')) ?: trim((string) ($data['name_ar'] ?? ''));
            $prefix = isset($data['country']) && $data['country'] !== 'global' && $data['country'] !== ''
                ? $data['country'].'-'
                : 'global-';
            $slug = rtrim(substr(Str::slug($prefix.$base), 0, 96), '-');
        }

        if ($slug === '') {
            throw DirectoryActionException::idRequired('يرجى تحديد معرّف (slug) صالح للمصدر بأحرف لاتينية وشرطات.');
        }

        if (AbroadResource::query()->where('slug', $slug)->exists()) {
            throw DirectoryActionException::idTaken("يوجد مصدر بنفس المعرّف ({$slug}) مسبقاً.");
        }

        $nextOrder = isset($data['sort_order'])
            ? (int) $data['sort_order']
            : ((int) AbroadResource::query()->max('sort_order') + 10);

        $url = trim((string) $data['url']);
        $sourceUrl = isset($data['source_url']) && trim((string) $data['source_url']) !== ''
            ? trim((string) $data['source_url'])
            : $url;

        $resource = AbroadResource::create([
            'slug' => $slug,
            'abroad_country_id' => $countryId,
            'official_entity_id' => $this->nullableTrim($data['official_entity_id'] ?? null),
            'kind' => (string) $data['kind'],
            'name_ar' => trim((string) $data['name_ar']),
            'name_original' => $this->nullableTrim($data['name_original'] ?? null),
            'name_original_lang' => $this->nullableTrim($data['name_original_lang'] ?? null),
            'publisher' => $this->nullableTrim($data['publisher'] ?? null),
            'url' => $url,
            'languages' => array_values(array_unique(array_map('strval', $data['languages']))),
            'topics' => array_values(array_unique(array_map('strval', $data['topics']))),
            'description_ar' => trim((string) $data['description_ar']),
            'channels' => $this->normalizeChannels($data['channels'] ?? []),
            'internal_path' => $this->nullableTrim($data['internal_path'] ?? null),
            'sensitive' => (bool) ($data['sensitive'] ?? false),
            'source_url' => $sourceUrl,
            'verified_at' => $data['verified_at'] ?? now()->toDateString(),
            'verified_via' => $data['verified_via'] ?? 'browser',
            'sort_order' => $nextOrder,
            'is_active' => array_key_exists('is_active', $data) ? (bool) $data['is_active'] : true,
        ]);

        AbroadDirectory::forgetCache();

        return $resource->fresh(['country:id,slug,name_ar', 'officialEntity:id,socials,is_active']) ?? $resource;
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws DirectoryActionException
     */
    public function updateResource(Actor $actor, string $slug, array $data): AbroadResource
    {
        $this->authorize($actor, PermissionCatalogue::ABROAD_EDIT);

        $resource = $this->findResourceOrFail($slug);

        $updates = [];

        if (array_key_exists('country', $data)) {
            $updates['abroad_country_id'] = $this->resolveCountryId($data['country']);
        }
        if (array_key_exists('official_entity_id', $data)) {
            $updates['official_entity_id'] = $this->nullableTrim($data['official_entity_id']);
        }
        if (array_key_exists('kind', $data)) {
            $updates['kind'] = (string) $data['kind'];
        }
        if (array_key_exists('name_ar', $data)) {
            $updates['name_ar'] = trim((string) $data['name_ar']);
        }
        if (array_key_exists('name_original', $data)) {
            $updates['name_original'] = $this->nullableTrim($data['name_original']);
        }
        if (array_key_exists('name_original_lang', $data)) {
            $updates['name_original_lang'] = $this->nullableTrim($data['name_original_lang']);
        }
        if (array_key_exists('publisher', $data)) {
            $updates['publisher'] = $this->nullableTrim($data['publisher']);
        }
        if (array_key_exists('url', $data)) {
            $updates['url'] = trim((string) $data['url']);
        }
        if (array_key_exists('languages', $data)) {
            $updates['languages'] = array_values(array_unique(array_map('strval', $data['languages'])));
        }
        if (array_key_exists('topics', $data)) {
            $updates['topics'] = array_values(array_unique(array_map('strval', $data['topics'])));
        }
        if (array_key_exists('description_ar', $data)) {
            $updates['description_ar'] = trim((string) $data['description_ar']);
        }
        if (array_key_exists('channels', $data)) {
            $updates['channels'] = $this->normalizeChannels($data['channels'] ?? []);
        }
        if (array_key_exists('internal_path', $data)) {
            $updates['internal_path'] = $this->nullableTrim($data['internal_path']);
        }
        if (array_key_exists('sensitive', $data)) {
            $updates['sensitive'] = (bool) $data['sensitive'];
        }
        if (array_key_exists('source_url', $data)) {
            $sourceUrl = $this->nullableTrim($data['source_url']);
            $updates['source_url'] = $sourceUrl ?? ($updates['url'] ?? $resource->url);
        }
        if (array_key_exists('verified_at', $data) && $data['verified_at'] !== null) {
            $updates['verified_at'] = $data['verified_at'];
        }
        if (array_key_exists('verified_via', $data) && $data['verified_via'] !== null) {
            $updates['verified_via'] = (string) $data['verified_via'];
        }
        if (array_key_exists('sort_order', $data)) {
            $updates['sort_order'] = (int) $data['sort_order'];
        }
        if (array_key_exists('is_active', $data)) {
            $nextActive = (bool) $data['is_active'];
            if ($nextActive !== (bool) $resource->is_active) {
                $this->authorize($actor, PermissionCatalogue::ABROAD_TOGGLE);
            }
            $updates['is_active'] = $nextActive;
        }

        if ($updates !== []) {
            $resource->update($updates);
            AbroadDirectory::forgetCache();
        }

        return $resource->fresh(['country:id,slug,name_ar', 'officialEntity:id,socials,is_active']) ?? $resource;
    }

    /**
     * Show or hide a resource. Pass null to flip the current visibility.
     *
     * @throws ActionNotAllowed<403>
     * @throws DirectoryActionException
     */
    public function setActive(Actor $actor, string $slug, ?bool $isActive = null): AbroadResource
    {
        $this->authorize($actor, PermissionCatalogue::ABROAD_TOGGLE);

        $resource = $this->findResourceOrFail($slug);
        $next = $isActive ?? ! $resource->is_active;

        $resource->update(['is_active' => $next]);
        AbroadDirectory::forgetCache();

        return $resource->fresh(['country:id,slug,name_ar', 'officialEntity:id,socials,is_active']) ?? $resource;
    }

    private function authorize(Actor $actor, string $capability): void
    {
        if (! $actor->can($capability)) {
            throw ActionNotAllowed::missing($capability);
        }
    }

    private function findResourceOrFail(string $slug): AbroadResource
    {
        $resource = AbroadResource::query()
            ->with(['country:id,slug,name_ar', 'officialEntity:id,socials,is_active'])
            ->where('slug', $slug)
            ->first();

        if (! $resource) {
            throw DirectoryActionException::notFound("المصدر المطلوب ({$slug}) غير موجود.");
        }

        return $resource;
    }

    private function resolveCountryId(?string $countrySlug): ?int
    {
        $slug = trim((string) $countrySlug);
        if ($slug === '' || $slug === 'global') {
            return null;
        }

        $country = AbroadCountry::query()->where('slug', $slug)->first(['id']);
        if (! $country) {
            throw DirectoryActionException::notFound("البلد المطلوب ({$slug}) غير موجود في الدليل.");
        }

        return $country->id;
    }

    private function nullableTrim(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }
        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }

    /**
     * @param  array<int, mixed>  $raw
     * @return list<array{platform: string, url: string}>
     */
    private function normalizeChannels(array $raw): array
    {
        $clean = [];
        foreach ($raw as $item) {
            if (! is_array($item)) {
                continue;
            }
            $platform = trim((string) ($item['platform'] ?? ''));
            $url = trim((string) ($item['url'] ?? ''));
            if ($platform !== '' && $url !== '') {
                $clean[] = ['platform' => $platform, 'url' => $url];
            }
        }

        return $clean;
    }
}
