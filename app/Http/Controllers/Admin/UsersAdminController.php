<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\Users\UserModerationException;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Users\UserAdminService;
use App\Services\Users\UserRules;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class UsersAdminController extends Controller
{
    private const ALLOWED_STATUSES = ['all', 'active', 'banned', 'trashed'];

    public function __construct(
        private readonly UserAdminService $users,
    ) {}

    /**
     * Role options and their Arabic labels (mirrors UserResource::roleOptions).
     *
     * @return array<string, string>
     */
    public static function roleOptions(): array
    {
        return [
            'superadmin' => 'مدير عام (وصول كامل غير مقيد)',
            'user' => 'مستخدم عادي',
        ];
    }

    public function index(Request $request): Response
    {
        $q = trim((string) $request->query('q', ''));
        $role = (string) $request->query('role', 'all');
        $status = (string) $request->query('status', 'all');

        if (! in_array($role, ['all', ...UserRules::ROLES], true)) {
            $role = 'all';
        }

        if (! in_array($status, self::ALLOWED_STATUSES, true)) {
            $status = 'all';
        }

        $users = $this->users->search($q, $role, $status)
            ->through(fn (User $user): array => $this->serializeUser($user));

        return Inertia::render('Admin/Users/Index', [
            'users' => $users,
            'filters' => [
                'q' => $q,
                'role' => $role,
                'status' => $status,
            ],
            'permissionGroups' => PermissionCatalogue::groups(),
            'permissionGroupMeta' => PermissionCatalogue::groupMeta(),
            'cities' => $this->users->scopeCities(),
            'roleOptions' => self::roleOptions(),
            'canManageUsers' => (bool) $request->user()?->isSuperAdmin(),
            'canBanUsers' => true,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(UserRules::account(isUpdate: false));

        $wantsBanned = (bool) ($data['is_banned'] ?? false);
        if ($data['role'] === 'superadmin' && $wantsBanned) {
            throw UserModerationException::targetIsSuperadmin($data['name']);
        }

        $user = $this->users->create($data, $wantsBanned, $request->user());

        return response()->json([
            'ok' => true,
            'user' => $this->serializeUser($user),
            'message' => 'تم إنشاء المستخدم بنجاح',
        ], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $user = $this->users->findWithTrashedOrFail($id);
        $data = $request->validate(UserRules::account($user, isUpdate: true));

        if ($user->isSuperAdmin() && $data['role'] !== 'superadmin' && ! $this->users->hasOtherSuperAdmin($user)) {
            return response()->json([
                'ok' => false,
                'message' => 'لا يمكن تغيير دور آخر مدير عام في النظام',
            ], 422);
        }

        $hasBanChange = array_key_exists('is_banned', $data);
        $targetBanned = $hasBanChange ? (bool) $data['is_banned'] : (bool) $user->is_banned;

        if ($data['role'] === 'superadmin' && $targetBanned) {
            throw UserModerationException::targetIsSuperadmin($data['name']);
        }

        $updated = $this->users->update($user, $data, $hasBanChange, $targetBanned, $request->user());

        return response()->json([
            'ok' => true,
            'user' => $this->serializeUser($updated),
            'message' => 'تم تحديث بيانات المستخدم بنجاح',
        ]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $user = $this->users->findOrFail($id);

        if ($request->user()?->is($user)) {
            return response()->json([
                'ok' => false,
                'message' => 'لا يمكنك حذف حسابك الخاص',
            ], 422);
        }

        if ($user->isSuperAdmin() && ! $this->users->hasOtherSuperAdmin($user)) {
            return response()->json([
                'ok' => false,
                'message' => 'لا يمكن حذف آخر مدير عام في النظام',
            ], 422);
        }

        $user->delete();

        return response()->json([
            'ok' => true,
            'message' => 'تم حذف المستخدم بنجاح',
        ]);
    }

    public function restore(int $id): JsonResponse
    {
        $user = $this->users->findTrashedOrFail($id);
        $user->restore();

        return response()->json([
            'ok' => true,
            'user' => $this->serializeUser($user->fresh()),
            'message' => 'تم استعادة المستخدم بنجاح',
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeUser(User $user): array
    {
        $scopes = is_array($user->permission_scopes) ? $user->permission_scopes : [];
        $transitScope = is_array($scopes['transit'] ?? null)
            ? array_values(array_filter($scopes['transit'], fn ($city): bool => is_string($city) && $city !== ''))
            : [];

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'is_banned' => (bool) $user->is_banned,
            'avatar_url' => $user->avatar_url,
            'permissions' => is_array($user->permissions) ? array_values($user->permissions) : [],
            'effective_permissions' => $user->effectivePermissions(),
            'permission_scopes' => $user->permission_scopes,
            'transit_scope' => $transitScope,
            'created_at' => $user->created_at?->toIso8601String(),
            'deleted_at' => $user->deleted_at?->toIso8601String(),
        ];
    }
}
