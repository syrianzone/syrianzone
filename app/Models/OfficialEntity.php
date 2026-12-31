<?php

namespace App\Models;

use App\Casts\AsJsonMap;
use App\Models\Concerns\FoldsSearchColumns;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property array<string, string>|null $socials the entity's links, keyed by platform (facebook, x, telegram, website, ...)
 */
class OfficialEntity extends Model
{
    use FoldsSearchColumns, HasFactory;

    protected $table = 'official_entities';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'category_id',
        'governorate_id',
        'name',
        'name_ar',
        'description',
        'description_ar',
        'image',
        'socials',
        'order_column',
        'is_active',
    ];

    protected $casts = [
        'socials' => AsJsonMap::class,
        'is_active' => 'boolean',
        'order_column' => 'integer',
    ];

    public function category(): BelongsTo
    {
        return $this->belongsTo(OfficialCategory::class, 'category_id', 'id');
    }

    /**
     * @return HasMany<PhonebookEntry, $this>
     */
    public function phonebookEntries(): HasMany
    {
        return $this->hasMany(PhonebookEntry::class, 'official_entity_id', 'id');
    }
}
