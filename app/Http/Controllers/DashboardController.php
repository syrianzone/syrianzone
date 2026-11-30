<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\User;
use App\Services\Account\AccountDeletion;
use App\Services\Account\AccountHub;
use App\Services\Account\AccountRules;
use App\Services\Admin\IncomingSuggestionsOverviewService;
use App\Services\AvatarService;
use App\Services\Polls\PollDirectory;
use App\Services\Users\UserAdminService;
use App\Services\Users\UserModerationService;
use App\Services\Users\UserRules;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;

class DashboardController extends Controller
{
    /**
     * Whether the user holds any capability in a module.
     *
     * Resolved from the permissions list rather than the role, so a grant made
     * per user is honoured. There is no polls_admin role, so role-gating this
     * is what made the polls capabilities unusable outside `admin`.
     */
    private function canModule(User $user, string $module): bool
    {
        foreach ($user->effectivePermissions() as $capability) {
            if (str_starts_with($capability, $module.'.')) {
                return true;
            }
        }

        return false;
    }

    public function index(Request $request, IncomingSuggestionsOverviewService $incomingSuggestions, AccountHub $hub, PollDirectory $polls)
    {
        $user = $request->user();
        $hasAdminAccess = $user->isSuperAdmin() || $user->effectivePermissions() !== [];

        $data = [
            'role' => $user->role,
            'hasAdminAccess' => $hasAdminAccess,
            'incomingSuggestionsCount' => $incomingSuggestions->canAccess($user)
                ? $incomingSuggestions->totalPendingCountFor($user)
                : 0,
            // Studio submissions are open to every account (the endpoint takes
            // anonymous drafts too), so the rule is "not banned", not a role.
            'canSubmitTransit' => ! $user->is_banned,
            ...$hub->listsFor($user),
        ];

        // Anyone holding a polls capability keeps receiving Polls management data
        // so existing Inertia prop expectations remain satisfied.
        if ($this->canModule($user, 'polls')) {
            $data['polls'] = $polls->withCandidateCounts();
        }

        // Transit reviewers get no drafts or routes here: reviewing happens on
        // the transit admin page, which fetches its own, governorate-scoped
        // data.

        return Inertia::render('Dashboard/Index', $data);
    }

    public function updateAccount(Request $request)
    {
        $user = $request->user();

        $data = $request->validate(AccountRules::profile($user), AccountRules::profileMessages());

        $user->update(['name' => $data['name']]);

        // Any client asking for JSON (a token, or the web app's own client)
        // gets the saved account. Only a plain browser form post is sent back:
        // a redirect would turn the web app's PATCH into PATCH /dashboard.
        if ($request->bearerToken() !== null || $request->expectsJson()) {
            $payload = $user->refresh()->toAuthPayload();
            $message = 'تم تحديث الحساب بنجاح';

            return Envelope::make(
                $payload,
                meta: ['message' => $message],
                // previous: the pre-envelope keys, for one release (ADR-0003)
                previous: ['ok' => true, 'message' => $message, 'user' => $payload],
            );
        }

        return back()->with('success', 'تم تحديث الحساب بنجاح');
    }

    public function updateAvatar(Request $request, AvatarService $avatars)
    {
        // dimensions reads the header only (getimagesize), so it cheaply blocks
        // decompression bombs before GD ever allocates width*height*4 bytes
        $request->validate(AccountRules::avatar(), AccountRules::avatarMessages());

        try {
            $url = $avatars->update($request->user(), $request->file('avatar'));
        } catch (\Throwable $e) {
            report($e);

            return response()->json(['message' => 'تعذر معالجة الصورة'], 422);
        }

        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make(['avatar_url' => $url], previous: ['avatar_url' => $url]);
    }

    public function deleteAccount(Request $request, AccountDeletion $deletion)
    {
        $user = $request->user();

        // Tokens, sessions and the hosted avatar go now; the account itself is
        // kept for a grace period (AccountDeletion).
        $deletion->deleteOwn($user);

        Auth::guard('web')->logout();
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        // Nothing left to describe: the account is gone and the caller is
        // signed out. No release of the web app reads a body here.
        return response()->noContent();
    }

    /**
     * Ban or unban a user submitter, to the state the request names: sending
     * it twice changes nothing the second time. Requires the `users.ban`
     * capability, enforced by the users_admin middleware on the route.
     */
    public function setBan(Request $request, $id, UserModerationService $moderation, UserAdminService $users)
    {
        $userToBan = $users->findOrFail($id);
        $data = $request->validate(UserRules::banState());

        $banned = array_key_exists('banned', $data) ? (bool) $data['banned'] : ! $userToBan->is_banned;
        $userToBan = $moderation->setBanned($userToBan, $banned, $request->user());

        $isBanned = (bool) $userToBan->is_banned;
        $message = $isBanned ? 'تم حظر المستخدم بنجاح' : 'تم إلغاء حظر المستخدم';

        return Envelope::make(
            ['id' => (int) $userToBan->id, 'is_banned' => $isBanned],
            meta: ['message' => $message],
            // previous: the pre-envelope keys, for one release (ADR-0003)
            previous: ['ok' => true, 'is_banned' => $userToBan->is_banned, 'message' => $message],
        );
    }
}
