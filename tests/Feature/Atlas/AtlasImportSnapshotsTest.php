<?php

use App\Models\Atlas\AtlasAdmin3;
use App\Models\Atlas\AtlasDataset;
use App\Models\Atlas\AtlasIndicator;
use App\Models\Atlas\AtlasUnit;
use App\Models\Atlas\AtlasValue;
use App\Services\Atlas\AtlasData;
use Database\Seeders\AtlasSeeder;

/*
|--------------------------------------------------------------------------
| The committed atlas snapshots import cleanly
|--------------------------------------------------------------------------
|
| `atlas:import all` on the real files in storage/app/seed_data/atlas/: the
| official report's 70 districts in the 14 governorates, every OCHA
| sub-district assigned once, and the national counts of 30 July 2025; DTM
| Round 20's national totals at both levels; rainfall for every unit; and
| the climate of the 14 capitals.
|
*/

beforeEach(function () {
    $this->seed(AtlasSeeder::class);
});

it('loads 14 governorates and 70 official districts plus Damascus', function () {
    expect(AtlasUnit::query()->where('level', 'governorate')->count())->toBe(14)
        ->and(AtlasUnit::query()->where('level', 'district')->count())->toBe(71)
        ->and(AtlasUnit::query()->whereKey('dist:damascus')->exists())->toBeTrue();

    $perGovernorate = AtlasUnit::query()->where('level', 'district')->where('governorate_id', '!=', 'damascus')
        ->selectRaw('governorate_id, count(*) as n')->groupBy('governorate_id')->pluck('n', 'governorate_id')->all();
    $expected = AtlasUnit::query()->where('level', 'governorate')->get()
        ->mapWithKeys(fn (AtlasUnit $unit) => [$unit->governorate_id => $unit->admin['counts']['districts']])->filter()->all();
    ksort($perGovernorate);
    ksort($expected);

    expect($perGovernorate)->toBe($expected);
});

it('reproduces the national row: 70 / 300 / 158 / 573 / 725', function () {
    $governorates = AtlasUnit::query()->where('level', 'governorate')->get();
    $sum = fn (string $key) => $governorates->sum(fn (AtlasUnit $unit) => $unit->admin['counts'][$key]);

    expect([$sum('districts'), $sum('subdistricts'), $sum('cities'), $sum('towns'), $sum('municipalities')])
        ->toBe([70, 300, 158, 573, 725]);

    $districts = AtlasUnit::query()->where('level', 'district')->whereKeyNot('dist:damascus')->get();
    expect($districts->sum(fn (AtlasUnit $unit) => count($unit->admin['nahiyas'])))->toBe(300);

    // The Golan displaced units are Quneitra's, never counted in the district they sit in.
    $displaced = AtlasUnit::query()->findOrFail('gov:quneitra')->admin['displaced_units'];
    expect($displaced)->toHaveCount(12)
        ->and($districts->sum(fn (AtlasUnit $unit) => $unit->admin['counts']['towns']) + collect($displaced)->where('class', 'town')->count())->toBe(573)
        ->and($districts->sum(fn (AtlasUnit $unit) => $unit->admin['counts']['municipalities']) + collect($displaced)->where('class', 'municipality')->count())->toBe(725);
});

it('assigns every one of the 272 OCHA sub-districts exactly once', function () {
    expect(AtlasAdmin3::query()->count())->toBe(272)
        ->and(AtlasAdmin3::query()->where('split', true)->pluck('pcode')->all())->toBe(['SY050200']);

    // Every district is drawn from at least one OCHA sub-district.
    $empty = AtlasUnit::query()->where('level', 'district')->get()
        ->filter(fn (AtlasUnit $unit) => ! AtlasAdmin3::query()->where('district_id', $unit->id)->exists()
            && ! AtlasAdmin3::query()->where('split_with', 'like', "%{$unit->id}\"%")->exists())
        ->keys()->all();
    expect($empty)->toBe([]);
});

it('records the new districts the way the report and doc 03 describe them', function () {
    $new = AtlasUnit::query()->where('status', 'new')->orderBy('sort_order')->pluck('name_ar')->all();

    expect($new)->toBe(['دير حافر', 'الأتارب', 'قدسيا', 'تلدو', 'تل سلحب', 'خان شيخون', 'الشدادي', 'نوى', 'بصرى الشام'])
        ->and(AtlasUnit::query()->findOrFail('dist:hama/al-ghab')->status)->toBe('reconstituted')
        ->and(AtlasUnit::query()->findOrFail('dist:tartus/banyas')->carved_from)->toBe(['SY1006'])
        ->and(AtlasUnit::query()->findOrFail('dist:rural-damascus/qudsaya')->carved_from)->toBe(['SY0301', 'SY0307']);
});

it('cites the report as one current dataset', function () {
    $dataset = AtlasDataset::query()->where('source', 'admin-divisions')->sole();

    expect($dataset->source)->toBe('admin-divisions')
        ->and($dataset->version)->toBe('2025-07-30')
        ->and($dataset->is_current)->toBeTrue()
        ->and($dataset->landing_url)->toStartWith('https://app.powerbi.com/view?r=')
        ->and($dataset->title_ar)->toBe('التقسيمات الإدارية في الجمهورية العربية السورية');
});

it('is a no-op the second time', function () {
    $this->artisan('atlas:import', ['source' => 'all'])
        ->expectsOutputToContain('already imported, unchanged')
        ->assertSuccessful();
});

it('reproduces DTM Round 20: 28,418,563 people, 5,646,202 IDPs, 2,258,714 IDP returnees, 1,434,042 arrivals', function () {
    $dataset = AtlasDataset::query()->where('source', 'dtm-baseline')->where('is_current', true)->sole();
    expect($dataset->version)->toBe('round-20')
        ->and($dataset->is_current)->toBeTrue()
        ->and($dataset->reference_period)->toBe('2026-09')
        ->and($dataset->title_ar)->toBe('تقييم خط الأساس في سوريا، الجولة 20 (أيلول 2026)');

    $sum = fn (string $indicator, string $level) => (int) round(AtlasValue::query()
        ->where('dataset_id', $dataset->id)->where('indicator_key', $indicator)
        ->whereIn('unit_id', AtlasUnit::query()->where('level', $level)->select('id'))->sum('value'));

    foreach (['governorate', 'district'] as $level) {
        expect([$sum('population_total', $level), $sum('idps', $level), $sum('idp_returnees', $level), $sum('abroad_arrivals', $level)])
            ->toBe([28418563, 5646202, 2258714, 1434042]);
    }

    // Every unit has a figure, and the doc 04 examples hold.
    expect(AtlasValue::query()->where('dataset_id', $dataset->id)->where('indicator_key', 'population_total')->count())->toBe(85);
    $population = AtlasValue::query()->where('dataset_id', $dataset->id)->where('indicator_key', 'population_total')->pluck('value', 'unit_id');
    expect(round($population['gov:rural-damascus'] / 1e6, 2))->toBe(6.04)
        ->and(round($population['gov:aleppo'] / 1e6, 2))->toBe(5.88)
        ->and(round($population['gov:damascus'] / 1e6, 2))->toBe(1.9)
        ->and($population['dist:damascus'])->toBe($population['gov:damascus']);
});

it('keeps DTM rounds 2 to 19 as earlier releases, so a unit has a history ending at round 20', function () {
    $rounds = AtlasDataset::query()->where('source', 'dtm-baseline')->where('is_current', false)->orderBy('reference_period')->pluck('version')->all();
    expect($rounds)->toBe(['round-2', 'round-3', 'round-4', 'round-5', 'round-6', 'round-7', 'round-9', 'round-10', 'round-11', 'round-12', 'round-14', 'round-15', 'round-16', 'round-17', 'round-18', 'round-19']);

    $history = app(AtlasData::class)->history('population_total', 'gov:aleppo');
    expect($history)->toHaveCount(17)
        ->and($history[0]['version'])->toBe('round-2')
        ->and($history[0]['reference_period'])->toBe('2025-03')
        ->and(end($history)['version'])->toBe('round-20')
        ->and(end($history)['is_current'])->toBeTrue();

    // Each earlier round's governorates add up to its national total (checked on import), e.g. round 19's.
    $round19 = AtlasDataset::query()->where('version', 'round-19')->sole();
    $national = (int) round(AtlasValue::query()->where('dataset_id', $round19->id)->where('indicator_key', 'population_total')
        ->whereIn('unit_id', AtlasUnit::query()->where('level', 'governorate')->select('id'))->sum('value'));
    expect($national)->toBe(28415514);
});

it('sums WorldPop R2025A over every unit: 26.07 million in 2026', function () {
    $dataset = AtlasDataset::query()->where('source', 'worldpop')->sole();
    expect($dataset->version)->toBe('2026')->and($dataset->licence)->toBe('CC BY 4.0');

    $population = AtlasValue::query()->where('dataset_id', $dataset->id)->where('indicator_key', 'population_modelled')->pluck('value', 'unit_id');
    expect($population)->toHaveCount(85);
    $national = $population->filter(fn ($value, string $unit) => str_starts_with($unit, 'gov:'))->sum();
    expect(round($national / 1e6, 2))->toBe(26.07);
});

it('gives the governorate pages Round 20 for all 14 governorates, and the atlas page a summary of under 20 KB gzipped', function () {
    $atlas = app(AtlasData::class);

    expect($atlas->populations())->toHaveCount(14)
        ->and(array_sum(array_column($atlas->populations(), 'value')))->toBe(28418563)
        ->and($atlas->population('aleppo')['as_of'])->toBe('2026-09');

    $summary = $atlas->summary();
    expect($summary['units'])->toHaveCount(85)
        ->and(strlen(gzencode(json_encode($summary, JSON_UNESCAPED_UNICODE))))->toBeLessThan(20 * 1024);
});

it('gives the 22 changed districts their own CHIRPS rainfall, and the 1:1 districts WFP\'s', function () {
    $dataset = AtlasDataset::query()->where('source', 'wfp-rainfall')->sole();
    $values = AtlasValue::query()->where('dataset_id', $dataset->id)->where('indicator_key', 'rainfall_season_mm')->get()->keyBy('unit_id');

    expect($values)->toHaveCount(85)
        ->and($values->whereNotNull('estimated_from')->count())->toBe(0)
        // Once one figure, now each its own: al-Atarib (new, from Jebel Saman) is wetter than what is left of Jebel Saman.
        ->and($values['dist:aleppo/al-atarib']->value)->toBeGreaterThan($values['dist:aleppo/jebel-saman']->value)
        ->and($values['dist:homs/taldou']->value)->not->toBe($values['dist:homs/homs']->value);

    // A 1:1 district is WFP's figure exactly: Afrin is OCHA's SY0203.
    $wfp = 0.0;
    foreach (array_map('str_getcsv', file(storage_path('app/seed_data/atlas/rainfall/2026-11-21/rainfall.csv'), FILE_IGNORE_NEW_LINES)) as $row) {
        if (($row[3] ?? null) === 'SY0203' && $row[1] === '2') {
            $wfp += (float) $row[5];
        }
    }
    expect(round((float) $values['dist:aleppo/afrin']->value, 2))->toBe(round($wfp, 2));
    expect($dataset->caveat_ar)->toContain('ومعايَرة على رقم البرنامج');
});

it('compares each capital\'s last 12 months with 1991–2020', function () {
    $dataset = AtlasDataset::query()->where('source', 'era5-climate')->sole();
    $values = AtlasValue::query()->where('dataset_id', $dataset->id)->get();

    expect($values->pluck('unit_id')->unique()->count())->toBe(14)
        ->and($values->where('indicator_key', 'temperature_12m_c')->every(fn (AtlasValue $v) => $v->value > 5 && $v->value < 30))->toBeTrue()
        ->and($values->where('indicator_key', 'temperature_anomaly_c')->every(fn (AtlasValue $v) => abs($v->value) < 4))->toBeTrue();
});

it('cites every current dataset with https links, a licence and dates', function () {
    $datasets = AtlasDataset::query()->where('is_current', true)->get();

    expect($datasets->pluck('source')->sort()->values()->all())->toBe(['admin-divisions', 'dtm-baseline', 'era5-climate', 'wfp-rainfall', 'worldpop']);
    foreach ($datasets->where('source', '!=', 'admin-divisions') as $dataset) {
        expect($dataset->landing_url)->toStartWith('https://')
            ->and($dataset->download_url)->toStartWith('https://')
            ->and($dataset->licence)->not->toBeEmpty()
            ->and($dataset->retrieved_at)->not->toBeNull()
            ->and($dataset->publisher_ar)->not->toBeEmpty()
            ->and($dataset->method_ar)->not->toBeEmpty();
    }
});

it('writes increasing breaks for every mapped measure, and the fixed ones', function () {
    $indicators = AtlasIndicator::query()->get()->keyBy('key');

    foreach ($indicators->where('scale', 'sequential') as $indicator) {
        foreach (['governorate', 'district'] as $level) {
            $breaks = $indicator->breaks[$level] ?? [];
            if ($indicator->source === 'era5-climate') {
                continue;
            }
            expect(count($breaks))->toBeGreaterThanOrEqual(3, "{$indicator->key} {$level}");
            expect($breaks)->toBe(collect($breaks)->sort()->unique()->values()->all());
        }
    }
    expect($indicators['rainfall_pct_normal']->breaks)->toBe(['governorate' => [60, 85, 115, 140], 'district' => [60, 85, 115, 140]])
        ->and($indicators['residents']->breaks)->toBeNull();
});
