<?php

use App\Models\Atlas\AtlasValue;
use App\Services\Atlas\AtlasCache;
use App\Services\Atlas\AtlasData;
use App\Services\Atlas\Import\AdminDivisionsImporter;
use App\Services\Atlas\Import\DtmImporter;
use App\Services\Atlas\Import\RainfallImporter;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;

/*
|--------------------------------------------------------------------------
| AtlasData: what the pages and the API read
|--------------------------------------------------------------------------
|
| Against tests/Fixtures/atlas/ (Aleppo with two districts, Damascus, one
| DTM round of five locations, three dekads of rainfall). The real
| snapshots are covered by AtlasImportSnapshotsTest.
|
*/

function importAtlasDataFixture(): void
{
    (new AdminDivisionsImporter(DATASET_FIXTURE))->import();
    (new DtmImporter(DATASET_FIXTURE))->import();
    (new RainfallImporter(DATASET_FIXTURE))->import();
}

beforeEach(function () {
    Cache::flush();
});

describe('on an empty database', function () {
    it('answers nothing, and caches nothing', function () {
        $atlas = app(AtlasData::class);

        expect($atlas->population('aleppo'))->toBeNull()
            ->and($atlas->populations())->toBe([])
            ->and($atlas->unit('gov:aleppo'))->toBeNull()
            ->and($atlas->history('population_total', 'gov:aleppo'))->toBe([]);

        $summary = $atlas->summary();
        expect($summary['units'])->toBe([])
            ->and($summary['datasets'])->toBe([])
            ->and(json_encode($summary['values']))->toBe('{}');

        expect(Cache::has(AtlasCache::SUMMARY))->toBeFalse()
            ->and(Cache::has(AtlasCache::POPULATION))->toBeFalse();
    });

    it('answers nothing when the atlas tables are missing', function () {
        Schema::drop('atlas_values');

        expect(app(AtlasData::class)->populations())->toBe([])
            ->and(app(AtlasData::class)->summary()['units'])->toBe([]);
    });
});

describe('after an import', function () {
    beforeEach(fn () => importAtlasDataFixture());

    it('gives a governorate its DTM population with the round\'s citation', function () {
        expect(app(AtlasData::class)->population('aleppo'))->toBe([
            'value' => 4135,
            'as_of' => '2026-01',
            'dataset' => [
                'source' => 'dtm-baseline',
                'version' => 'round-1',
                'publisher_ar' => 'مصفوفة تتبع النزوح في المنظمة الدولية للهجرة',
                'title_ar' => 'تقييم خط الأساس في سوريا، الجولة 1 (كانون الثاني 2026)',
                'landing_url' => 'https://example.org/dtm',
                'licence' => 'CC BY',
                'reference_period' => '2026-01',
                'published_at' => '2026-03-01',
                'caveat_ar' => 'تقديرات وليست تعداداً سكانياً، والمجموع الوطني أعلى من تقدير الأمم المتحدة لعدد السكان.',
            ],
        ]);
        expect(app(AtlasData::class)->population('homs'))->toBeNull();
        expect(array_keys(app(AtlasData::class)->populations()))->toEqualCanonicalizing(['damascus', 'aleppo']);
    });

    it('summarises the current datasets, measures, units and values', function () {
        $summary = app(AtlasData::class)->summary();

        expect(array_column($summary['datasets'], 'source'))->toBe(['admin-divisions', 'dtm-baseline', 'wfp-rainfall'])
            ->and($summary['as_of'])->toBe(max(array_column($summary['datasets'], 'retrieved_at')));

        expect(collect($summary['indicators'])->firstWhere('key', 'population_total'))
            ->toMatchArray(['group' => 'population', 'source' => 'dtm-baseline', 'kind' => 'count', 'scale' => 'sequential', 'decimals' => 0])
            ->and(collect($summary['indicators'])->firstWhere('key', 'rainfall_pct_normal')['breaks'])
            ->toBe(['governorate' => [60, 85, 115, 140], 'district' => [60, 85, 115, 140]]);

        // Governorates first, then districts, each in the official order.
        $levels = array_column($summary['units'], 'level');
        expect($levels)->toBe([...array_fill(0, count(array_filter($levels, fn ($l) => $l === 'governorate')), 'governorate'), ...array_fill(0, count(array_filter($levels, fn ($l) => $l === 'district')), 'district')])
            ->and(collect($summary['units'])->firstWhere('id', 'dist:aleppo/al-atarib'))->toMatchArray(['governorate_id' => 'aleppo', 'level' => 'district']);

        $values = json_decode(json_encode($summary['values']), true);
        expect($values['population_total'])->toBe(['dist:aleppo/al-atarib' => 1185, 'dist:aleppo/jebel-saman' => 2950, 'dist:damascus' => 1300, 'gov:aleppo' => 4135, 'gov:damascus' => 1300])
            // Rounded to the measure's decimals: idp_share has one.
            ->and($values['idp_share']['gov:damascus'])->toBe(15.4)
            ->and(collect($summary['units'])->firstWhere('id', 'dist:aleppo/al-atarib')['admin'])->not->toHaveKey('nahiyas')
            ->and(app(AtlasData::class)->unit('dist:aleppo/al-atarib')['unit']['admin'])->toHaveKey('nahiyas');
    });

    it('marks the values a unit carries from its parent', function () {
        $estimated = json_decode(json_encode(app(AtlasData::class)->summary()['estimated']), true);
        $stored = AtlasValue::query()->whereNotNull('estimated_from')->whereHas('dataset', fn ($q) => $q->where('is_current', true))->get();

        expect($stored)->not->toBeEmpty();
        foreach ($stored as $value) {
            expect($estimated[$value->indicator_key][$value->unit_id])->toBe($value->estimated_from);
        }
    });

    it('caches the summary until the next import', function () {
        app(AtlasData::class)->summary();
        app(AtlasData::class)->populations();
        expect(Cache::has(AtlasCache::SUMMARY))->toBeTrue()
            ->and(Cache::has(AtlasCache::POPULATION))->toBeTrue();
        $generation = AtlasCache::generation();

        (new DtmImporter(DATASET_FIXTURE))->import(force: true);

        expect(Cache::has(AtlasCache::SUMMARY))->toBeFalse()
            ->and(Cache::has(AtlasCache::POPULATION))->toBeFalse()
            ->and(AtlasCache::generation())->toBe($generation + 1);
    });

    it('does not repopulate the cache when an import lands during a build', function () {
        $key = 'atlas:race';
        $remember = new ReflectionMethod(AtlasData::class, 'remember');

        // The build reads the old release; the import finishes before it puts.
        $result = $remember->invoke(app(AtlasData::class), $key, function () {
            AtlasCache::forget();

            return ['old' => true];
        }, [], fn (array $built) => $built === []);

        expect($result)->toBe(['old' => true])
            ->and(Cache::has($key))->toBeFalse();
    });

    it('gives one unit every figure with the dataset it comes from', function () {
        $unit = app(AtlasData::class)->unit('gov:damascus');

        expect($unit['unit'])->toMatchArray(['id' => 'gov:damascus', 'level' => 'governorate'])
            ->and(collect($unit['values'])->firstWhere('indicator', 'population_total'))->toMatchArray(['value' => 1300, 'label_ar' => 'عدد السكان (تقدير)', 'estimated_from' => null]);

        $cited = array_column($unit['datasets'], 'id');
        foreach ($unit['values'] as $value) {
            expect($cited)->toContain($value['dataset_id']);
        }
        foreach ($unit['datasets'] as $dataset) {
            // The real snapshots' dates are checked in AtlasImportSnapshotsTest; the fixture's admin report has none.
            expect($dataset['landing_url'])->toStartWith('https://')
                ->and($dataset['licence'])->not->toBeEmpty();
        }

        expect(app(AtlasData::class)->unit('gov:nowhere'))->toBeNull();
    });

    it('keeps every round in the history, oldest first', function () {
        $dir = datasetFixture(fn (string $dir) => addDtmRound($dir, 1.1, fn (array $row) => true));
        try {
            (new DtmImporter($dir))->import();
        } finally {
            File::deleteDirectory($dir);
        }

        expect(app(AtlasData::class)->history('population_total', 'gov:aleppo'))->toBe([
            ['version' => 'round-1', 'reference_period' => '2026-01', 'published_at' => '2026-03-01', 'is_current' => false, 'value' => 4135, 'estimated_from' => null],
            ['version' => 'round-2', 'reference_period' => '2026-02', 'published_at' => '2026-03-01', 'is_current' => true, 'value' => 4549, 'estimated_from' => null],
        ]);
        expect(app(AtlasData::class)->population('aleppo')['value'])->toBe(4549);
    });
});
