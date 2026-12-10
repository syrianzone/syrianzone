<?php

namespace App\Models;

use App\Support\Permissions\PermissionCatalogue;
use App\Support\UserSettings;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\HasApiTokens;

/**
 * @property string|null $deleted_by `self` or `admin` on a deleted account; null on one deleted before the marker existed (AccountDeletion)
 * @property Carbon|null $purged_at when a self-deleted account's personal data was erased
 * @property bool $avatar_erasure_pending whether public avatar copies still need erasure
 * @property list<string>|null $permissions capabilities granted directly
 * @property array<string, list<string>>|null $permission_scopes per-module scope, e.g. `transit` => governorate ids
 * @property array{theme?: string|null, fontFamily?: 'ibm-plex'|'system'|null, governorate?: string|null, eventsGovernorate?: string|null, showWeather?: bool|null, showPrayerTimes?: bool|null, showEvents?: bool|null, useCustomCoords?: bool|null, customLat?: float|null, customLon?: float|null, muslimCity?: string|null, muslimMethod?: int|null, muslimUseCustomCoords?: bool|null, muslimLat?: float|null, muslimLon?: float|null, prayerLog?: array<string, array<string, bool>|null>|null, quranLastPage?: int|null, quranLastJuz?: int|null, quranPageAt?: int|null, quranReciterId?: string|null, quranRadioBytes?: int|null, quranRadioSeconds?: int|null, customLinks?: list<array{id: string, label?: string|null, name?: string|null, title?: string|null, url: string}>|null}|null $settings the account's device settings (UserSettingsController lists the accepted keys)
 */
class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    protected $fillable = ['name', 'email', 'password', 'google_id', 'avatar_url', 'role', 'permissions', 'permission_scopes', 'settings', 'is_banned'];

    protected $hidden = ['password', 'remember_token', 'avatar_erasure_pending'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_banned' => 'boolean',
            'purged_at' => 'datetime',
            'avatar_erasure_pending' => 'boolean',
            'permissions' => 'array',
            'permission_scopes' => 'array',
            'settings' => 'array',
        ];
    }

    /**
     * The `auth.user` shape shared with every Inertia page and the JSON API.
     *
     * `effective_permissions` is the resolved list — role implications already
     * applied by effectivePermissions(). The frontend uses it as the single
     * source of truth for capability checks instead of re-deriving which
     * modules a role implies, which is how the TS mirror drifted out of sync
     * with the PHP rules. `permissions` is still sent for the admin UI, which
     * needs the raw stored values to render its checkboxes.
     *
     * `transit_scope` is the resolved governorate scope (null = unrestricted),
     * so the browser never re-implements the superadmin bypass or the trimming
     * `allowedTransitCities()` does; `permission_scopes` stays for the raw
     * editor.
     *
     * @return array{id: int, name: string, email: string, role: 'superadmin'|'user', is_banned: bool, avatar_url: string|null, permissions: list<string>, effective_permissions: list<string>, permission_scopes: array<string, list<string>>, transit_scope: list<string>|null, settings: array{theme?: string|null, fontFamily?: 'ibm-plex'|'system'|null, governorate?: string|null, eventsGovernorate?: string|null, showWeather?: bool|null, showPrayerTimes?: bool|null, showEvents?: bool|null, useCustomCoords?: bool|null, customLat?: float|null, customLon?: float|null, muslimCity?: string|null, muslimMethod?: int|null, muslimUseCustomCoords?: bool|null, muslimLat?: float|null, muslimLon?: float|null, prayerLog?: array<string, array<string, bool>|null>|null, quranLastPage?: int|null, quranLastJuz?: int|null, quranPageAt?: int|null, quranReciterId?: string|null, quranRadioBytes?: int|null, quranRadioSeconds?: int|null, customLinks?: list<array{id: string, label?: string|null, name?: string|null, title?: string|null, url: string}>|null}|null}
     */
    public function toAuthPayload(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'role' => $this->role,
            'is_banned' => (bool) $this->is_banned,
            'avatar_url' => $this->avatar_url,
            'permissions' => $this->permissions ?? [],
            'effective_permissions' => $this->effectivePermissions(),
            // Always a JSON object: an empty PHP array would encode as `[]`
            // and a filled one as `{}`, two shapes for one field.
            'permission_scopes' => (object) ($this->permission_scopes ?? []),
            'transit_scope' => $this->allowedTransitCities(),
            // Typed as documented, every keyed map a JSON object (UserSettings).
            'settings' => is_array($this->settings) ? UserSettings::present($this->settings) : null,
        ];
    }

    public function isSuperAdmin(): bool
    {
        return $this->role === 'superadmin';
    }

    public function hasPermission(string $permission): bool
    {
        if ($this->isSuperAdmin()) {
            return true;
        }

        $userPerms = $this->permissions ?? [];

        return in_array($permission, $userPerms) || in_array('*', $userPerms);
    }

    /**
     * Every capability this user can exercise.
     *
     * Shared with the frontend so the browser never has to re-derive the rules —
     * that duplication is what let the TS mirror fall behind the PHP rules. A user
     * with the `*` wildcard is reported as holding the whole catalogue, which is
     * what the wildcard means.
     *
     * `superadmin` is the only role that still adds anything, and it resolves
     * the entire catalogue. Every other account's access is exactly its stored
     * `permissions` array. The six module roles stopped conferring capabilities
     * in Phase D and the `admin` alias in Phase G, once Phase A had materialised
     * what each of them granted.
     *
     * @return list<string>
     */
    public function effectivePermissions(): array
    {
        $catalogue = PermissionCatalogue::all();

        if ($this->isSuperAdmin() || in_array('*', $this->permissions ?? [], true)) {
            return $catalogue;
        }

        $granted = $this->permissions ?? [];

        return array_values(array_filter(
            $catalogue,
            fn (string $permission) => in_array($permission, $granted, true),
        ));
    }

    public function hasAnyPermission(array $permissions): bool
    {
        foreach ($permissions as $perm) {
            if ($this->hasPermission($perm)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Governorate (transit city) scope for this user's transit capabilities.
     *
     * Returns null when the user is unrestricted (superadmin, no scope stored,
     * or an empty scope list). A non-null array limits every transit.* action
     * to those city ids. Scopes are stored per module so other modules can
     * adopt the same pattern later:
     *   {"transit": ["damascus", "aleppo"]}
     *
     * @return list<string>|null
     */
    public function allowedTransitCities(): ?array
    {
        if ($this->isSuperAdmin()) {
            return null;
        }

        $scopes = $this->permission_scopes['transit'] ?? null;

        if (! is_array($scopes) || $scopes === []) {
            return null;
        }

        $cities = array_values(array_unique(array_filter(
            array_map(fn ($city) => is_string($city) ? trim($city) : '', $scopes),
            fn (string $city) => $city !== '',
        )));

        return $cities === [] ? null : $cities;
    }

    public function isTransitScopeRestricted(): bool
    {
        return $this->allowedTransitCities() !== null;
    }

    /**
     * Capability check with governorate scoping for transit.* permissions.
     *
     * Non-transit capabilities ignore the scope. When the user is scoped and
     * the city is unknown, the check fails closed so a missing/renamed city
     * never widens access.
     */
    public function hasPermissionInCity(string $permission, ?string $cityId): bool
    {
        if ($this->isSuperAdmin()) {
            return true;
        }

        if (! $this->hasPermission($permission)) {
            return false;
        }

        if (! str_starts_with($permission, 'transit.')) {
            return true;
        }

        $allowed = $this->allowedTransitCities();

        if ($allowed === null) {
            return true;
        }

        return $cityId !== null && in_array($cityId, $allowed, true);
    }

    /**
     * @param  array<int, string>  $permissions
     */
    public function hasAnyPermissionInCity(array $permissions, ?string $cityId): bool
    {
        foreach ($permissions as $permission) {
            if ($this->hasPermissionInCity($permission, $cityId)) {
                return true;
            }
        }

        return false;
    }
}
