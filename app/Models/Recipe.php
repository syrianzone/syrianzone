<?php

namespace App\Models;

use App\Models\Concerns\FoldsSearchColumns;
use App\Services\Account\AccountDeletion;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class Recipe extends Model
{
    use FoldsSearchColumns, HasFactory;

    public const STATUS_DRAFT = 'draft';

    public const STATUS_PENDING = 'pending';

    public const STATUS_APPROVED = 'approved';

    public const STATUS_REJECTED = 'rejected';

    public const STATUS_UNPUBLISHED = 'unpublished';

    /** @var list<string> */
    public const STATUSES = [
        self::STATUS_DRAFT,
        self::STATUS_PENDING,
        self::STATUS_APPROVED,
        self::STATUS_REJECTED,
        self::STATUS_UNPUBLISHED,
    ];

    /** @var list<string> */
    public const DIFFICULTIES = [
        'سهلة جداً',
        'سهلة',
        'متوسطة',
        'صعبة',
        'صعبة جداً',
    ];

    protected $table = 'recipes';

    protected $fillable = [
        'name',
        'description',
        'slug',
        'image_path',
        'image_thumb_path',
        'legacy_image_path',
        'time_needed',
        'servings',
        'recipe_city_id',
        'user_id',
        'anonymous_author_id',
        'is_anonymous',
        'steps',
        'difficulty',
        'status',
        'rejection_reason',
        'approved_by',
        'approved_at',
        'needs_reapproval',
        'legacy_id',
    ];

    protected function casts(): array
    {
        return [
            'time_needed' => 'array',
            'steps' => 'array',
            'is_anonymous' => 'boolean',
            'approved_at' => 'datetime',
            'needs_reapproval' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Recipe $recipe): void {
            if (empty($recipe->slug)) {
                $base = Str::slug($recipe->name);
                $recipe->slug = ($base !== '' ? $base : 'recipe').'-'.Str::random(6);
            }
        });
    }

    public static function mediaDisk(): string
    {
        $disk = (string) config('filesystems.media_disk', 'public');

        if ($disk === 'r2' && empty(config('filesystems.disks.r2.bucket'))) {
            return 'public';
        }

        return config("filesystems.disks.{$disk}") ? $disk : 'public';
    }

    public static function resolveImageUrl(?string $path): ?string
    {
        if (! $path) {
            return null;
        }

        if (str_starts_with($path, 'http://') || str_starts_with($path, 'https://') || str_starts_with($path, '/')) {
            return $path;
        }

        $relative = ltrim($path, '/');

        if (self::mediaDisk() === 'r2') {
            $r2Url = rtrim((string) config('filesystems.disks.r2.url', ''), '/');

            return $r2Url !== '' ? "{$r2Url}/{$relative}" : Storage::disk('r2')->url($relative);
        }

        return '/storage/'.$relative;
    }

    public function getImageUrlAttribute(): ?string
    {
        return self::resolveImageUrl($this->image_path);
    }

    public function getImageThumbUrlAttribute(): ?string
    {
        return self::resolveImageUrl($this->image_thumb_path ?? $this->image_path);
    }

    public function publicPath(): string
    {
        return '/recipes/'.$this->slug;
    }

    public function authorName(): string
    {
        if ($this->is_anonymous && $this->anonymousAuthor) {
            return $this->anonymousAuthor->name;
        }

        if ($this->user) {
            return $this->user->purged_at !== null
                ? AccountDeletion::ERASED_NAME
                : $this->user->name;
        }

        return 'مجهول';
    }

    public function isApproved(): bool
    {
        return $this->status === self::STATUS_APPROVED;
    }

    public function isPending(): bool
    {
        return $this->status === self::STATUS_PENDING;
    }

    /**
     * @return BelongsTo<RecipeCity, $this>
     */
    public function city(): BelongsTo
    {
        return $this->belongsTo(RecipeCity::class, 'recipe_city_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class)->withTrashed();
    }

    /**
     * @return BelongsTo<RecipeAnonymousAuthor, $this>
     */
    public function anonymousAuthor(): BelongsTo
    {
        return $this->belongsTo(RecipeAnonymousAuthor::class, 'anonymous_author_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by')->withTrashed();
    }

    /**
     * @return BelongsToMany<RecipeIngredient, $this>
     */
    public function ingredients(): BelongsToMany
    {
        return $this->belongsToMany(RecipeIngredient::class, 'recipe_ingredient_items', 'recipe_id', 'ingredient_id')
            ->using(RecipeIngredientItem::class)
            ->withPivot(['amount', 'unit', 'ingredient_descriptor', 'group', 'sort_order'])
            ->orderByPivot('sort_order');
    }

    /**
     * @return BelongsToMany<RecipeTag, $this>
     */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(RecipeTag::class, 'recipe_tag_assignments', 'recipe_id', 'recipe_tag_id')
            ->withTimestamps();
    }

    /**
     * @return HasMany<RecipeRevision, $this>
     */
    public function revisions(): HasMany
    {
        return $this->hasMany(RecipeRevision::class)->orderByDesc('created_at');
    }

    /**
     * @return HasMany<RecipeReport, $this>
     */
    public function reports(): HasMany
    {
        return $this->hasMany(RecipeReport::class, 'reportable_id')
            ->where('reportable_type', RecipeReport::TARGET_RECIPE);
    }

    /**
     * @param  Builder<Recipe>  $query
     * @return Builder<Recipe>
     */
    public function scopeApproved(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_APPROVED);
    }

    /**
     * @param  Builder<Recipe>  $query
     * @return Builder<Recipe>
     */
    public function scopePending(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_PENDING);
    }

    /**
     * @param  Builder<Recipe>  $query
     * @return Builder<Recipe>
     */
    public function scopeNeedsReapproval(Builder $query): Builder
    {
        return $query->where('needs_reapproval', true);
    }
}
