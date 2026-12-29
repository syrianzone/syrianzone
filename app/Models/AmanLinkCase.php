<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class AmanLinkCase extends Model
{
    protected $fillable = ['scope', 'digest', 'target', 'status', 'category', 'report_note', 'public_note', 'review_reference', 'reviewed_at'];

    protected $hidden = ['digest'];

    protected function casts(): array
    {
        return ['reviewed_at' => 'datetime'];
    }
}
