<?php

namespace App\Services\Compass;

use App\Exceptions\ActionNotAllowed;
use App\Models\CompassFigure;
use App\Models\CompassPersona;
use App\Support\Auth\Actor;
use App\Support\Compass\CompassStats;
use App\Support\MediaStore;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Every write to the Compass rosters, whichever caller makes it: the admin
 * pages (HTTP) or the MCP tools. Each write checks the actor's capability
 * through CompassPolicy first.
 *
 * Callers validate their own input; the attributes reaching here are already
 * checked.
 */
final class CompassEditor
{
    /** A portrait path the app itself writes: under `compass/` or `images/compass/`, no `..`. */
    public const IMAGE_PATH_PATTERN = '/^(?:compass|images\/compass)\/(?!.*\.\.)[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/';

    public function __construct(private readonly CompassPolicy $policy) {}

    /**
     * Positions on every axis, each rounded to four places, or null where
     * the figure takes no position.
     *
     * @param  array<string, mixed>  $input
     * @return array<string, float|null>
     */
    public static function positions(array $input): array
    {
        $positions = [];
        foreach (CompassStats::AXIS_IDS as $axis) {
            $value = $input[$axis] ?? null;
            $positions[$axis] = ($value === '' || $value === null) ? null : round((float) $value, 4);
        }

        return $positions;
    }

    // ── Figures ────────────────────────────────────────────────────────

    /**
     * A figure, with the defaults every caller has always used: neutral
     * alignment, disabled, and last in the order.
     *
     * @param  array<string, mixed>  $attributes  `name`, `category`, `positions` (see positions()), and optionally the rest
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function createFigure(Actor $actor, array $attributes): CompassFigure
    {
        $this->policy->authorize($actor, CompassPolicy::FIGURES);

        return CompassFigure::create([
            'name' => $attributes['name'],
            'category' => $attributes['category'],
            'align' => $attributes['align'] ?? 'neutral',
            'positions' => $attributes['positions'],
            'image_url' => $attributes['image_url'] ?? null,
            'image_path' => $attributes['image_path'] ?? null,
            'enabled' => (bool) ($attributes['enabled'] ?? false),
            'sort_order' => (int) ($attributes['sort_order'] ?? ((int) CompassFigure::max('sort_order')) + 1),
        ])->fresh();
    }

    /**
     * @param  array<string, mixed>  $changes
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function updateFigure(Actor $actor, CompassFigure $figure, array $changes): CompassFigure
    {
        $this->policy->authorize($actor, CompassPolicy::FIGURES);

        $figure->update($changes);

        return $figure->fresh();
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function toggleFigure(Actor $actor, CompassFigure $figure): CompassFigure
    {
        $this->policy->authorize($actor, CompassPolicy::FIGURES);

        $figure->update(['enabled' => ! $figure->enabled]);

        return $figure;
    }

    /**
     * Delete a figure and, best effort, its uploaded portrait: only a path the
     * app itself writes, and only when no other figure still uses it, so a
     * tampered or shared value never deletes an unrelated object.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function deleteFigure(Actor $actor, CompassFigure $figure): void
    {
        $this->policy->authorize($actor, CompassPolicy::FIGURES);

        $imagePath = $figure->image_path;
        $figure->delete();

        if (! is_string($imagePath)
            || preg_match(self::IMAGE_PATH_PATTERN, $imagePath) !== 1
            || CompassFigure::where('image_path', $imagePath)->exists()) {
            return;
        }

        try {
            $disk = str_starts_with($imagePath, 'images/compass/')
                ? 'public'
                : ($this->usesR2() ? 'r2' : 'public');
            MediaStore::delete($disk, $imagePath);
        } catch (\Throwable $e) {
            report($e);
        }
    }

    /**
     * Store a figure portrait: on R2 when it is configured, otherwise on the
     * public disk so the manager still works in local development.
     *
     * @return array{path: string, url: string}
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function storeFigureImage(Actor $actor, UploadedFile $file): array
    {
        $this->policy->authorize($actor, CompassPolicy::FIGURES);

        // The extension comes from the content, never from the client's file name:
        // the media store sets the Content-Type from the key, and an image stored
        // as `.html` would be served as a page.
        $base = Str::slug(pathinfo($file->getClientOriginalName(), PATHINFO_FILENAME)) ?: 'figure';
        $filename = $base.'-'.Str::random(8).'.'.$file->extension();

        if ($this->usesR2()) {
            $path = 'compass/figures/'.$filename;
            $disk = Storage::disk('r2');
            $disk->putFileAs('compass/figures', $file, $filename, 'public');

            return ['path' => $path, 'url' => $disk->url($path)];
        }

        $rel = 'images/compass/figures/'.$filename;
        Storage::disk('public')->putFileAs('images/compass/figures', $file, $filename);

        return ['path' => $rel, 'url' => '/storage/'.$rel];
    }

    // ── Personas ───────────────────────────────────────────────────────

    /**
     * A persona, with a slug made unique from its name. The slug is written
     * onto stored results, so it never changes afterwards (see updatePersona).
     *
     * @param  array<string, mixed>  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function createPersona(Actor $actor, array $attributes): CompassPersona
    {
        $this->policy->authorize($actor, CompassPolicy::PERSONAS);

        return CompassPersona::create([
            'slug' => $this->uniqueSlug((string) $attributes['name']),
            ...$attributes,
        ])->fresh();
    }

    /**
     * @param  array<string, mixed>  $changes  never `slug`: it is written onto stored results
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function updatePersona(Actor $actor, CompassPersona $persona, array $changes): CompassPersona
    {
        $this->policy->authorize($actor, CompassPolicy::PERSONAS);

        unset($changes['slug']);
        $persona->update($changes);

        return $persona->fresh();
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function togglePersona(Actor $actor, CompassPersona $persona): CompassPersona
    {
        $this->policy->authorize($actor, CompassPolicy::PERSONAS);

        $persona->update(['enabled' => ! $persona->enabled]);

        return $persona;
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function deletePersona(Actor $actor, CompassPersona $persona): void
    {
        $this->policy->authorize($actor, CompassPolicy::PERSONAS);

        $persona->delete();
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name) ?: 'persona';
        $slug = $base;
        $i = 2;
        while (CompassPersona::where('slug', $slug)->exists()) {
            $slug = $base.'-'.$i++;
        }

        return $slug;
    }

    private function usesR2(): bool
    {
        return config('filesystems.media_disk', 'public') === 'r2'
            && ! empty(config('filesystems.disks.r2.bucket'));
    }
}
