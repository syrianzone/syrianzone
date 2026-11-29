<?php

namespace App\Models;

use App\Casts\AsJsonMap;
use App\Models\Concerns\FoldsSearchColumns;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

/**
 * The JSON columns as GovAppService writes them:
 *
 * @property array<string, string> $links download and web links, keyed by channel (official, android, apple)
 * @property list<string>|null $features
 * @property list<string>|null $requirements
 * @property list<array{q: string, a: string}>|null $faqs
 * @property array{tone: string, title: string, body: string, expires_at: string|null}|null $notice
 * @property list<string> $images
 */
class GovApp extends Model
{
    use FoldsSearchColumns, HasFactory, SoftDeletes;

    protected $table = 'gov_apps';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'name',
        'name_ar',
        'description',
        'description_ar',
        'official_entity_id',
        'overview_ar',
        'features',
        'requirements',
        'faqs',
        'notice',
        'verified_at',
        'icon',
        'images',
        'links',
        'order_column',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'images' => 'array',
            'links' => AsJsonMap::class,
            'features' => 'array',
            'requirements' => 'array',
            'faqs' => 'array',
            'notice' => 'array',
            'verified_at' => 'date',
            'is_active' => 'boolean',
            'order_column' => 'integer',
        ];
    }

    public function officialEntity()
    {
        return $this->belongsTo(OfficialEntity::class, 'official_entity_id');
    }

    /**
     * Whether this app has enough structured guide content to stand alone as an
     * indexed SEO page rather than a thin directory card.
     */
    public function hasRichGuide(): bool
    {
        return filled($this->overview_ar)
            && is_array($this->features)
            && count($this->features) >= 3;
    }

    /**
     * Return the active public notice banner payload if present and unexpired.
     *
     * @return array{tone: 'destructive'|'warning'|'info', title: string, body: string, expires_at: ?string}|null
     */
    public function activeNotice(): ?array
    {
        if (! is_array($this->notice)) {
            return null;
        }

        $title = is_string($this->notice['title'] ?? null) ? trim($this->notice['title']) : '';
        $body = is_string($this->notice['body'] ?? null) ? trim($this->notice['body']) : '';
        if ($title === '' && $body === '') {
            return null;
        }

        $expiresAt = is_string($this->notice['expires_at'] ?? null) ? trim($this->notice['expires_at']) : '';
        if ($expiresAt !== '') {
            try {
                if (Carbon::parse($expiresAt)->endOfDay()->isPast()) {
                    return null;
                }
            } catch (\Throwable) {
                $expiresAt = '';
            }
        }

        $tone = is_string($this->notice['tone'] ?? null) ? trim($this->notice['tone']) : 'warning';
        if (! in_array($tone, ['destructive', 'warning', 'info'], true)) {
            $tone = 'warning';
        }

        return [
            'tone' => $tone,
            'title' => $title,
            'body' => $body,
            'expires_at' => $expiresAt !== '' ? $expiresAt : null,
        ];
    }
}
