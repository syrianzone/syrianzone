<?php

use App\Models\Atlas\AtlasAdmin3;
use App\Models\Atlas\AtlasDataset;
use App\Models\Atlas\AtlasUnit;
use Database\Seeders\AtlasSeeder;

/*
|--------------------------------------------------------------------------
| The committed atlas snapshots import cleanly
|--------------------------------------------------------------------------
|
| `atlas:import all` on the real files in storage/app/seed_data/atlas/: the
| official report's 70 districts in the 14 governorates, every OCHA
| sub-district assigned once, and the national counts of 30 July 2025.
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
    $dataset = AtlasDataset::query()->sole();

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
