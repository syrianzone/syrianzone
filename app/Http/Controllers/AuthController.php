<?php

namespace App\Http\Controllers;

use App\Exceptions\Users\AccountSignInException;
use App\Http\Responses\Envelope;
use App\Models\User;
use App\Services\Account\AccountRules;
use App\Services\Account\GoogleAccounts;
use App\Services\Auth\MobileTokenIssuer;
use App\Support\Agents\TokenAbilities;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\NewAccessToken;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Socialite\Facades\Socialite;

class AuthController extends Controller
{
    public function __construct(private readonly GoogleAccounts $accounts) {}

    public function redirectToProvider(Request $request)
    {
        if ($request->has('redirect')) {
            $redirect = $request->query('redirect');
            // Reject scheme-relative URLs (//evil.com) and non-path values to prevent open-redirect
            if (is_string($redirect) && str_starts_with($redirect, '/') && ! str_starts_with($redirect, '//')) {
                session(['url.intended' => $redirect]);
            }
        }

        return Socialite::driver('google')->redirect();
    }

    public function handleProviderCallback()
    {
        try {
            $googleUser = Socialite::driver('google')->user();
        } catch (\Exception $e) {
            return redirect('/?error=auth_failed');
        }

        $email = $googleUser->getEmail();
        if (! is_string($email) || $email === '') {
            return redirect('/?error=auth_failed');
        }

        try {
            $user = $this->accounts->resolve(
                email: $email,
                googleId: $googleUser->getId(),
                name: $googleUser->getName(),
                avatar: $googleUser->getAvatar(),
            );
        } catch (AccountSignInException) {
            return redirect('/?error=account_deleted');
        }

        // Banned accounts must not be able to (re)login via Google; their
        // existing sessions are handled by middleware, this gates new logins.
        if ($user->is_banned) {
            return redirect('/?error=banned');
        }

        Auth::login($user, true);

        return redirect()->intended('/dashboard');
    }

    /**
     * Stateless Google OAuth token exchange for Flutter / mobile clients.
     *
     * Accepts either a Google `id_token` or a Google `access_token`. Either way
     * the token's audience must be one of our own client ids
     * (`services.google.allowed_client_ids`), checked against Google's
     * tokeninfo endpoint; anything that cannot be verified is refused. The
     * user is resolved against the same `users` table as the web app.
     */
    public function googleToken(Request $request, MobileTokenIssuer $tokens)
    {
        $validated = $request->validate(AccountRules::googleToken());

        $email = null;
        $googleId = null;
        $name = null;
        $avatar = null;
        $allowedClientIds = config('services.google.allowed_client_ids', []);

        // Without a list of our own client ids there is nothing to check the
        // token's audience against, and a Google token minted for any other
        // app would be accepted as a login. Refuse rather than fail open.
        if (empty($allowedClientIds)) {
            return response()->json(['message' => 'Google sign-in is not configured.'], 503);
        }

        if (! empty($validated['id_token'])) {
            try {
                $response = Http::timeout(8)->get('https://oauth2.googleapis.com/tokeninfo', [
                    'id_token' => $validated['id_token'],
                ]);
            } catch (\Throwable $e) {
                return response()->json(['message' => 'Unable to verify Google token at this time.'], 503);
            }

            if (! $response->successful()) {
                return response()->json(['message' => 'Invalid or expired Google id_token.'], 401);
            }

            $payload = $response->json();
            $emailVerified = ($payload['email_verified'] ?? false) === true
                || ($payload['email_verified'] ?? '') === 'true';

            if (! is_array($payload) || empty($payload['email']) || ! $emailVerified) {
                return response()->json(['message' => 'Google token does not contain a verified email.'], 401);
            }

            $aud = (string) ($payload['aud'] ?? '');
            if (! in_array($aud, $allowedClientIds, true)) {
                return response()->json(['message' => 'Invalid Google token audience.'], 401);
            }

            $email = (string) $payload['email'];
            $googleId = isset($payload['sub']) ? (string) $payload['sub'] : null;
            $name = isset($payload['name']) && trim((string) $payload['name']) !== ''
                ? (string) $payload['name']
                : explode('@', $email)[0];
            $avatar = isset($payload['picture']) ? (string) $payload['picture'] : null;
        } else {
            // An access token says nothing about which app it was issued to,
            // so its audience is established first, from tokeninfo, and any
            // failure to establish it is a refusal. userinfo alone would accept
            // a token that some unrelated app obtained for the same user.
            try {
                $tokenInfoResponse = Http::timeout(8)->get('https://oauth2.googleapis.com/tokeninfo', [
                    'access_token' => $validated['access_token'],
                ]);
            } catch (\Throwable $e) {
                return response()->json(['message' => 'Unable to verify Google access_token at this time.'], 503);
            }

            if (! $tokenInfoResponse->successful()) {
                return response()->json(['message' => 'Invalid or expired Google access_token.'], 401);
            }

            $tokenInfo = $tokenInfoResponse->json();
            $aud = is_array($tokenInfo) ? (string) ($tokenInfo['aud'] ?? $tokenInfo['azp'] ?? '') : '';
            if (! in_array($aud, $allowedClientIds, true)) {
                return response()->json(['message' => 'Invalid Google token audience.'], 401);
            }

            try {
                $userInfoResponse = Http::timeout(8)
                    ->withToken($validated['access_token'])
                    ->get('https://www.googleapis.com/oauth2/v3/userinfo');
            } catch (\Throwable $e) {
                return response()->json(['message' => 'Unable to verify Google access_token at this time.'], 503);
            }

            if (! $userInfoResponse->successful()) {
                return response()->json(['message' => 'Invalid or expired Google access_token.'], 401);
            }

            $payload = $userInfoResponse->json();
            $emailVerified = ($payload['email_verified'] ?? false) === true
                || ($payload['email_verified'] ?? '') === 'true';

            if (! is_array($payload) || empty($payload['email']) || ! $emailVerified) {
                return response()->json(['message' => 'Google account does not contain a verified email.'], 401);
            }

            // Both answers must describe the same Google account.
            $tokenSub = (string) ($tokenInfo['sub'] ?? '');
            if ($tokenSub !== '' && $tokenSub !== (string) ($payload['sub'] ?? '')) {
                return response()->json(['message' => 'Invalid or expired Google access_token.'], 401);
            }

            $email = (string) $payload['email'];
            $googleId = isset($payload['sub']) ? (string) $payload['sub'] : null;
            $name = isset($payload['name']) && trim((string) $payload['name']) !== ''
                ? (string) $payload['name']
                : explode('@', $email)[0];
            $avatar = isset($payload['picture']) ? (string) $payload['picture'] : null;
        }

        $user = $this->accounts->resolve($email, $googleId, $name, $avatar);

        if ($user->is_banned) {
            return response()->json(['message' => 'تم حظر حسابك.'], 403);
        }

        $deviceName = trim((string) ($validated['device_name'] ?? 'mobile')) ?: 'mobile';

        return $this->mobileTokenResponse($user, $tokens->issue($user, $deviceName));
    }

    /**
     * Exchange the caller's live mobile token for a fresh one with a new
     * expiry. The old token stops working as soon as this returns; the client
     * stores the new one. Only mobile tokens can be refreshed: a browser
     * session has nothing to rotate, and agent tokens never reach this route.
     */
    public function refreshToken(Request $request, MobileTokenIssuer $tokens): JsonResponse
    {
        $user = $request->user();
        $current = $user?->currentAccessToken();

        if (! $current instanceof PersonalAccessToken || ! TokenAbilities::isMobileToken($current)) {
            return response()->json(['message' => 'يمكن تجديد رموز جلسات التطبيق فقط.'], 403);
        }

        $fresh = $tokens->rotate($current);
        if ($fresh === null) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        return $this->mobileTokenResponse($user, $fresh);
    }

    /** The token exchange and the refresh answer with the same shape. */
    private function mobileTokenResponse(User $user, NewAccessToken $token): JsonResponse
    {
        $session = [
            'token' => $token->plainTextToken,
            'token_type' => 'Bearer',
            'expires_at' => $token->accessToken->expires_at?->toIso8601String(),
            'user' => $user->toAuthPayload(),
        ];

        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make($session, previous: $session);
    }

    /**
     * The signed-in user: `GET /api/v1/user`. A guest never reaches this (the
     * route answers 401 first).
     */
    public function currentUser(Request $request): JsonResponse
    {
        $user = $request->user();

        if ($user->is_banned) {
            return response()->json(['message' => 'تم حظر حسابك.'], 403);
        }

        // Shares one definition with the Inertia payload so /user and the
        // initial page load can never disagree about the user's capabilities.
        $payload = $user->toAuthPayload();

        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make($payload, previous: $payload);
    }

    /**
     * The previous release's `/user` and `/api/v1/auth/user` paths
     * (PreviousClientRoute): the bare payload, `null` for a guest. Removed
     * with those routes.
     */
    public function user(Request $request)
    {
        $user = $request->user();

        if ($user && $user->is_banned) {
            return response()->json(['message' => 'تم حظر حسابك.'], 403);
        }

        // Shares one definition with the Inertia payload so /user and the
        // initial page load can never disagree about the user's capabilities.
        return response()->json($user?->toAuthPayload());
    }

    public function logout(Request $request)
    {
        Auth::guard('web')->logout();
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }
        if ($request->header('X-Inertia')) {
            return redirect('/');
        }

        return response()->json(['message' => 'Logged out']);
    }

    /**
     * Revoke the active Sanctum PersonalAccessToken (for mobile / Bearer auth)
     * or log out the stateful web session.
     */
    public function apiLogout(Request $request)
    {
        $user = $request->user();
        $accessToken = $user?->currentAccessToken();

        if ($accessToken instanceof PersonalAccessToken) {
            $accessToken->delete();
        } else {
            Auth::guard('web')->logout();
            if ($request->hasSession()) {
                $request->session()->invalidate();
                $request->session()->regenerateToken();
            }
        }

        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make(null, previous: ['ok' => true, 'message' => 'Logged out']);
    }

    /**
     * Revoke every mobile token the user holds, on all their devices.
     * `meta.revoked_count` says how many there were.
     */
    public function apiLogoutAllDevices(Request $request)
    {
        $user = $request->user();
        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $revoked = 0;
        foreach ($user->tokens()->get() as $token) {
            if (TokenAbilities::isMobileToken($token)) {
                $token->delete();
                $revoked++;
            }
        }

        return Envelope::make(
            null,
            meta: ['revoked_count' => $revoked],
            // previous: the pre-envelope keys, for one release (ADR-0003)
            previous: ['ok' => true, 'revoked_count' => $revoked, 'message' => 'Logged out from all devices'],
        );
    }
}
