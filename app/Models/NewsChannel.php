<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** How far the news map has read an official channel, and what went wrong the last time. */
class NewsChannel extends Model
{
    protected $fillable = ['name', 'last_post', 'read_at', 'error'];

    protected $casts = [
        'last_post' => 'integer',
        'read_at' => 'datetime',
    ];
}
