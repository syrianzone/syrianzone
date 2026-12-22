<?php

namespace App\Services\Push;

use App\Support\Facts;
use Closure;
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
            'keys' => ['required', 'array:p256dh,auth'],
            'keys.p256dh' => ['required', 'string', 'max:128'],
            'keys.auth' => ['required', 'string', 'max:64'],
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
        $url = is_string($value) ? parse_url($value) : false;
        $host = is_array($url) ? strtolower($url['host'] ?? '') : '';
        $known = collect(self::PUSH_HOSTS)->contains(
            fn (string $allowed): bool => $host === $allowed || ($allowed[0] === '.' && str_ends_with($host, $allowed)),
        );

        if (! $known || ($url['scheme'] ?? '') !== 'https' || isset($url['port']) || isset($url['user'])) {
            $fail('خدمة الإشعارات في هذا المتصفح غير مدعومة.');
        }
    }
}
