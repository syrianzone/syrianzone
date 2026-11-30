<?php

use App\Services\GovApps\GovAppRules;
use App\Support\Validation\PartialRules;
use Illuminate\Support\Facades\Validator;

/*
|--------------------------------------------------------------------------
| A partial update keeps the nested rules of what it sends
|--------------------------------------------------------------------------
|
| PartialRules makes each top-level field optional. A list that is sent
| replaces the stored one, so its items must still be complete: an FAQ with
| no answer would otherwise be dropped and wipe the saved FAQs.
|
*/

it('makes top-level fields optional', function () {
    expect(Validator::make([], PartialRules::of(GovAppRules::update()))->passes())->toBeTrue();
});

it('still requires every part of a nested item that is sent', function () {
    $rules = PartialRules::of(GovAppRules::update());

    expect(Validator::make(['faqs' => [['q' => 'سؤال']]], $rules)->errors()->keys())->toContain('faqs.0.a')
        ->and(Validator::make(['faqs' => [['q' => 'سؤال', 'a' => 'جواب']]], $rules)->passes())->toBeTrue();
});
