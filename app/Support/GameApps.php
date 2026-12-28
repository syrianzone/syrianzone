<?php

namespace App\Support;

use App\Support\Seo\Pages;

/**
 * The games that a phone can install as apps of their own: the ones with an
 * `app` in resources/data/games.json. See docs/modules/pwa.md, "Game apps".
 */
final class GameApps
{
    /** Art changes with the icon's name, because /assets is cached for a day. */
    private const ART = '/assets/games/apps/';

    /** @return list<array{title: string, path: string, color: string, art: string}> */
    public static function all(): array
    {
        $apps = [];
        foreach (Facts::json('games') as $game) {
            if (isset($game['app'])) {
                $apps[] = [
                    'title' => $game['title'],
                    'path' => $game['href'] ?? "/games/{$game['slug']}",
                    'color' => $game['app']['color'],
                    'art' => self::ART.$game['app']['icon'],
                ];
            }
        }

        return $apps;
    }

    /**
     * The app a page belongs to: a game's page, and every page under it.
     *
     * @return array{title: string, path: string, color: string, art: string}|null
     */
    public static function at(string $path): ?array
    {
        $path = '/'.trim($path, '/');
        foreach (self::all() as $app) {
            if ($path === $app['path'] || str_starts_with($path, $app['path'].'/')) {
                return $app;
            }
        }

        return null;
    }

    /**
     * Its scope is its own path. With `/` it would also take every other link
     * to the site, and no second game could be installed beside it.
     *
     * @param  array{title: string, path: string, color: string, art: string}  $app
     * @return array<string, mixed>
     */
    public static function manifest(array $app): array
    {
        $icon = static fn (int $size, string $purpose): array => [
            'src' => $app['art'].($purpose === 'maskable' ? '-maskable' : '')."-{$size}.png",
            'sizes' => "{$size}x{$size}",
            'type' => 'image/png',
            'purpose' => $purpose,
        ];
        $screenshot = static fn (int $number): array => [
            'src' => "{$app['art']}-shot-{$number}.jpg",
            'sizes' => '780x1688',
            'type' => 'image/jpeg',
            'form_factor' => 'narrow',
        ];

        return [
            'id' => $app['path'],
            'name' => $app['title'],
            'short_name' => $app['title'],
            'description' => Pages::get($app['path'])['description'] ?? '',
            'dir' => 'rtl',
            'lang' => 'ar',
            'start_url' => $app['path'],
            'scope' => $app['path'],
            'display' => 'standalone',
            'background_color' => $app['color'],
            'theme_color' => $app['color'],
            'categories' => ['games'],
            'icons' => [$icon(192, 'any'), $icon(192, 'maskable'), $icon(512, 'any'), $icon(512, 'maskable')],
            'screenshots' => [$screenshot(1), $screenshot(2)],
        ];
    }
}
