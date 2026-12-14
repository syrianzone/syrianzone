<?php

namespace App\Models;

use App\Models\Concerns\FoldsSearchColumns;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PhonebookEntry extends Model
{
    use FoldsSearchColumns, HasFactory;

    protected $table = 'phonebook_entries';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'category_id',
        'governorate_id',
        'official_entity_id',
        'name_ar',
        'name_en',
        'number',
        'is_whatsapp',
        'source_url',
        'order_column',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'is_whatsapp' => 'boolean',
            'order_column' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(PhonebookCategory::class, 'category_id', 'id');
    }

    /**
     * @return BelongsTo<OfficialEntity, $this>
     */
    public function officialEntity(): BelongsTo
    {
        return $this->belongsTo(OfficialEntity::class, 'official_entity_id', 'id');
    }
}
