<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class AmanLinkCase extends Model
{
    protected $fillable = [
        'scope',
        'digest',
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

    protected $hidden = ['digest'];

    protected function casts(): array
    {
        return [
            'report_count' => 'integer',
            'reviewed_at' => 'datetime',
            'last_reported_at' => 'datetime',
        ];
    }
}
