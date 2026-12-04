<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WasfatnaUserMap extends Model
{
    protected $table = 'wasfatna_user_maps';

    protected $fillable = [
        'legacy_user_id',
        'user_id',
        'matched_by',
    ];

    protected function casts(): array
    {
        return [
            'legacy_user_id' => 'integer',
            'user_id' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class)->withTrashed();
    }
}
