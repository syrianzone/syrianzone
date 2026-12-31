<?php

namespace App\Mcp\Tools\Public;

use App\Exceptions\UpstreamUnavailable;
use App\Mcp\Tools\PublicTool;
use App\Services\Prayer\PrayerRules;
use App\Services\Prayer\PrayerTimesService;
use App\Support\Facts;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('get-prayer-times')]
#[Title('Get Daily Prayer Times')]
#[Description(
    'Get today\'s Islamic prayer timings (Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha) and Hijri date '
    .'for any of the 14 Syrian governorates (defaulting to damascus) or custom latitude/longitude coordinates, '
    .'using the specified AlAdhan calculation method (default 3: Muslim World League).'
)]
#[IsReadOnly]
#[IsIdempotent]
class GetPrayerTimesTool extends PublicTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'governorate' => $schema->string()
                ->enum(array_column(Facts::governorates(), 'id'))
                ->description('Syrian governorate slug (e.g. damascus, aleppo). Ignored if latitude and longitude are given.'),

            'latitude' => $schema->number()
                ->min(-90)
                ->max(90)
                ->description('Optional custom latitude (-90 to 90) for diaspora or custom locations.'),

            'longitude' => $schema->number()
                ->min(-180)
                ->max(180)
                ->description('Optional custom longitude (-180 to 180) for diaspora or custom locations.'),

            'method' => $schema->integer()
                ->enum(Facts::prayerMethodIds())
                ->description('Optional AlAdhan calculation method id (default 3: Muslim World League).'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return PrayerRules::show();
    }

    protected function messages(): array
    {
        return PrayerRules::showMessages();
    }

    protected function run(Request $request): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        $method = (int) ($validated['method'] ?? Facts::prayer()['default_method']);
        $today = now()->timezone(Facts::syria()['timezone']);

        if (isset($validated['latitude'], $validated['longitude'])) {
            $lat = round((float) $validated['latitude'], 1) + 0.0;
            $lon = round((float) $validated['longitude'], 1) + 0.0;
            $governorate = 'custom';
            $key = "prayer:v2:custom:{$lat}:{$lon}:{$method}:{$today->format('Y-m-d')}";
        } else {
            $governorate = (string) ($validated['governorate'] ?? 'damascus');
            $row = Facts::governorate($governorate);
            if ($row === null) {
                return Response::error("Governorate '{$governorate}' was not found.");
            }
            $lat = (float) $row['lat'];
            $lon = (float) $row['lng'];
            $key = "prayer:v2:{$governorate}:{$method}:{$today->format('Y-m-d')}";
        }

        try {
            $payload = app(PrayerTimesService::class)->today($governorate, $lat, $lon, $method, $key, $today);
        } catch (UpstreamUnavailable) {
            return Response::error('Prayer times service is temporarily unavailable.');
        }

        return Response::structured($payload);
    }
}
