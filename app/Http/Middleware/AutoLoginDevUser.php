<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Support\Permissions\PermissionCatalogue;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

/**
 * Dev-only identity switching.
 *
 * A "dev role" here is a PRESET, not a `users.role` value: each preset is a
 * plain `user` account carrying an explicit capability list, named after the
 * module it previews. The switcher UI is unchanged: it still lists presets, and
 * `/dev/impersonate/{preset}` still accepts them.
 */
class AutoLoginDevUser
{
    /**
     * The one preset table. Each entry is the account the preset logs in as, the
     * capabilities it holds, and how the switcher presents it.
     *
     * A module preset holds exactly its module, so it previews that panel's real
     * access rather than a role string that happens to unlock it. `icon` is a key
     * from a small vocabulary (`user`, `bus`, `settings`, `shield`) that the
     * switcher resolves to its own icon set; the label is the Arabic name the
     * switcher prints, so adding a preset is this array and nothing else.
     *
     * @var array<string, array{label: string, icon: string, name: string, email: string, permissions: array<int, string>}>
     */
    public const DEV_USERS = [
        'user' => [
            'label' => 'مستخدم (User)',
            'icon' => 'user',
            'name' => 'Dev User',
            'email' => 'dev-user@syrian.zone',
            'permissions' => [],
        ],
        'transit_admin' => [
            'label' => 'مشرف تنقل (Transit)',
            'icon' => 'bus',
            'name' => 'Dev Transit Admin',
            'email' => 'dev-transit@syrian.zone',
            'permissions' => ['module:transit'],
        ],
        'syofficial_admin' => [
            'label' => 'مشرف الحسابات الرسمية',
            'icon' => 'settings',
            'name' => 'Dev SyOfficial Admin',
            'email' => 'dev-syofficial@syrian.zone',
            'permissions' => ['module:syofficial'],
        ],
        'govapps_admin' => [
            'label' => 'مشرف التطبيقات الحكومية',
            'icon' => 'settings',
            'name' => 'Dev Gov Apps Admin',
            'email' => 'dev-govapps@syrian.zone',
            'permissions' => ['module:govapps'],
        ],
        'phonebook_admin' => [
            'label' => 'مشرف دليل الهاتف',
            'icon' => 'settings',
            'name' => 'Dev Phonebook Admin',
            'email' => 'dev-phonebook@syrian.zone',
            'permissions' => ['module:phonebook'],
        ],
        'places_admin' => [
            'label' => 'مشرف مشوار',
            'icon' => 'settings',
            'name' => 'Dev Places Admin',
            'email' => 'dev-places@syrian.zone',
            'permissions' => ['module:places'],
        ],
        'users_admin' => [
            'label' => 'مشرف المستخدمين',
            'icon' => 'settings',
            'name' => 'Dev Users Admin',
            'email' => 'dev-users@syrian.zone',
            'permissions' => ['module:users'],
        ],
        'admin' => [
            'label' => 'مدير (Admin)',
            'icon' => 'settings',
            'name' => 'Dev Admin',
            'email' => 'dev-admin@syrian.zone',
            // The whole catalogue explicitly, so this preset previews "staff
            // with everything".
            'permissions' => ['catalogue'],
        ],
        'superadmin' => [
            'label' => 'مدير عام (Superadmin)',
            'icon' => 'shield',
            'name' => 'Dev Superadmin',
            'email' => 'dev-superadmin@syrian.zone',
            'permissions' => ['catalogue'],
        ],
    ];

    /**
     * The presets the switcher renders, in table order.
     *
     * @return list<array{id: string, label: string, icon: string}>
     */
    public static function presets(): array
    {
        $presets = [];

        foreach (self::DEV_USERS as $id => $spec) {
            $presets[] = ['id' => $id, 'label' => $spec['label'], 'icon' => $spec['icon']];
        }

        return $presets;
    }

    /**
     * The preset names `/dev/impersonate/{preset}` accepts.
     *
     * @return list<string>
     */
    public static function names(): array
    {
        return array_keys(self::DEV_USERS);
    }

    /**
     * The environments that may turn this on. An allow-list, not "anything but
     * production": a misnamed or new environment (`prod`, `preview`, `demo`)
     * must not log every visitor in as a superadmin because the flag was left
     * set. Staging is listed because it has no Google OAuth client and sits
     * behind basic auth (docs/getting-started/staging.md).
     */
    public const ENVIRONMENTS = ['local', 'staging'];

    public static function isDevMode(): bool
    {
        return in_array(config('app.env'), self::ENVIRONMENTS, true)
            && env('AUTO_LOGIN_DEV', false) === true;
    }

    public function handle(Request $request, Closure $next)
    {
        if (! self::isDevMode()) {
            return $next($request);
        }

        // The impersonation route sets the dev_role cookie itself; let it run.
        if ($request->route()?->named('dev.impersonate')) {
            return $next($request);
        }

        $role = $this->resolveRole($request);
        $user = $this->ensureDevUser($role);

        // Always enforce the chosen preset as the active identity. The preset
        // name is deliberately not compared against the account's role, because
        // every preset is now a `user`; the email is what distinguishes them.
        if (! Auth::check() || Auth::user()->email !== $user->email) {
            Auth::login($user, true);
        }

        return $next($request);
    }

    public function resolveRole(Request $request): string
    {
        // Prefer the session choice (set by DevController); fall back to the
        // dev_role cookie. Both are written together on impersonation.
        $role = null;
        try {
            if ($request->hasSession() && $request->session()->isStarted()) {
                $role = $request->session()->get('dev_role');
            }
        } catch (\Throwable $e) {
            $role = null;
        }
        if (! $role) {
            $role = $request->cookie('dev_role');
        }

        return in_array($role, self::names(), true) ? $role : 'superadmin';
    }

    public function ensureDevUser(string $preset): User
    {
        $preset = in_array($preset, self::names(), true) ? $preset : 'superadmin';
        $spec = self::DEV_USERS[$preset];
        $permissions = $this->resolvePermissions($spec['permissions']);

        $user = User::where('email', $spec['email'])->first();

        if (! $user) {
            $user = new User;
            $user->forceFill([
                'email' => $spec['email'],
                'name' => $spec['name'],
                'google_id' => 'dev-'.$preset,
                'avatar_url' => null,
                'password' => bcrypt('password'),
                'role' => $preset === 'superadmin' ? 'superadmin' : 'user',
                'permissions' => $permissions,
            ])->save();
        }

        // firstOrCreate only inserts, so an account that predates this change
        // would keep the old role and whatever the July backfill gave it. Sync
        // on every hit: the preset is the source of truth, and this is
        // dev-only code so re-applying is free.
        $hasBrokenIdenticon = is_string($user->avatar_url)
            && str_starts_with($user->avatar_url, 'https://github.com/identicons/');
        if (
            $user->permissions !== $permissions
            || ($preset === 'superadmin') !== $user->isSuperAdmin()
            || $hasBrokenIdenticon
        ) {
            $user->forceFill([
                'permissions' => $permissions,
                'role' => $preset === 'superadmin' ? 'superadmin' : 'user',
                'avatar_url' => $hasBrokenIdenticon ? null : $user->avatar_url,
            ])->save();
        }

        return $user;
    }

    /**
     * Expand the shorthand in DEV_USERS against the live catalogue.
     *
     * @param  array<int, string>  $spec
     * @return array<int, string>
     */
    private function resolvePermissions(array $spec): array
    {
        $catalogue = PermissionCatalogue::all();

        $resolved = [];

        foreach ($spec as $entry) {
            if ($entry === 'catalogue') {
                return $catalogue;
            }

            if (str_starts_with($entry, 'module:')) {
                $prefix = substr($entry, strlen('module:')).'.';

                foreach ($catalogue as $capability) {
                    if (str_starts_with($capability, $prefix)) {
                        $resolved[] = $capability;
                    }
                }

                continue;
            }

            $resolved[] = $entry;
        }

        return array_values(array_unique($resolved));
    }
}
