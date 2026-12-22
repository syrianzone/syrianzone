<?php

namespace App\Services\Push;

use App\Support\Facts;
use Closure;
use GuzzleHttp\Psr7\Uri;
use Illuminate\Validation\Rule;
use Minishlink\WebPush\ContentEncoding;
use Minishlink\WebPush\Encryption;
use Throwable;

/**
 * Validation of a browser's push subscription. The server later sends requests
 * to the endpoint, so only the browsers' own push services are accepted.
 */
final class PushRules
{
    /** Chrome, Edge, Samsung and Opera on Android; Firefox; Safari; Edge on Windows. */
    private const PUSH_HOSTS = [
        'fcm.googleapis.com',
        '.push.services.mozilla.com',
        '.push.apple.com',
        '.notify.windows.com',
    ];

    /**
     * @return array<string, mixed>
     */
    public static function subscription(): array
    {
        return [
            'endpoint' => ['required', 'string', 'max:2048', self::pushService(...)],
            // Not needed to end a subscription. PushSubscriptions refuses topics without them.
            'keys' => ['sometimes', 'array:p256dh,auth'],
            'keys.p256dh' => ['required_with:keys', 'string', 'max:128'],
            'keys.auth' => ['required_with:keys', 'string', 'max:64'],
            'topics' => ['present', 'array', 'max:20'],
            'topics.*' => ['string', 'distinct', Rule::in(self::topicIds())],
            'governorate' => ['sometimes', 'nullable', 'string', Rule::in(array_column(Facts::governorates(), 'id'))],
        ];
    }

    /**
     * @return list<string>
     */
    public static function topicIds(): array
    {
        return array_column(Facts::json('push-topics'), 'id');
    }

    /**
     * Whether a message can be encrypted for these keys. One bad key would
     * stop a whole batch, so it is refused here.
     */
    public static function keysWork(string $publicKey, string $authToken): bool
    {
        try {
            Encryption::encrypt('test', $publicKey, $authToken, ContentEncoding::aes128gcm);

            return true;
        } catch (Throwable) {
            return false;
        }
    }

    private static function pushService(string $attribute, mixed $value, Closure $fail): void
    {
        // Parsed as the sender parses it. An address that throws there would
        // stop its whole batch, and one that comes out changed could not be
        // matched to its row when the push service reports it gone.
        try {
            $uri = new Uri(is_string($value) ? $value : '');
        } catch (Throwable) {
            $uri = new Uri;
        }
        $host = $uri->getHost();
        $known = collect(self::PUSH_HOSTS)->contains(
            fn (string $allowed): bool => $host === $allowed || ($allowed[0] === '.' && str_ends_with($host, $allowed)),
        );

        if (! $known || (string) $uri !== $value || $uri->getScheme() !== 'https' || $uri->getPort() !== null || $uri->getUserInfo() !== '') {
            $fail('خدمة الإشعارات في هذا المتصفح غير مدعومة.');
        }
    }
}
