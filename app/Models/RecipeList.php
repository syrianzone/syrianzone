<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class RecipeList extends Model
{
    use HasFactory;

    public const STATUS_DRAFT = 'draft';

    public const STATUS_REVIEW = 'review';

    public const STATUS_APPROVED = 'approved';

    public const STATUS_REJECTED = 'rejected';

    /** @var list<string> */
    public const STATUSES = [
        self::STATUS_DRAFT,
        self::STATUS_REVIEW,
        self::STATUS_APPROVED,
        self::STATUS_REJECTED,
    ];

    protected $table = 'recipe_lists';

    protected $fillable = [
        'user_id',
        'name',
        'slug',
        'description',
        'cover_image',
        'is_default',
        'is_public',
        'status',
        'legacy_id',
    ];

    protected function casts(): array
    {
        return [
            'is_default' => 'boolean',
            'is_public' => 'boolean',
        ];
    }

    public function getCoverImageUrlAttribute(): ?string
    {
        return Recipe::resolveImageUrl($this->cover_image);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class)->withTrashed();
    }

    /**
     * @return BelongsToMany<Recipe, $this>
     */
    public function recipes(): BelongsToMany
    {
        return $this->belongsToMany(Recipe::class, 'recipe_list_items', 'recipe_list_id', 'recipe_id')
            ->using(RecipeListItem::class)
            ->withPivot(['sort_order'])
            ->withTimestamps()
            ->orderByPivot('sort_order');
    }

    /**
     * @return HasMany<RecipeReport, $this>
     */
    public function reports(): HasMany
    {
        return $this->hasMany(RecipeReport::class, 'reportable_id')
            ->where('reportable_type', RecipeReport::TARGET_LIST);
    }

    /**
     * @param  Builder<RecipeList>  $query
     * @return Builder<RecipeList>
     */
    public function scopePublicVisible(Builder $query): Builder
    {
        return $query->where('is_public', true)->where('status', self::STATUS_APPROVED);
    }

    /**
     * @param  Builder<RecipeList>  $query
     * @return Builder<RecipeList>
     */
    public function scopeInReview(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_REVIEW);
    }
}
