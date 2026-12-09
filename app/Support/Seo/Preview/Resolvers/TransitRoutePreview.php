<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Models\City;
use App\Models\Route;
use App\Support\Facts;
use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Og\RecordCard;
use App\Support\Seo\Og\TransitLines;
use App\Support\Seo\Preview\Arabic;
use App\Support\Seo\Preview\DescribesCards;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use Illuminate\Http\Request;

/**
 * /transit/city/{id}?route={routeId}: one published route selected on a city
 * map. Listed before TransitCityPreview, which owns the same path without the
 * parameter.
 */
final class TransitRoutePreview implements CardSource, PreviewResolver
{
    use DescribesCards;

    public static function cardType(): string
    {
        return 'route';
    }

    public static function fallbackCard(): string
    {
        return 'transit';
    }

    public function resolve(Request $request, string $path): ?Preview
    {
        $routeId = $request->query('route');
        if (! preg_match('#^/transit/city/([a-z0-9\-]+)$#', $path, $m) || ! is_string($routeId)) {
            return null;
        }

        // Some cities share one map (Damascus and its countryside), so a route
        // of one is a valid selection on the page of the other.
        $route = $this->find($routeId);
        if ($route === null || ! in_array($route->city_id, City::mapGroup($m[1]), true)) {
            return null;
        }

        $city = $route->city->name_ar;

        return new Preview(
            title: $route->name_ar.' | مواصلات '.$city,
            shareTitle: $route->name_ar,
            description: 'مسار ومواقف '.$route->name_ar.' في '.$city.' على خريطة ترانزيت سوريا.',
            canonicalPath: $path,
            image: $this->describe($route)->url(),
            noindex: true,
            parent: TransitCityPreview::PARENT,
            sharePath: $path.'?route='.$route->id,
        );
    }

    public function card(string $key): ?RecordCard
    {
        $route = $this->find($key);

        return $route === null ? null : $this->describe($route);
    }

    private function find(string $id): ?Route
    {
        if (! preg_match('#^[A-Za-z0-9_\-]+$#', $id)) {
            return null;
        }

        return Route::where('status', 'published')->with('city')->find($id);
    }

    private function describe(Route $route): RecordCard
    {
        $colour = self::routeColour((int) $route->color_index);

        // The route drawn from its real path, over the other lines of its city.
        $lines = TransitLines::forCity((string) $route->city_id, Facts::transit()['route_palette']);
        $focus = array_search((string) $route->id, array_column($lines, 'id'), true);
        $stops = TransitLines::stops($route);

        $pills = [['label' => $route->city->name_ar]];
        if ($stops !== []) {
            $pills[] = ['label' => count($stops).' '.Arabic::counted(count($stops), ['one' => 'موقف', 'two' => 'موقفان', 'few' => 'مواقف', 'many' => 'موقفاً'])];
        }
        if ($focus !== false) {
            $km = TransitLines::kilometres($lines[$focus]['points']);
            if ($km >= 0.5) {
                $pills[] = ['label' => 'نحو '.($km < 10 ? number_format($km, 1) : (string) round($km)).' كم'];
            }
        }

        // Without its geometry the renderer draws the section icon instead.
        $art = ['type' => 'route', 'colour' => $colour, 'icon' => 'transit'];
        if ($focus !== false) {
            $art += [
                'lines' => array_map(fn (array $line) => ['colour' => $line['colour'], 'points' => $line['points']], $lines),
                'focus' => $focus,
                'stops' => $stops,
            ];
        }

        return new RecordCard(self::cardType(), (string) $route->id, [
            'kind' => 'split',
            'url' => $this->address('/transit/city/'.$route->city_id),
            'kicker' => ['icon' => 'transit', 'label' => 'ترانزيت سوريا'],
            'pills' => $pills,
            'title' => $route->name_ar,
            'art' => $art,
        ]);
    }

    /** The colour the map draws this route in: the shared palette, wrapped. */
    private static function routeColour(int $colorIndex): string
    {
        $palette = Facts::transit()['route_palette'];

        return $palette[abs($colorIndex) % count($palette)];
    }
}
