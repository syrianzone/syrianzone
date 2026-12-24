<?php

namespace App\Services\Martyrs;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Directories\DirectoryActionException;
use App\Models\DirectorySuggestion;
use App\Models\Martyr;
use App\Services\Edge\CloudflareEdgePurge;
use App\Support\Auth\Actor;
use App\Support\Facts;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The martyrs memorial (/martyrs). The curated records are in
 * resources/data/martyrs.json and change by pull request; the entries visitors
 * add are rows of `martyrs`, written when an editor accepts the suggestion.
 */
final class MartyrService
{
    /**
     * The visitors' entries on the public page, oldest first.
     *
     * @return list<array{slug: string, name: string, role: string|null, governorate: string|null, died_on: string|null, bio: string|null, source_url: string|null}>
     */
    public function published(): array
    {
        return array_values(Martyr::active()->orderBy('id')->get()->map(fn (Martyr $martyr): array => [
            'slug' => $martyr->slug,
            'name' => $martyr->name,
            'role' => $martyr->role,
            'governorate' => $martyr->governorate,
            'died_on' => $martyr->died_on,
            'bio' => $martyr->bio,
            'source_url' => $martyr->source_url,
        ])->all());
    }

    /** @return Collection<int, Martyr> */
    public function all(): Collection
    {
        return Martyr::query()->orderByDesc('id')->get();
    }

    /**
     * @return array{slug: string, name: string, role: string|null, governorate: string|null, died_on: string|null, bio: string|null, source_url: string|null, is_active: bool}
     */
    public function present(Martyr $martyr): array
    {
        return [
            'slug' => $martyr->slug,
            'name' => $martyr->name,
            'role' => $martyr->role,
            'governorate' => $martyr->governorate,
            'died_on' => $martyr->died_on,
            'bio' => $martyr->bio,
            'source_url' => $martyr->source_url,
            'is_active' => $martyr->is_active,
        ];
    }

    /** The name behind a slug on the public page, curated or added by a visitor. */
    public function nameOf(string $slug): ?string
    {
        $curated = Facts::json('martyrs');
        foreach ([...$curated['leaders'], ...$curated['register']] as $martyr) {
            if ($martyr['slug'] === $slug) {
                return $martyr['name'];
            }
        }

        return Martyr::active()->where('slug', $slug)->value('name');
    }

    /** Publishes the person an accepted suggestion adds. Runs inside the review's transaction. */
    public function publishSuggestion(DirectorySuggestion $suggestion): Martyr
    {
        $payload = $suggestion->payload ?? [];

        $martyr = Martyr::firstOrCreate(['suggestion_id' => $suggestion->id], [
            'slug' => 'added-'.Str::lower(Str::random(10)),
            'name' => $suggestion->title,
            'role' => $payload['role'] ?? null,
            'governorate' => $payload['governorate'] ?? null,
            'died_on' => $payload['died_on'] ?? null,
            'bio' => $payload['bio'] ?? null,
            'source_url' => $suggestion->source_url,
            'is_active' => true,
        ]);
        $this->purge();

        return $martyr;
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws DirectoryActionException
     */
    public function update(Actor $actor, string $slug, array $data): Martyr
    {
        if (! $actor->can(PermissionCatalogue::MARTYRS_EDIT)) {
            throw ActionNotAllowed::missing(PermissionCatalogue::MARTYRS_EDIT);
        }

        $martyr = Martyr::query()->where('slug', $slug)->first()
            ?? throw DirectoryActionException::notFound($slug, 'Martyr');
        $martyr->update($data);
        $this->purge();

        return $martyr;
    }

    private function purge(): void
    {
        DB::afterCommit(fn () => CloudflareEdgePurge::purgePaths(['/martyrs']));
    }
}
