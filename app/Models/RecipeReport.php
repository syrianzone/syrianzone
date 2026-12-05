<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RecipeReport extends Model
{
    use HasFactory;

    public const TARGET_RECIPE = 'recipe';

    public const TARGET_LIST = 'recipe_list';

    /** @var list<string> */
    public const TARGET_TYPES = [
        self::TARGET_RECIPE,
        self::TARGET_LIST,
    ];

    public const TYPE_CONTENT_ISSUE = 'content_issue';

    public const TYPE_FEEDBACK = 'feedback';

    /** @var list<string> */
    public const TYPES = [
        self::TYPE_CONTENT_ISSUE,
        self::TYPE_FEEDBACK,
    ];

    public const STATUS_PENDING = 'pending';

    public const STATUS_FIXED = 'fixed';

    public const STATUS_REJECTED = 'rejected';

    /** @var list<string> */
    public const STATUSES = [
        self::STATUS_PENDING,
        self::STATUS_FIXED,
        self::STATUS_REJECTED,
    ];

    protected $table = 'recipe_reports';

    protected $fillable = [
        'user_id',
        'reportable_type',
        'reportable_id',
        'type',
        'message',
        'status',
        'admin_note',
        'admin_reply',
        'legacy_id',
    ];

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class)->withTrashed();
    }

    /**
     * @return BelongsTo<Recipe, $this>
     */
    public function recipe(): BelongsTo
    {
        return $this->belongsTo(Recipe::class, 'reportable_id');
    }

    /**
     * @return BelongsTo<RecipeList, $this>
     */
    public function recipeList(): BelongsTo
    {
        return $this->belongsTo(RecipeList::class, 'reportable_id');
    }
}
