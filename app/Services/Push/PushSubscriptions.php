<?php

namespace App\Services\Push;

use App\Models\PushSubscription;
use Illuminate\Validation\ValidationException;

final class PushSubscriptions
{
    /**
     * Makes the browser's topics exactly the given list. An empty list ends
     * the subscription and deletes its row.
     *
     * @param  array{endpoint: string, keys?: array{p256dh: string, auth: string}, topics: list<string>, governorate?: string|null}  $data
     * @return array{topics: list<string>, governorate: string|null}
     *
     * @throws ValidationException when prayer times have no governorate, or no
     *                             message can be encrypted for the keys
     */
    public function save(array $data): array
    {
        $hash = PushSubscription::hashOf($data['endpoint']);
        $topics = array_values($data['topics']);
        $governorate = in_array('prayer', $topics, true) ? $data['governorate'] ?? null : null;

        if ($topics === []) {
            PushSubscription::query()->where('endpoint_hash', $hash)->delete();

            return ['topics' => [], 'governorate' => null];
        }

        if ($governorate === null && in_array('prayer', $topics, true)) {
            throw ValidationException::withMessages(['governorate' => ['اختر محافظة لتنبيهات الصلاة.']]);
        }

        if (! PushRules::keysWork($data['keys']['p256dh'] ?? '', $data['keys']['auth'] ?? '')) {
            throw ValidationException::withMessages(['keys' => ['مفاتيح الإشعارات في هذا المتصفح غير صالحة.']]);
        }

        PushSubscription::query()->updateOrCreate(['endpoint_hash' => $hash], [
            'endpoint' => $data['endpoint'],
            'public_key' => $data['keys']['p256dh'],
            'auth_token' => $data['keys']['auth'],
            'topics' => $topics,
            'governorate' => $governorate,
        ]);

        return ['topics' => $topics, 'governorate' => $governorate];
    }
}
