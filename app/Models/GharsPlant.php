<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One plant of the Ghars guide (`/ghars`). `record` is the published record
 * (null until first published), `draft` an edit awaiting publication; both
 * share the shape of a plant in resources/data/ghars.json.
 *
 * @property int $id
 * @property string $slug
 * @property int $position
 * @property array<string, mixed>|null $record
 * @property array<string, mixed>|null $draft
 * @property bool $is_hidden
 * @property int $version
 */
class GharsPlant extends Model
{
    protected $table = 'ghars_plants';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'record' => 'array',
            'draft' => 'array',
            'is_hidden' => 'boolean',
            'position' => 'integer',
            'version' => 'integer',
            'draft_updated_at' => 'datetime',
            'published_at' => 'datetime',
        ];
    }

    /** Shown on the public pages: published and not hidden. */
    public function isPublic(): bool
    {
        return $this->record !== null && ! $this->is_hidden;
    }

    public function draftAuthor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'draft_updated_by');
    }

    public function publisher(): BelongsTo
    {
        return $this->belongsTo(User::class, 'published_by');
    }
}
