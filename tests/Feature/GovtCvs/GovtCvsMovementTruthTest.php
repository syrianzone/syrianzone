<?php

use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Services\GovtCvs\GovtOfficialDirectory;
use Illuminate\Support\Str;

/** @param array<string, mixed> $tenure */
function movementOfficial(string $slug, string $officeStatus, array $tenure): GovtOfficial
{
    $official = GovtOfficial::create([
        'slug' => $slug,
        'full_name_ar' => $slug,
        'display_name_ar' => $slug,
        'office_status' => $officeStatus,
        'highest_tier' => 'minister',
        'cv_completeness' => 'partial_bio',
        'publish_status' => 'published',
        'published_at' => now(),
    ]);
    GovtTenure::create($tenure + [
        'official_id' => $official->id,
        'role_title_ar' => 'وزير',
        'tier' => 'minister',
        'government_phase' => 'transitional_2025',
        'started_at' => '2025-03-29',
        'start_date_precision' => 'exact',
    ]);

    return $official;
}

beforeEach(function () {
    // The migrations import the real records; these tests set their own.
    GovtTenure::query()->delete();
    GovtOfficial::query()->delete();

    movementOfficial('in-office', 'in_office', ['status' => 'current']);
    movementOfficial('promoted', 'in_office', [
        'status' => 'ended', 'ended_at' => '2026-05-09', 'end_date_precision' => 'exact', 'end_reason' => 'promoted',
    ]);
    movementOfficial('left-without-a-date', 'out_of_office', ['status' => 'ended', 'end_reason' => 'resigned']);
    movementOfficial('deceased', 'deceased', ['status' => 'ended']);
});

it('gives the reason for leaving a post only on the card about leaving it', function (bool $compact) {
    $reasons = collect(app(GovtOfficialDirectory::class)->movements(includeOptions: false, compact: $compact)['movements'])
        ->where('official_slug', 'promoted')
        ->mapWithKeys(fn (array $movement) => [Str::after($movement['id'], ':') => $movement['end_reason']]);

    expect($reasons->all())->toEqual(['appointed' => null, 'ended' => 'promoted']);
})->with(['the web page' => true, 'the public API' => false]);

it('counts movements the way the movements page lists them', function () {
    $directory = app(GovtOfficialDirectory::class);

    expect($directory->stats()['total_movements'])->toBe(6)
        ->and($directory->movements()['movements'])->toHaveCount(6);
});
