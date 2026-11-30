<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * One write to the admin JSON API (routes/admin.php): successful, or refused
 * with a 403 (`status` tells them apart; a refusal stores no input). Written
 * by App\Http\Middleware\AuditAdminWrites; never updated.
 */
class AdminAuditEvent extends Model
{
    public const CHANNEL_SESSION = 'session';

    public const CHANNEL_BEARER = 'bearer';

    protected $fillable = [
        'user_id',
        'channel',
        'token_id',
        'action',
        'method',
        'path',
        'route_parameters',
        'input',
        'status',
        'ip',
        'user_agent',
    ];

    /**
     * Append-only: there is no updated_at, only created_at.
     */
    public const UPDATED_AT = null;

    protected function casts(): array
    {
        return [
            'route_parameters' => 'array',
            'input' => 'array',
            'status' => 'integer',
            'created_at' => 'datetime',
        ];
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
