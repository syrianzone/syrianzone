<?php

namespace App\Services\Ghars;

use App\Support\Facts;

/**
 * The machine-checkable sourcing, horticultural and attribution rules of
 * docs/modules/ghars.md, applied to one plant record. Both GharsImporter and
 * GharsDataTest run through this class so there is one statement of the rules.
 */
final class GharsRules
{
    public const CATEGORIES = ['herbs', 'flowers', 'trees', 'climbers', 'indoor', 'succulents', 'vegetables'];

    public const ORIGINS = ['native', 'traditional', 'introduced'];

    public const CLIMATE_ZONES = ['coastal', 'inland', 'mountain', 'steppe'];

    public const SPACES = ['indoor', 'window', 'balcony', 'rooftop', 'garden'];

    public const SUNLIGHT = ['full', 'partial', 'shade'];

    public const WATER_NEEDS = ['low', 'medium', 'high'];

    public const CARE_LEVELS = ['beginner', 'intermediate', 'advanced'];

    public const DROUGHT_TOLERANCE = ['low', 'medium', 'high'];

    public const LIFESPANS = ['annual', 'perennial'];

    /** Sub-paths reserved under `/ghars/*` so no plant slug can shadow them. */
    public const RESERVED_SLUGS = ['advisor', 'campaigns', 'vegetation'];

    public const SLUG = '/^[a-z0-9]+(?:-[a-z0-9]+)*$/';

    /** CC0, public domain, and CC BY / BY-SA in any version or national port. */
    public const LICENSE = '/^(CC0 1\.0|Public domain|CC BY(-SA)? \d\.\d( [a-z]{2})?)$/';

    /**
     * Every rule the record breaks, as actionable sentences. Empty when valid.
     *
     * @param  array<string, mixed>  $record
     * @return list<string>
     */
    public function errors(array $record): array
    {
        $errors = [];
        $string = fn (string $key): bool => isset($record[$key]) && is_string($record[$key]) && trim($record[$key]) !== '';

        foreach (['slug', 'nameAr', 'nameEn', 'scientific', 'family', 'category', 'originInSyria', 'summaryAr', 'lastReviewed'] as $key) {
            if (! $string($key)) {
                $errors[] = "{$key} is required and must be a non-empty string.";
            }
        }
        if (array_key_exists('syriaNoteAr', $record) && ! $string('syriaNoteAr')) {
            $errors[] = 'syriaNoteAr, when present, must be a non-empty string.';
        }

        if ($string('slug')) {
            if (! preg_match(self::SLUG, $record['slug'])) {
                $errors[] = 'slug must be lowercase English words joined by single dashes, e.g. "syrian-oregano".';
            } elseif (in_array($record['slug'], self::RESERVED_SLUGS, true)) {
                $errors[] = "slug \"{$record['slug']}\" is reserved for a sub-page.";
            }
        }
        if ($string('category') && ! in_array($record['category'], self::CATEGORIES, true)) {
            $errors[] = 'category must be one of: '.implode(', ', self::CATEGORIES).'.';
        }
        if ($string('originInSyria') && ! in_array($record['originInSyria'], self::ORIGINS, true)) {
            $errors[] = 'originInSyria must be one of: '.implode(', ', self::ORIGINS).'.';
        }
        if (! isset($record['gbifKey']) || ! is_int($record['gbifKey']) || $record['gbifKey'] <= 0) {
            $errors[] = 'gbifKey must be a positive integer.';
        }
        if (array_key_exists('powoId', $record) && $record['powoId'] !== null && (! is_string($record['powoId']) || trim($record['powoId']) === '')) {
            $errors[] = 'powoId must be null or a non-empty string.';
        }
        if ($string('lastReviewed')) {
            $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $record['lastReviewed']);
            if ($date === false || $date->format('Y-m-d') !== $record['lastReviewed']) {
                $errors[] = 'lastReviewed must be a date written YYYY-MM-DD.';
            } elseif ($date > new \DateTimeImmutable('tomorrow')) {
                $errors[] = 'lastReviewed cannot be in the future.';
            }
        }

        $errors = [
            ...$errors,
            ...$this->listErrors($record),
            ...$this->climateErrors($record),
            ...$this->careErrors($record),
            ...$this->imageErrors($record),
        ];

        $sources = is_array($record['sources'] ?? null) ? $record['sources'] : [];
        if (! array_is_list($sources)) {
            $errors[] = 'sources must be a list (a JSON array), not an object.';
            $sources = [];
        }
        if (count($sources) < 2) {
            $errors[] = 'sources must list at least two open or partner sources.';
        }
        foreach ($sources as $i => $source) {
            if (! is_array($source) || trim((string) ($source['title'] ?? '')) === '' || ! str_starts_with((string) ($source['url'] ?? ''), 'https://')) {
                $errors[] = "sources[{$i}] needs a non-empty title and an https:// url.";
            } elseif ($this->isWikipedia((string) $source['url'])) {
                $errors[] = "sources[{$i}] is Wikipedia, which is never cited: cite the primary source it points to.";
            }
            if (is_array($source) && array_key_exists('partner', $source) && (! is_string($source['partner']) || trim($source['partner']) === '')) {
                $errors[] = "sources[{$i}].partner, when present, must be a non-empty string.";
            }
        }

        return [...$errors, ...$this->citationErrors($record, count($sources))];
    }

    /**
     * @param  array<string, mixed>  $record
     * @return list<string>
     */
    private function listErrors(array $record): array
    {
        $errors = [];

        foreach (['altNamesAr', 'climateZones', 'governorates'] as $key) {
            if (! is_array($record[$key] ?? null) || ! array_is_list($record[$key])) {
                $errors[] = "{$key} must be a list.";

                continue;
            }
            foreach ($record[$key] as $value) {
                if (! is_string($value) || trim($value) === '') {
                    $errors[] = "{$key} may only hold non-empty strings.";

                    break;
                }
            }
        }

        $zones = is_array($record['climateZones'] ?? null) ? $record['climateZones'] : [];
        if ($zones === []) {
            $errors[] = 'climateZones must name at least one Syrian climate zone.';
        }
        foreach ($zones as $zone) {
            if (! in_array($zone, self::CLIMATE_ZONES, true)) {
                $errors[] = 'climateZones may only hold: '.implode(', ', self::CLIMATE_ZONES).'.';

                break;
            }
        }

        $known = array_column(Facts::governorates(), 'id');
        foreach (is_array($record['governorates'] ?? null) ? $record['governorates'] : [] as $id) {
            if (! in_array($id, $known, true)) {
                $errors[] = "governorates: \"{$id}\" is not a governorate id. Valid ids: ".implode(', ', $known).'.';
            }
        }

        return $errors;
    }

    /**
     * @param  array<string, mixed>  $record
     * @return list<string>
     */
    private function climateErrors(array $record): array
    {
        $climate = $record['climate'] ?? null;
        if (! is_array($climate)) {
            return ['climate must be an object with temperature bounds, frostTolerant and droughtTolerance.'];
        }

        $errors = [];
        foreach (['tempMinC', 'tempOptimalMinC', 'tempOptimalMaxC', 'tempMaxC'] as $k) {
            if (! isset($climate[$k]) || ! is_int($climate[$k])) {
                $errors[] = "climate.{$k} must be an integer.";
            }
        }
        if (isset($climate['tempMinC'], $climate['tempOptimalMinC'], $climate['tempOptimalMaxC'], $climate['tempMaxC'])
            && is_int($climate['tempMinC']) && is_int($climate['tempOptimalMinC'])
            && is_int($climate['tempOptimalMaxC']) && is_int($climate['tempMaxC'])) {
            if (! ($climate['tempMinC'] <= $climate['tempOptimalMinC']
                && $climate['tempOptimalMinC'] < $climate['tempOptimalMaxC']
                && $climate['tempOptimalMaxC'] <= $climate['tempMaxC'])) {
                $errors[] = 'climate temperatures must satisfy tempMinC <= tempOptimalMinC < tempOptimalMaxC <= tempMaxC.';
            }
        }
        if (! is_bool($climate['frostTolerant'] ?? null)) {
            $errors[] = 'climate.frostTolerant must be a boolean.';
        }
        if (! in_array($climate['droughtTolerance'] ?? null, self::DROUGHT_TOLERANCE, true)) {
            $errors[] = 'climate.droughtTolerance must be one of: '.implode(', ', self::DROUGHT_TOLERANCE).'.';
        }

        return $errors;
    }

    /**
     * @param  array<string, mixed>  $record
     * @return list<string>
     */
    private function careErrors(array $record): array
    {
        $care = $record['care'] ?? null;
        if (! is_array($care)) {
            return ['care must be an object describing spaces, sunlight, water, difficulty and calendar.'];
        }

        $errors = [];
        $spaces = $care['spaces'] ?? null;
        if (! is_array($spaces) || ! array_is_list($spaces) || $spaces === []) {
            $errors[] = 'care.spaces must be a non-empty list.';
        } else {
            foreach ($spaces as $s) {
                if (! in_array($s, self::SPACES, true)) {
                    $errors[] = 'care.spaces may only hold: '.implode(', ', self::SPACES).'.';
                    break;
                }
            }
        }

        $sunlight = $care['sunlight'] ?? null;
        if (! is_array($sunlight) || ! array_is_list($sunlight) || $sunlight === []) {
            $errors[] = 'care.sunlight must be a non-empty list.';
        } else {
            foreach ($sunlight as $s) {
                if (! in_array($s, self::SUNLIGHT, true)) {
                    $errors[] = 'care.sunlight may only hold: '.implode(', ', self::SUNLIGHT).'.';
                    break;
                }
            }
        }

        if (! in_array($care['waterNeed'] ?? null, self::WATER_NEEDS, true)) {
            $errors[] = 'care.waterNeed must be one of: '.implode(', ', self::WATER_NEEDS).'.';
        }
        if (! in_array($care['careLevel'] ?? null, self::CARE_LEVELS, true)) {
            $errors[] = 'care.careLevel must be one of: '.implode(', ', self::CARE_LEVELS).'.';
        }
        if (! in_array($care['lifespan'] ?? null, self::LIFESPANS, true)) {
            $errors[] = 'care.lifespan must be one of: '.implode(', ', self::LIFESPANS).'.';
        }
        if (! is_bool($care['potFriendly'] ?? null)) {
            $errors[] = 'care.potFriendly must be a boolean.';
        }
        if (! array_key_exists('minPotDepthCm', $care) || ($care['minPotDepthCm'] !== null && (! is_int($care['minPotDepthCm']) || $care['minPotDepthCm'] <= 0))) {
            $errors[] = 'care.minPotDepthCm must be null or a positive integer.';
        }
        if (! is_bool($care['petAndChildSafe'] ?? null)) {
            $errors[] = 'care.petAndChildSafe must be a boolean.';
        }
        if (($care['petAndChildSafe'] ?? true) === false && trim((string) ($care['toxicityNoteAr'] ?? '')) === '') {
            $errors[] = 'care.toxicityNoteAr is required whenever care.petAndChildSafe is false.';
        }

        foreach (['plantingMonths', 'bloomOrHarvestMonths'] as $monthKey) {
            $months = $care[$monthKey] ?? null;
            if (! is_array($months) || ! array_is_list($months) || $months === []) {
                $errors[] = "care.{$monthKey} must be a non-empty list of months (1..12).";

                continue;
            }
            foreach ($months as $m) {
                if (! is_int($m) || $m < 1 || $m > 12) {
                    $errors[] = "care.{$monthKey} may only hold integers between 1 and 12.";

                    break;
                }
            }
        }

        return $errors;
    }

    /**
     * @param  array<string, mixed>  $record
     * @return list<string>
     */
    private function imageErrors(array $record): array
    {
        $image = $record['image'] ?? null;
        if (! is_array($image)) {
            return ['image must be an object with commonsFile, author, license, licenseUrl, captionAr and r2Key.'];
        }

        $errors = [];
        $file = (string) ($image['commonsFile'] ?? '');
        if (trim($file) === '' || str_starts_with($file, 'File:')) {
            $errors[] = 'image.commonsFile must be the Commons file name without the "File:" prefix.';
        }
        if (trim((string) ($image['author'] ?? '')) === '') {
            $errors[] = 'image.author is required, copied from the Commons file page.';
        }
        if (trim((string) ($image['captionAr'] ?? '')) === '') {
            $errors[] = 'image.captionAr is required.';
        }
        $license = (string) ($image['license'] ?? '');
        if (! preg_match(self::LICENSE, $license)) {
            $errors[] = 'image.license must be CC0 1.0, Public domain, or a CC BY / CC BY-SA version, exactly as Commons writes it.';
        } elseif ($license === 'Public domain' && ($image['licenseUrl'] ?? null) !== null) {
            $errors[] = 'image.licenseUrl must be null for a public-domain photo.';
        } elseif ($license !== 'Public domain' && ! str_starts_with((string) ($image['licenseUrl'] ?? ''), 'https://')) {
            $errors[] = 'image.licenseUrl must be the https:// link of the license.';
        }
        if (! array_key_exists('r2Key', $image) || ($image['r2Key'] !== null && ! is_string($image['r2Key']))) {
            $errors[] = 'image.r2Key must be present: null until ghars:mirror-images copies the photo.';
        }

        return $errors;
    }

    /** Any Wikipedia language edition, including its mobile site. */
    private function isWikipedia(string $url): bool
    {
        $host = strtolower((string) parse_url($url, PHP_URL_HOST));

        return $host === 'wikipedia.org' || str_ends_with($host, '.wikipedia.org');
    }

    /**
     * Every statement cites at least one of the plant's own sources.
     *
     * @param  array<string, mixed>  $record
     * @return list<string>
     */
    private function citationErrors(array $record, int $count): array
    {
        $errors = [];
        $statements = ['summaryAr' => [['text' => $record['summaryAr'] ?? '', 'sources' => $record['summarySources'] ?? null]]];
        foreach (['careTipsAr', 'commonMistakesAr'] as $key) {
            if (! is_array($record[$key] ?? null) || ! array_is_list($record[$key])) {
                $errors[] = "{$key} must be a list of {text, sources} items.";

                continue;
            }
            $statements[$key] = $record[$key];
        }
        if (($statements['careTipsAr'] ?? []) === []) {
            $errors[] = 'careTipsAr must hold at least one tip.';
        }

        foreach ($statements as $key => $items) {
            foreach ($items as $i => $item) {
                $where = $key === 'summaryAr' ? 'summarySources' : "{$key}[{$i}]";
                if (! is_array($item) || ! is_string($item['text'] ?? null) || trim($item['text']) === '') {
                    $errors[] = "{$where}: the statement text is empty.";

                    continue;
                }
                $cited = $item['sources'] ?? null;
                if (is_array($cited) && ! array_is_list($cited)) {
                    $errors[] = "{$where}: the cited sources must be a list of indexes (a JSON array), not an object.";

                    continue;
                }
                if (! is_array($cited) || $cited === []) {
                    $errors[] = "{$where}: every statement must cite at least one source by its index.";

                    continue;
                }
                foreach ($cited as $index) {
                    if (! is_int($index) || $index < 0 || $index >= $count) {
                        $errors[] = "{$where}: source index ".json_encode($index).' does not exist (the plant lists '.$count.' sources, indexed from 0).';
                    }
                }
            }
        }

        return $errors;
    }
}
