<?php

namespace App\Models;

use App\Support\Governorates;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Cache;

class HouseMember2026 extends Model
{
    /**
     * The public roster payload. The model owns the rows, so it owns the key
     * and the one way to drop it.
     */
    public const CACHE_KEY = 'house:members_2026_v1';

    protected $table = 'house_members_2026';

    protected $fillable = [
        'name_ar', 'governorate_ar', 'governorate_id', 'govt_official_id', 'district', 'town', 'gender',
        'birth_year', 'age', 'selection_method', 'category',
        'status', 'member_number', 'management_position',
        'facebook_url', 'twitter_url',
    ];

    protected static function booted(): void
    {
        static::saving(function (self $member): void {
            $govId = is_string($member->governorate_id) ? trim($member->governorate_id) : '';
            $govAr = is_string($member->governorate_ar) ? trim($member->governorate_ar) : '';

            if ($member->isDirty('governorate_id')) {
                if ($govId !== '') {
                    $member->governorate_id = $govId;

                    return;
                }

                $member->governorate_id = $govAr !== '' ? Governorates::fromArabic($govAr) : null;

                return;
            }

            if ($member->isDirty('governorate_ar')) {
                $member->governorate_id = $govAr !== '' ? Governorates::fromArabic($govAr) : null;

                return;
            }

            if ($govId === '') {
                $member->governorate_id = $govAr !== '' ? Governorates::fromArabic($govAr) : null;
            } else {
                $member->governorate_id = $govId;
            }
        });
    }

    public function govtOfficial(): BelongsTo
    {
        return $this->belongsTo(GovtOfficial::class, 'govt_official_id');
    }

    public static function forgetRosterCache(): void
    {
        Cache::forget(self::CACHE_KEY);
    }
}
