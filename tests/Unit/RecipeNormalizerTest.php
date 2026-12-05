<?php

use App\Services\Recipes\RecipeNormalizer;

it('normalizes all three legacy Wasfatna step shapes into canonical step groups', function () {
    // Shape A: flat string list (48 live recipes)
    expect(RecipeNormalizer::steps(['اغسل الأرز', 'اطبخ لمدة 20 دقيقة', '']))
        ->toBe([['name' => null, 'items' => ['اغسل الأرز', 'اطبخ لمدة 20 دقيقة']]]);

    // Shape B: associative phase map (35 live recipes)
    expect(RecipeNormalizer::steps([
        'التحضير' => ['قطّع الخضار', 'تبّل الدجاج'],
        'الطبخ' => ['قلّب على نار هادئة'],
    ]))->toBe([
        ['name' => 'التحضير', 'items' => ['قطّع الخضار', 'تبّل الدجاج']],
        ['name' => 'الطبخ', 'items' => ['قلّب على نار هادئة']],
    ]);

    // Shape C: list of {name, items} objects (14 live recipes)
    expect(RecipeNormalizer::steps([
        ['name' => 'العجينة', 'items' => ['اعجن الطحين']],
        ['name' => '', 'items' => ['اخبزها']],
    ]))->toBe([
        ['name' => 'العجينة', 'items' => ['اعجن الطحين']],
        ['name' => null, 'items' => ['اخبزها']],
    ]);

    expect(RecipeNormalizer::steps([]))->toBe([]);
    expect(RecipeNormalizer::steps(null))->toBe([]);
});

it('normalizes all legacy time_needed shapes and converts Eastern Arabic digits', function () {
    expect(RecipeNormalizer::timeNeeded(null))->toBe([]);
    expect(RecipeNormalizer::timeNeeded(['raw' => '٢٥ دقيقة']))
        ->toBe([['label' => 'الوقت الكلي', 'value' => '25 دقيقة']]);
    expect(RecipeNormalizer::timeNeeded(['التحضير' => '١٥ دقيقة', 'الطبخ' => 'ساعة']))
        ->toBe([
            ['label' => 'التحضير', 'value' => '15 دقيقة'],
            ['label' => 'الطبخ', 'value' => 'ساعة'],
        ]);
    expect(RecipeNormalizer::timeNeeded([['label' => 'الفرن', 'value' => '40 دقيقة']]))
        ->toBe([['label' => 'الفرن', 'value' => '40 دقيقة']]);
});

it('computes ISO-8601 durations for Schema.org Recipe when parseable', function () {
    expect(RecipeNormalizer::totalIsoDuration([
        ['label' => 'التحضير', 'value' => '15 دقيقة'],
        ['label' => 'الطبخ', 'value' => 'ساعة'],
    ]))->toBe('PT1H15M');

    expect(RecipeNormalizer::totalIsoDuration([
        ['label' => 'الوقت الكلي', 'value' => 'نصف ساعة'],
    ]))->toBe('PT30M');

    expect(RecipeNormalizer::totalIsoDuration([
        ['label' => 'ملاحظة', 'value' => 'حسب الرغبة'],
    ]))->toBeNull();
});
