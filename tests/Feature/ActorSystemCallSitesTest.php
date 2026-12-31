<?php

use Illuminate\Support\Facades\File;

/*
|--------------------------------------------------------------------------
| Actor::system() is used only where a rule of its own already decided
|--------------------------------------------------------------------------
|
| Actor::system() passes every capability check, so each call site is a
| place where authorization is enforced by something else. Each one is
| listed here with that rule. A new call fails this test until it is
| reviewed and added, with its reason.
|
*/

/** @var array<string, array{count: int, rule: string}> */
const ACTOR_SYSTEM_CALL_SITES = [
    'app/Http/Controllers/TransitStudioController.php' => [
        'count' => 1,
        'rule' => 'A contributor withdrawing their own draft; canEditDraft() decides.',
    ],
    'app/Services/Promises/PromiseSubmissionService.php' => [
        'count' => 1,
        'rule' => 'A signed-in visitor\'s suggestion, saved as pending review; the route requires auth and the service never publishes.',
    ],
    'app/Services/Promises/PromiseModerationService.php' => [
        'count' => 1,
        'rule' => 'Accepting a report records its update; acceptReport() has already authorized promises.review.',
    ],
    'app/Console/Commands/ImportPromisesResearch.php' => [
        'count' => 3,
        'rule' => 'An operator-run console import; only someone with shell access can run it.',
    ],
    'app/Console/Commands/GovWebScanCommand.php' => [
        'count' => 1,
        'rule' => 'A scheduled monthly / operator-run console scan; only scheduler or shell access can run it.',
    ],
];

it('calls Actor::system() only at the reviewed call sites', function () {
    $found = collect(File::allFiles(app_path()))
        ->mapWithKeys(fn (SplFileInfo $file) => [
            'app/'.str_replace('\\', '/', substr($file->getPathname(), strlen(app_path()) + 1)) => substr_count(File::get($file->getPathname()), 'Actor::system('),
        ])
        ->reject(fn (int $count, string $path) => $count === 0 || $path === 'app/Support/Auth/Actor.php')
        ->sortKeys()
        ->all();

    $reviewed = collect(ACTOR_SYSTEM_CALL_SITES)->map(fn (array $site) => $site['count'])->sortKeys()->all();

    expect($found)->toBe($reviewed);
});
