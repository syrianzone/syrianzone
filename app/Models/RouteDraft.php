<?php

namespace App\Models;

use App\Support\ApiDocs\FreeFormJson;
use App\Support\JsonMap;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A contributed route, or an edit to a live one, waiting for review.
 *
 * @property array{type: string, features: list<array{type?: string, geometry: array{type: string, coordinates: list<float>|list<list<float>>|list<list<list<float>>>}, properties?: FreeFormJson|null}>} $geojson a GeoJSON FeatureCollection: one line and its stops. Each geometry is validated on write (TransitRules::routeGeoJson); `properties` is what the studio or an import attached (`nameAr`, `colorIndex`, …), free-form by GeoJSON's design, or null as GeoJSON allows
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

    /**
     * Serialized as stored, except each feature's `properties`: PHP stores the
     * studio's empty `{}` as `[]`, so it goes out through JsonMap to stay a
     * JSON object. Only the JSON view changes; code reading `geojson` still
     * gets arrays.
     *
     * @return array<string, mixed>
     */
    public function attributesToArray(): array
    {
        $attributes = parent::attributesToArray();

        if (is_array($attributes['geojson']['features'] ?? null)) {
            foreach ($attributes['geojson']['features'] as $i => $feature) {
                if (is_array($feature) && is_array($feature['properties'] ?? null)) {
                    $attributes['geojson']['features'][$i]['properties'] = JsonMap::of($feature['properties']);
                }
            }
        }

        return $attributes;
    }
}
