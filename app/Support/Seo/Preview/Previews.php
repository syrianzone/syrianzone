<?php

namespace App\Support\Seo\Preview;

use App\Support\Seo\Og\CardSource;
use App\Support\Seo\Preview\Resolvers\AbroadCountryPreview;
use App\Support\Seo\Preview\Resolvers\AmanPreview;
use App\Support\Seo\Preview\Resolvers\AtlasPreview;
use App\Support\Seo\Preview\Resolvers\CodexProjectPreview;
use App\Support\Seo\Preview\Resolvers\CompassSharePreview;
use App\Support\Seo\Preview\Resolvers\CrossingPreview;
use App\Support\Seo\Preview\Resolvers\CurrencyPreview;
use App\Support\Seo\Preview\Resolvers\EmergencyAlertPreview;
use App\Support\Seo\Preview\Resolvers\GharsPlantPreview;
use App\Support\Seo\Preview\Resolvers\GovAppPreview;
use App\Support\Seo\Preview\Resolvers\GovernoratePreview;
use App\Support\Seo\Preview\Resolvers\GovtOfficialPreview;
use App\Support\Seo\Preview\Resolvers\GovWebSitePreview;
use App\Support\Seo\Preview\Resolvers\GuessWhoRoomPreview;
use App\Support\Seo\Preview\Resolvers\HouseMemberPreview;
use App\Support\Seo\Preview\Resolvers\JobsPreview;
use App\Support\Seo\Preview\Resolvers\MealPlanSharedPreview;
use App\Support\Seo\Preview\Resolvers\MinistryPreview;
use App\Support\Seo\Preview\Resolvers\PhonebookPreview;
use App\Support\Seo\Preview\Resolvers\PlaceHubPreview;
use App\Support\Seo\Preview\Resolvers\PlacePreview;
use App\Support\Seo\Preview\Resolvers\PollPreview;
use App\Support\Seo\Preview\Resolvers\PrayerCityPreview;
use App\Support\Seo\Preview\Resolvers\PrioritiesSharePreview;
use App\Support\Seo\Preview\Resolvers\PromisePreview;
use App\Support\Seo\Preview\Resolvers\RamadanCityPreview;
use App\Support\Seo\Preview\Resolvers\RecipeAuthorPreview;
use App\Support\Seo\Preview\Resolvers\RecipeCityPreview;
use App\Support\Seo\Preview\Resolvers\RecipeListPreview;
use App\Support\Seo\Preview\Resolvers\RecipePreview;
use App\Support\Seo\Preview\Resolvers\RoznamaPreview;
use App\Support\Seo\Preview\Resolvers\SyIdPreview;
use App\Support\Seo\Preview\Resolvers\SyOfficialPreview;
use App\Support\Seo\Preview\Resolvers\TownPreview;
use App\Support\Seo\Preview\Resolvers\TransitCityPreview;
use App\Support\Seo\Preview\Resolvers\TransitRoutePreview;
use App\Support\Seo\Preview\Resolvers\UniversityPreview;
use App\Support\Seo\Preview\Resolvers\WildSpeciesPreview;
use Illuminate\Http\Request;

/** The registry of preview resolvers for database-backed pages. */
final class Previews
{
    /**
     * Every resolver, tried in order; the first one that recognises a request
     * wins. Register a new record type here.
     *
     * @var list<class-string<PreviewResolver>>
     */
    public const RESOLVERS = [
        PromisePreview::class,
        GovtOfficialPreview::class,
        MinistryPreview::class,
        GovWebSitePreview::class,
        GovAppPreview::class,
        HouseMemberPreview::class,
        PlaceHubPreview::class,
        PlacePreview::class,
        PollPreview::class,
        TransitRoutePreview::class, // before the city: same path, with ?route=
        TransitCityPreview::class,
        CrossingPreview::class,
        EmergencyAlertPreview::class,
        WildSpeciesPreview::class,
        GharsPlantPreview::class,
        UniversityPreview::class,
        CodexProjectPreview::class,
        GovernoratePreview::class,
        AtlasPreview::class,
        TownPreview::class,
        PrayerCityPreview::class,
        RamadanCityPreview::class,
        RoznamaPreview::class,
        GuessWhoRoomPreview::class,
        CompassSharePreview::class,
        PrioritiesSharePreview::class,
        SyIdPreview::class,
        SyOfficialPreview::class,
        CurrencyPreview::class,
        PhonebookPreview::class,
        AbroadCountryPreview::class,
        JobsPreview::class,
        AmanPreview::class,
        RecipeCityPreview::class,
        RecipeListPreview::class,
        RecipeAuthorPreview::class,
        MealPlanSharedPreview::class,
        RecipePreview::class,
    ];

    /**
     * The preview for a request, or null when no resolver claims it. A lookup
     * that throws (a missing table, a bad identifier) must never break the page
     * it decorates, so it counts as "no preview".
     */
    public static function resolve(Request $request, string $path): ?Preview
    {
        foreach (self::RESOLVERS as $resolver) {
            try {
                $preview = app($resolver)->resolve($request, $path);
            } catch (\Throwable $e) {
                report($e);

                continue;
            }

            if ($preview !== null) {
                return $preview;
            }
        }

        return null;
    }

    /** The resolver that draws cards of the given type, if any. */
    public static function cardSource(string $type): ?CardSource
    {
        foreach (self::RESOLVERS as $resolver) {
            if (is_subclass_of($resolver, CardSource::class) && $resolver::cardType() === $type) {
                return app($resolver);
            }
        }

        return null;
    }
}
