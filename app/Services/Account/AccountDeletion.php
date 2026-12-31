<?php

namespace App\Services\Account;

use App\Exceptions\Users\AccountSignInException;
use App\Models\ArbaaPlayer;
use App\Models\Board;
use App\Models\CardPlayer;
use App\Models\ChessPlayer;
use App\Models\CompassResult;
use App\Models\MealPlan;
use App\Models\PlaceEditSuggestion;
use App\Models\PlaceReport;
use App\Models\PlaceSave;
use App\Models\QuranBookmark;
use App\Models\Recipe;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\User;
use App\Models\WasfatnaUserMap;
use App\Services\AvatarService;
use App\Services\Recipes\RecipeImageService;
use App\Services\Users\UserModerationService;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * A user deleting their own account: closed at once, reopened by signing in
 * again within the grace period, erased after it.
 *
 * Only rows marked `deleted_by = self` are ever erased. An account an
 * administrator deleted is off-boarding (UserAdminService), and one deleted
 * before the marker existed has none, so neither can be purged from here.
 */
class AccountDeletion
{
    public const BY_SELF = 'self';

    public const BY_ADMIN = 'admin';

    public const GRACE_DAYS = 30;

    /** The name public pages show for a contribution whose author is erased. */
    public const ERASED_NAME = 'مستخدم محذوف';

    public function __construct(
        private readonly AccountHub $hub,
        private readonly AvatarService $avatars,
        private readonly UserModerationService $moderation,
        private readonly RecipeImageService $recipeImages,
    ) {}

    /**
     * Closes the user's own account and starts the grace period. Tokens,
     * sessions and the hosted avatar go now, as the privacy policy says.
     */
    public function deleteOwn(User $user): void
    {
        $this->hub->handOverContent($user);

        $this->avatars->deleteForUser($user);
        // The file is gone, so the url must not survive a reactivation.
        if ($this->hostsAvatarOf($user)) {
            $user->avatar_url = null;
        }

        $this->moderation->endAccess($user);

        $user->deleted_by = self::BY_SELF;
        $user->save();
        $user->delete();
    }

    /** Whether a self-deleted account can no longer be reopened by signing in. */
    public function graceExpired(User $user): bool
    {
        return $user->deleted_at !== null
            && $user->deleted_at->lte(now()->subDays(self::GRACE_DAYS));
    }

    /** Reopens a self-deleted account whose owner signed in during the grace period. */
    public function reactivate(User $user): void
    {
        // Under the purge's lock, so a purge running now either finished
        // first (and the account stays erased) or sees it reopened.
        DB::transaction(function () use ($user): void {
            $row = User::withTrashed()->whereKey($user->id)->lockForUpdate()->first();
            if ($row === null || $row->purged_at !== null) {
                throw AccountSignInException::purged();
            }

            $user->deleted_by = null;
            $user->restore();
        });
    }

    /**
     * Self-deleted accounts whose grace period is over and are not erased yet.
     *
     * @return Collection<int, User>
     */
    public function duePurge(): Collection
    {
        return User::onlyTrashed()
            ->where('deleted_by', self::BY_SELF)
            ->whereNull('purged_at')
            ->where('deleted_at', '<=', now()->subDays(self::GRACE_DAYS))
            ->orderBy('id')
            ->get();
    }

    /**
     * Erases what identifies the person and what was only theirs. The row
     * stays, trashed and nameless, because the places they added keep
     * pointing at it: deleting it would cascade to those public pages.
     *
     * Does nothing to an account that is not self-deleted or is already erased.
     */
    public function purge(User $user): bool
    {
        $draftRecipeImages = [];

        // Decided on the row as it is now, under a lock: the account may have
        // been restored, or reopened by a sign-in, since the caller loaded it.
        // restore() and reactivate() take the same lock.
        $user = DB::transaction(function () use ($user, &$draftRecipeImages): ?User {
            $user = User::withTrashed()->whereKey($user->id)->lockForUpdate()->first();

            if ($user === null || ! $user->trashed() || $user->deleted_by !== self::BY_SELF
                || $user->purged_at !== null || ! $this->graceExpired($user)) {
                return null;
            }

            $user->tokens()->delete();
            Board::where('user_id', $user->id)->delete();
            PlaceSave::where('user_id', $user->id)->delete();
            QuranBookmark::where('user_id', $user->id)->delete();
            CompassResult::where('user_id', $user->id)->delete();

            if (Schema::hasTable('arbaa_players')) {
                ArbaaPlayer::where('user_id', $user->id)->delete();
            }
            if (Schema::hasTable('chess_players')) {
                ChessPlayer::where('user_id', $user->id)->delete();
            }
            if (Schema::hasTable('card_players')) {
                CardPlayer::where('user_id', $user->id)->delete();
            }
            if (Schema::hasTable('place_reports')) {
                PlaceReport::where('user_id', $user->id)->delete();
            }
            if (Schema::hasTable('place_edit_suggestions')) {
                PlaceEditSuggestion::where('user_id', $user->id)->delete();
            }
            if (Schema::hasTable('wasfatna_user_maps')) {
                WasfatnaUserMap::where('user_id', $user->id)->delete();
            }

            if (Schema::hasTable('recipe_lists')) {
                RecipeList::where('user_id', $user->id)->where('is_public', false)->delete();
            }
            if (Schema::hasTable('meal_plans')) {
                MealPlan::where('user_id', $user->id)->where('is_public', false)->delete();
            }
            if (Schema::hasTable('recipe_reports')) {
                RecipeReport::where('user_id', $user->id)->delete();
            }
            if (Schema::hasTable('recipes')) {
                $drafts = Recipe::where('user_id', $user->id)
                    ->where('status', Recipe::STATUS_DRAFT)
                    ->get(['id', 'image_path', 'image_thumb_path']);

                foreach ($drafts as $draft) {
                    $draftRecipeImages[] = [$draft->image_path, $draft->image_thumb_path];
                }

                Recipe::where('user_id', $user->id)
                    ->where('status', Recipe::STATUS_DRAFT)
                    ->delete();
            }

            $user->forceFill([
                'name' => self::ERASED_NAME,
                // Unique, and at a domain that can never receive mail or sign in.
                'email' => "deleted-{$user->id}@deleted.invalid",
                'email_verified_at' => null,
                'google_id' => null,
                'avatar_url' => null,
                // Listening totals live in settings and go with them.
                'settings' => null,
                'permissions' => null,
                'permission_scopes' => null,
                'role' => 'user',
                'password' => Hash::make(Str::random(40)),
                'remember_token' => null,
                'purged_at' => now(),
                'avatar_erasure_pending' => true,
            ])->save();

            return $user;
        });

        if ($user === null) {
            return false;
        }

        $this->erasePendingAvatarCopies($user->id);

        foreach ($draftRecipeImages as [$imagePath, $thumbPath]) {
            $this->recipeImages->delete($imagePath, $thumbPath);
        }

        return true;
    }

    public function retryPendingAvatarErasures(): void
    {
        User::onlyTrashed()->whereNotNull('purged_at')->where('avatar_erasure_pending', true)
            ->select('id')->eachById(fn (User $user) => $this->erasePendingAvatarCopies($user->id));
    }

    private function erasePendingAvatarCopies(int $id): void
    {
        DB::transaction(function () use ($id): void {
            $user = User::onlyTrashed()->whereNotNull('purged_at')->where('avatar_erasure_pending', true)
                ->whereKey($id)->lockForUpdate()->first();

            // Repeat across all configured copies until they succeed together.
            if ($user !== null && $this->avatars->deleteForUser($user)) {
                $user->forceFill(['avatar_erasure_pending' => false])->save();
            }
        });
    }

    private function hostsAvatarOf(User $user): bool
    {
        $path = $user->avatar_url !== null ? parse_url($user->avatar_url, PHP_URL_PATH) : null;

        return is_string($path) && str_contains($path, "/avatars/{$user->id}/");
    }
}
