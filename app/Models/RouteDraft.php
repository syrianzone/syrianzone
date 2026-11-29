<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A contributed route, or an edit to a live one, waiting for review.
 *
 * @property array{type: string, features: list<array<string, mixed>>} $geojson a GeoJSON FeatureCollection: one line and its stops
 */
class RouteDraft extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'route_id',
        'city_id',
        'name_ar',
        'name_en',
        'price',
        'color_index',
        'notes',
        'geojson',
        'status',
        'rejection_reason',
    ];

    protected $casts = [
        'geojson' => 'array',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function city(): BelongsTo
    {
        return $this->belongsTo(City::class);
    }

    public function linkedRoute(): BelongsTo
    {
        return $this->belongsTo(Route::class, 'route_id');
    }
}
