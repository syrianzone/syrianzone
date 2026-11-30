<?php

namespace App\Http\Controllers\Admin;

use App\Exceptions\Users\UserModerationException;
use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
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

        return $this->written($user, 'تم إنشاء المستخدم بنجاح', 201);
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

        return $this->written($updated, 'تم تحديث بيانات المستخدم بنجاح');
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

        $this->users->delete($user);

        $message = 'تم حذف المستخدم بنجاح';

        return Envelope::make(
            null,
            meta: ['message' => $message],
            // previous: the pre-envelope keys, for one release (ADR-0003)
            previous: ['ok' => true, 'message' => $message],
        );
    }

    public function restore(int $id): JsonResponse
    {
        $user = $this->users->restore($this->users->findTrashedOrFail($id));

        return $this->written($user, 'تم استعادة المستخدم بنجاح');
    }

    /**
     * A write's answer: the account as `data`, the confirmation as
     * `meta.message`.
     */
    private function written(User $user, string $message, int $status = 200): JsonResponse
    {
        $account = $this->users->present($user);

        return Envelope::make(
            $account,
            $status,
            meta: ['message' => $message],
            // previous: the pre-envelope keys, for one release (ADR-0003)
            previous: ['ok' => true, 'user' => $account, 'message' => $message],
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeUser(User $user): array
    {
        return $this->users->present($user);
    }
}
