<?php

namespace App\Models;

use App\Services\Aman\AmanLink;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

final class AmanLinkCase extends Model
{
    protected $fillable = [
        'scope',
        'digest',
        'url_match_key',
        'host',
        'target',
        'status',
        'category',
        'report_count',
        'last_reported_at',
        'report_note',
        'public_note',
        'review_reference',
        'reviewed_at',
    ];

    protected $hidden = ['digest', 'url_match_key'];

    public function scopePublishedForLink(Builder $query, AmanLink $link): Builder
    {
        return $query->where('status', 'published')->where(function (Builder $rules) use ($link): void {
            $rules->where(fn (Builder $urls) => $urls->where('scope', 'url')->where(function (Builder $keys) use ($link): void {
                $keys->whereIn('url_match_key', $link->urlWarningKeys())
                    // Rows written by the previous release during a deploy can still lack a match key.
                    ->orWhere(fn (Builder $older) => $older->whereNull('url_match_key')->whereIn('digest', $link->urlWarningDigests()));
            }))->orWhere(fn (Builder $hosts) => $hosts->where('scope', 'host')->whereIn('digest', $link->hostWarningDigests()));
        });
    }

    protected function casts(): array
    {
        return [
            'report_count' => 'integer',
            'reviewed_at' => 'datetime',
            'last_reported_at' => 'datetime',
        ];
    }
}
