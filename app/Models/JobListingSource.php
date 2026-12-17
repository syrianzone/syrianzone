<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * How the last check of one job source went. The source itself (its address
 * and how to read it) is an entry in resources/data/job-sources.json.
 */
class JobListingSource extends Model
{
    protected $fillable = [
        'key',
        'checked_at',
        'succeeded_at',
        'emptied_at',
        'open_count',
        'error',
    ];

    protected $casts = [
        'checked_at' => 'datetime',
        'succeeded_at' => 'datetime',
        'emptied_at' => 'datetime',
        'open_count' => 'integer',
    ];
}
