<?php

use App\Models\JobListing;
use App\Models\JobListingSource;
use App\Services\Jobs\JobClassifier;
use App\Services\Jobs\JobDirectory;
use App\Services\Jobs\JobPageFetcher;
use App\Services\Jobs\JobRules;
use App\Services\Jobs\JobSourceException;
use App\Services\Jobs\JobSourceReader;
use App\Services\Jobs\JobSources;
use App\Services\Jobs\JobSyncService;
use App\Support\Security\SafeRemoteImageFetcher;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/** Serves the pages a test gives it; a missing page is a site that is down. */
class FakeJobPages extends JobPageFetcher
{
    /** @var list<string> */
    public array $opened = [];

    /** @var list<string|null> The access token each page was opened with. */
    public array $tokens = [];

    /** @param array<string, string> $pages */
    public function __construct(public array $pages = [], public array $gone = [])
    {
        parent::__construct(app(SafeRemoteImageFetcher::class));
    }

    public function body(string $url, ?string $token = null): string
    {
        $this->opened[] = $url;
        $this->tokens[] = $token;

        return $this->pages[$url] ?? throw new JobSourceException('HTTP 503');
    }

    public function isGone(string $url): bool
    {
        return in_array($url, $this->gone, true);
    }
}

const JOBS_PAGE = 'https://jobs.example.gov.sy/list';

/** @param array<string, mixed> $overrides */
function jobSource(array $overrides = []): array
{
    return [
        'key' => 'example',
        'organization' => 'هيئة المثال',
        'org_type' => 'government',
        'page_url' => JOBS_PAGE,
        'format' => 'html',
        'marker' => '#jobs',
        'item' => 'li.job',
        'total' => '#jobs@data-total',
        'fields' => [
            'title' => 'h3 a', 'link' => 'h3 a@href', 'unit' => '.unit',
            'place' => ['label' => 'مكان العمل:'], 'deadline' => 'time@datetime',
        ],
        'closed_text' => 'التقديم مغلق',
        ...$overrides,
    ];
}

/** @param list<array{id: int, title: string, unit?: string, place?: string, deadline?: string, note?: string}> $jobs */
function jobsPage(array $jobs, ?int $total = null): string
{
    $items = implode('', array_map(fn (array $job): string => "<li class=\"job\"><h3><a href=\"/jobs/{$job['id']}\">{$job['title']}</a></h3>"
        .(isset($job['unit']) ? "<p class=\"unit\">{$job['unit']}</p>" : '')
        .(isset($job['place']) ? "<p><span class=\"sr-only\">مكان العمل:</span> {$job['place']}</p>" : '')
        .(isset($job['deadline']) ? "<time datetime=\"{$job['deadline']}\">موعد</time>" : '')
        .($job['note'] ?? '').'</li>', $jobs));

    return '<!doctype html><html lang="ar"><body><ul id="jobs" data-total="'.($total ?? count($jobs)).'">'.$items.'</ul></body></html>';
}

/** @param array<string, string> $pages */
function serveJobPages(array $pages, array $gone = []): FakeJobPages
{
    $fake = new FakeJobPages($pages, $gone);
    app()->instance(JobPageFetcher::class, $fake);

    return $fake;
}

/** @param list<array<string, mixed>> $jobs */
function syncJobs(array $jobs): array
{
    serveJobPages([JOBS_PAGE => jobsPage($jobs)]);

    return app(JobSyncService::class)->syncSource(jobSource());
}

beforeEach(function () {
    Carbon::setTestNow('2026-12-17 09:00:00');
    JobDirectory::forgetCache();
});

it('reads the facts of each job and leaves out closed and past ones', function () {
    serveJobPages([JOBS_PAGE => jobsPage([
        ['id' => 1, 'title' => 'مهندس شبكات', 'unit' => 'تقانة المعلومات', 'place' => 'حلب', 'deadline' => '2026-12-17'],
        ['id' => 2, 'title' => 'محاسب', 'place' => 'بلجيكا، بروكسل'],
        ['id' => 3, 'title' => 'سائق', 'deadline' => '2026-12-16'],
        ['id' => 4, 'title' => 'مترجم', 'note' => '<p>التقديم مغلق</p>'],
    ], total: 3)]);

    $jobs = app(JobSourceReader::class)->read(jobSource());

    expect($jobs)->toHaveCount(2)
        ->and($jobs[0])->toMatchArray([
            'external_id' => '1', 'title' => 'مهندس شبكات', 'unit' => 'تقانة المعلومات', 'field' => 'it',
            'governorate' => 'aleppo', 'country' => null, 'is_remote' => false,
            'url' => 'https://jobs.example.gov.sy/jobs/1', 'deadline' => '2026-12-17',
        ])
        ->and($jobs[1])->toMatchArray(['field' => 'finance', 'governorate' => null, 'country' => 'بلجيكا', 'deadline' => null]);
});

it('follows the pages of a long list', function () {
    $source = jobSource(['total' => null, 'pages' => ['url' => JOBS_PAGE.'?skip={offset}', 'size' => 2]]);
    unset($source['total']);
    serveJobPages([
        JOBS_PAGE => jobsPage([['id' => 1, 'title' => 'محاسب'], ['id' => 2, 'title' => 'سائق']]),
        JOBS_PAGE.'?skip=2' => jobsPage([['id' => 3, 'title' => 'مترجم']]),
    ]);

    expect(array_column(app(JobSourceReader::class)->read($source), 'external_id'))->toBe(['1', '2', '3']);
});

it('refuses a long list it did not read to the end', function (string $second) {
    $source = jobSource(['pages' => ['url' => JOBS_PAGE.'?skip={offset}', 'size' => 2]]);
    unset($source['total']);
    serveJobPages([JOBS_PAGE => jobsPage([['id' => 1, 'title' => 'محاسب'], ['id' => 2, 'title' => 'سائق']]), JOBS_PAGE.'?skip=2' => $second]);

    expect(fn () => app(JobSourceReader::class)->read($source))->toThrow(JobSourceException::class);
})->with([
    'maintenance page' => ['<html><body><h1>صيانة</h1></body></html>'],
    'the first page again' => [fn () => jobsPage([['id' => 1, 'title' => 'محاسب'], ['id' => 2, 'title' => 'سائق']])],
]);

it('refuses a list with more pages than it reads', function () {
    $source = jobSource(['pages' => ['url' => JOBS_PAGE.'?page={page}', 'size' => 1]]);
    unset($source['total']);
    $pages = [JOBS_PAGE => jobsPage([['id' => 100, 'title' => 'محاسب']])];
    foreach (range(1, 105) as $page) {
        $pages[JOBS_PAGE.'?page='.$page] = jobsPage([['id' => 100 + $page, 'title' => 'محاسب']]);
    }
    $site = serveJobPages($pages);

    expect(fn () => app(JobSourceReader::class)->read($source))->toThrow(JobSourceException::class, 'goes on after 100 pages')
        ->and($site->opened)->toHaveCount(100);
});

it('counts a job listed twice once against the announced total', function () {
    serveJobPages([JOBS_PAGE => jobsPage([['id' => 1, 'title' => 'محاسب'], ['id' => 1, 'title' => 'محاسب']])]);

    expect(fn () => app(JobSourceReader::class)->read(jobSource()))->toThrow(JobSourceException::class, 'read 1 jobs, the page announces 2');
});

it('reads a JSON list', function () {
    serveJobPages(['https://api.example.gov.sy/jobs' => '[{"id":7,"text":"مدير مشروع"}]']);

    $jobs = app(JobSourceReader::class)->read([
        'key' => 'api', 'organization' => 'هيئة', 'org_type' => 'government', 'page_url' => JOBS_PAGE,
        'fetch_url' => 'https://api.example.gov.sy/jobs', 'format' => 'json',
        'defaults' => ['place' => 'دمشق'], 'fields' => ['id' => 'id', 'title' => 'text'],
    ]);

    expect($jobs)->toHaveCount(1)
        ->and($jobs[0])->toMatchArray(['external_id' => '7', 'title' => 'مدير مشروع', 'governorate' => 'damascus', 'url' => JOBS_PAGE]);
});

/**
 * A Next.js list page: its data is split over script calls, after texts that
 * use the same key.
 *
 * @param  list<array<string, mixed>>  $jobs
 */
function nextJobsPage(array $jobs, int $total): string
{
    $data = '1:{"texts":{"jobs":{"title":"الوظائف {count}"}}}'."\n".'2:["$",{"jobs":'
        .json_encode(['data' => $jobs, 'meta' => ['total' => $total]], JSON_UNESCAPED_UNICODE).'}]';
    $scripts = array_map(
        fn (string $part): string => '<script>self.__next_f.push([1,'.json_encode($part, JSON_UNESCAPED_UNICODE).'])</script>',
        mb_str_split($data, 60),
    );

    return '<!doctype html><html><body><script>self.__next_f=[]</script>'.implode('', $scripts).'</body></html>';
}

/** @return array<string, mixed> */
function nextJobSource(): array
{
    return [
        'key' => 'portal', 'organization' => 'بوابة المثال', 'org_type' => 'government', 'page_url' => JOBS_PAGE,
        'format' => 'next', 'item' => 'jobs',
        'pages' => ['url' => JOBS_PAGE.'?page={page}', 'size' => 2, 'first' => 1],
        'fields' => [
            'id' => 'code', 'title' => 'title.ar', 'link' => '/jobs/{code}', 'organization' => 'employers.0.ar',
            'unit' => 'employers.1.ar', 'place' => 'governorate.ar', 'deadline' => 'end_date',
        ],
    ];
}

it('reads the list a Next.js page carries, with the employer of each job', function () {
    $job = fn (string $code, string $title, array $extra = []): array => [
        'code' => $code, 'title' => ['ar' => $title], 'governorate' => ['ar' => 'ريف دمشق'], 'end_date' => '$D2026-12-19T00:00:00.000Z',
        'employers' => [['ar' => 'وزارة الصحة'], ['ar' => 'مشفى "المثال" }']], ...$extra,
    ];
    serveJobPages([
        JOBS_PAGE => nextJobsPage([$job('A1', 'أخصائي ( جراحة عامة )'), $job('A2', 'مراقب دخل', ['employers' => [], 'end_date' => '$undefined'])], 3),
        JOBS_PAGE.'?page=2' => nextJobsPage([$job('A3', 'ممرض')], 3),
    ]);

    $jobs = app(JobSourceReader::class)->read(nextJobSource());

    expect(array_column($jobs, 'external_id'))->toBe(['A1', 'A2', 'A3'])
        ->and($jobs[0])->toMatchArray([
            'title' => 'أخصائي (جراحة عامة)', 'organization' => 'وزارة الصحة', 'unit' => 'مشفى "المثال" }', 'field' => 'health',
            'governorate' => 'rural-damascus', 'url' => 'https://jobs.example.gov.sy/jobs/A1', 'deadline' => '2026-12-19',
        ])
        ->and($jobs[1])->toMatchArray(['organization' => 'بوابة المثال', 'field' => 'finance', 'deadline' => null]);
});

it('reads how many vacancies a job states, and keeps an unstated number unknown', function (array $stated, ?int $expected) {
    $source = nextJobSource();
    $source['fields']['vacancies'] = 'vacancies_count';
    serveJobPages([JOBS_PAGE => nextJobsPage([['code' => 'A1', 'title' => ['ar' => 'محاسب'], ...$stated]], 1)]);

    expect(app(JobSourceReader::class)->read($source)[0]['vacancies'])->toBe($expected);
})->with([
    'a number' => [['vacancies_count' => 445], 445],
    // What the ministry's portal sends when an announcement gives no number.
    'zero' => [['vacancies_count' => 0], null],
    'null' => [['vacancies_count' => null], null],
    'no such key' => [[], null],
    'words' => [['vacancies_count' => 'غير محدد'], null],
    'a number no list of jobs can hold' => [['vacancies_count' => '99999999999999999999'], null],
]);

it('keeps the vacancies each governorate announces for one job of the ministry portal', function () {
    $moad = JobSources::find('moad');
    $sync = function (int $aleppo, int $homs) use ($moad): array {
        $job = fn (string $code, string $governorate, int $vacancies): array => [
            'code' => $code, 'title' => ['ar' => 'حارس'], 'governorate' => ['ar' => $governorate], 'vacancies_count' => $vacancies,
            'employers' => [['ar' => 'وزارة الصحة']], 'end_date' => '$D2026-12-31T00:00:00.000Z',
        ];
        serveJobPages([$moad['page_url'] => nextJobsPage([$job('MD1', 'حلب', $aleppo), $job('MD2', 'حمص', $homs)], 2)]);
        app(JobSyncService::class)->syncSource($moad);

        return array_column(app(JobDirectory::class)->jobs(), 'vacancies', 'governorate');
    };

    expect($sync(79, 41))->toBe(['aleppo' => 79, 'homs' => 41])
        // The next check brings a new number, and forgets one that is no longer stated.
        ->and($sync(80, 0))->toBe(['aleppo' => 80, 'homs' => null]);
});

it('refuses a Next.js page without its whole list', function (string $page) {
    serveJobPages([JOBS_PAGE => $page]);

    expect(fn () => app(JobSourceReader::class)->read(nextJobSource()))->toThrow(JobSourceException::class);
})->with([
    'no list' => ['<html><body><script>self.__next_f.push([1,"{\"jobs\":{\"title\":\"x\"}}"])</script></body></html>'],
    'fewer jobs than it announces' => [fn () => nextJobsPage([['code' => 'A1', 'title' => ['ar' => 'محاسب']]], 5)],
    'negative announced total' => [fn () => nextJobsPage([['code' => 'A1', 'title' => ['ar' => 'محاسب']]], -1)],
]);

it('refuses a Next.js list that sends its first page again', function () {
    $page = nextJobsPage([['code' => 'A1', 'title' => ['ar' => 'محاسب']], ['code' => 'A2', 'title' => ['ar' => 'سائق']]], 4);
    serveJobPages([JOBS_PAGE => $page, JOBS_PAGE.'?page=2' => $page]);

    expect(fn () => app(JobSourceReader::class)->read(nextJobSource()))->toThrow(JobSourceException::class, 'repeats');
});

it('refuses a list it cannot trust', function (string $page) {
    serveJobPages([JOBS_PAGE => $page]);

    expect(fn () => app(JobSourceReader::class)->read(jobSource()))->toThrow(JobSourceException::class);
})->with([
    'no longer a job list' => ['<html><body><h1>صيانة</h1></body></html>'],
    'fewer jobs than it announces' => [fn () => jobsPage([['id' => 1, 'title' => 'محاسب']], total: 5)],
    'a job without a title' => [fn () => jobsPage([['id' => 1, 'title' => '']])],
    'no count of its jobs' => [fn () => str_replace(' data-total="1"', '', jobsPage([['id' => 1, 'title' => 'محاسب']]))],
]);

it('refuses a JSON answer that is not a list', function () {
    serveJobPages([JOBS_PAGE => '{}']);

    expect(fn () => app(JobSourceReader::class)->read(jobSource(['format' => 'json'])))->toThrow(JobSourceException::class);
});

it('refuses a Next.js list whose total changes or that is no list', function (array $pages) {
    serveJobPages($pages);

    expect(fn () => app(JobSourceReader::class)->read(nextJobSource()))->toThrow(JobSourceException::class);
})->with([
    'another total on the second page' => [fn () => [
        JOBS_PAGE => nextJobsPage([['code' => 'A1', 'title' => ['ar' => 'محاسب']], ['code' => 'A2', 'title' => ['ar' => 'سائق']]], 4),
        JOBS_PAGE.'?page=2' => nextJobsPage([['code' => 'A3', 'title' => ['ar' => 'ممرض']]], 3),
    ]],
    'an object for a list' => [fn () => [JOBS_PAGE => str_replace('[]', '{}', nextJobsPage([], 0))]],
]);

const BOARD_API = 'https://board.example.sy/api/vacancies?per_page=2';

/** @return array<string, mixed> */
function boardSource(): array
{
    return [
        'key' => 'board', 'organization' => 'لوحة المثال', 'org_type' => 'company', 'page_url' => 'https://board.example.sy/jobs',
        'fetch_url' => BOARD_API, 'token' => 'board', 'format' => 'json', 'item' => 'data', 'total' => 'meta.total',
        'pages' => ['url' => BOARD_API.'&page={page}', 'size' => 2, 'first' => 1],
        'fields' => [
            'id' => 'id', 'title' => 'title', 'link' => 'url', 'organization' => 'company.name',
            'place' => 'locations', 'type' => 'type', 'deadline' => 'deadline',
        ],
    ];
}

/** @param  list<mixed>|array<string, mixed>  $jobs */
function boardPage(array $jobs, mixed $total): string
{
    return json_encode(['data' => $jobs, 'meta' => ['total' => $total]], JSON_UNESCAPED_UNICODE);
}

it('reads a JSON list sent in parts with the access token of its source', function () {
    config(['services.job_sources.tokens.board' => 'secret']);
    $job = fn (int $id, string $title, array $extra = []): array => [
        'id' => $id, 'title' => $title, 'url' => "https://board.example.sy/jobs/{$id}", 'company' => ['name' => 'شركة المثال'],
        'locations' => ['Aleppo'], 'type' => 'Full time', 'deadline' => '2026-12-31', ...$extra,
    ];
    $pages = serveJobPages([
        BOARD_API => boardPage([$job(1, 'محاسب'), $job(2, 'Sales Officer', ['locations' => ['حمص', 'حماة'], 'type' => null])], 3),
        BOARD_API.'&page=2' => boardPage([['id' => 3, 'title' => 'سائق', 'url' => 'https://board.example.sy/jobs/3', 'locations' => [], 'deadline' => null]], 3),
    ]);

    $jobs = app(JobSourceReader::class)->read(boardSource());

    expect(array_column($jobs, 'external_id'))->toBe(['1', '2', '3'])
        ->and($jobs[0])->toMatchArray([
            'title' => 'محاسب', 'organization' => 'شركة المثال', 'field' => 'finance', 'employment_type' => 'full_time',
            'governorate' => 'aleppo', 'url' => 'https://board.example.sy/jobs/1', 'deadline' => '2026-12-31',
        ])
        ->and($jobs[1])->toMatchArray(['governorate' => null, 'place' => 'حمص، حماة', 'employment_type' => null])
        ->and($jobs[2])->toMatchArray(['organization' => 'لوحة المثال', 'governorate' => null, 'place' => null, 'deadline' => null])
        ->and($pages->tokens)->toBe(['secret', 'secret']);
});

it('gives a job in several places one governorate only when it is in one', function (array $locations, array $expected) {
    config(['services.job_sources.tokens.board' => 'secret']);
    serveJobPages([BOARD_API => boardPage([['id' => 1, 'title' => 'محاسب', 'locations' => $locations]], 1)]);

    expect(app(JobSourceReader::class)->read(boardSource())[0])->toMatchArray(['country' => null, ...$expected]);
})->with([
    'two governorates' => [['Aleppo', 'Rural Damascus'], ['governorate' => null, 'place' => 'حلب، ريف دمشق', 'explicit_location' => true]],
    'two governorates and a town' => [['حلب', 'منبج', 'حمص'], ['governorate' => null, 'place' => 'حلب، منبج، حمص', 'explicit_location' => true]],
    'a governorate and its country' => [['Aleppo', 'Syria'], ['governorate' => 'aleppo', 'place' => null]],
    'one governorate twice' => [['حلب', 'الشيخ نجار'], ['governorate' => 'aleppo', 'place' => 'حلب، الشيخ نجار']],
    'towns of an unknown governorate' => [['عفرين', 'منبج'], ['governorate' => null, 'place' => 'عفرين، منبج']],
    'two cities of one country' => [['تركيا، أنقرة', 'تركيا، إسطنبول'], ['governorate' => null, 'country' => 'تركيا', 'place' => 'أنقرة، إسطنبول']],
    'cities of one country, and Syria' => [['تركيا، أنقرة', 'تركيا، إسطنبول', 'سوريا'], ['governorate' => null, 'place' => 'أنقرة، إسطنبول']],
    'cities of two countries' => [['تركيا، أنقرة', 'لبنان، بيروت'], ['governorate' => null, 'place' => 'أنقرة، بيروت']],
    'remote work' => [['حلب', 'عن بعد'], ['governorate' => null, 'is_remote' => true]],
]);

it('refuses a JSON list in parts that it cannot trust', function (array $pages) {
    config(['services.job_sources.tokens.board' => 'secret']);
    serveJobPages($pages);

    expect(fn () => app(JobSourceReader::class)->read(boardSource()))->toThrow(JobSourceException::class);
})->with([
    'an object for a list' => [fn () => [BOARD_API => '{"data":{},"meta":{"total":0}}']],
    'no total' => [fn () => [BOARD_API => '{"data":[{"id":1,"title":"محاسب"}]}']],
    'a total that is not a number' => [fn () => [BOARD_API => boardPage([['id' => 1, 'title' => 'محاسب']], '1')]],
    'fewer jobs than it announces' => [fn () => [BOARD_API => boardPage([['id' => 1, 'title' => 'محاسب']], 5)]],
    'its first part again' => [fn () => [
        BOARD_API => boardPage([['id' => 1, 'title' => 'محاسب'], ['id' => 2, 'title' => 'سائق']], 4),
        BOARD_API.'&page=2' => boardPage([['id' => 1, 'title' => 'محاسب'], ['id' => 2, 'title' => 'سائق']], 4),
    ]],
    'another total on the second part' => [fn () => [
        BOARD_API => boardPage([['id' => 1, 'title' => 'محاسب'], ['id' => 2, 'title' => 'سائق']], 4),
        BOARD_API.'&page=2' => boardPage([['id' => 3, 'title' => 'ممرض']], 3),
    ]],
    'a job that is no object' => [fn () => [BOARD_API => boardPage(['محاسب'], 1)]],
]);

it('does not open a source whose access token is not set, and keeps its jobs', function () {
    config(['services.job_sources.tokens.board' => null]);
    JobListing::create([
        'slug' => 'board-1', 'origin' => JobListing::ORIGIN_SYNC, 'source_key' => 'board', 'external_id' => '1', 'title' => 'محاسب',
        'organization' => 'شركة المثال', 'org_type' => 'company', 'field' => 'finance', 'status' => JobListing::OPEN, 'is_active' => true,
        'is_remote' => false, 'url' => 'https://board.example.sy/jobs/1',
    ]);
    $pages = serveJobPages([BOARD_API => boardPage([], 0)]);

    $result = app(JobSyncService::class)->syncSource(boardSource());

    expect($result)->toMatchArray(['ok' => false, 'error' => 'its access token is not set'])
        ->and($pages->opened)->toBe([])
        ->and(JobListing::sole()->status)->toBe(JobListing::OPEN);
});

it('never opens another site with the access token of a source', function (string $url) {
    config(['services.job_sources.tokens.board' => 'secret']);
    $pages = serveJobPages([$url => boardPage([], 0)]);

    expect(fn () => app(JobSourceReader::class)->read([...boardSource(), 'fetch_url' => $url]))->toThrow(JobSourceException::class, 'own site')
        ->and($pages->opened)->toBe([]);
})->with(['another host' => 'https://elsewhere.example/api', 'plain HTTP' => 'http://board.example.sy/api']);

it('sends an access token to the site of the source only', function () {
    Http::fake([
        '1.1.1.1/list' => Http::response('', 302, ['Location' => '/list/2']),
        '1.1.1.1/list/2' => Http::response('', 302, ['Location' => 'https://8.8.8.8/elsewhere']),
        '8.8.8.8/elsewhere' => Http::response('[]'),
    ]);
    // Public addresses, so no name has to be resolved.
    app(JobPageFetcher::class)->body('https://1.1.1.1/list', 'secret');
    app(JobPageFetcher::class)->body('https://8.8.8.8/elsewhere');

    $tokens = Http::recorded()->map(fn (array $pair): string => $pair[0]->url().' '.($pair[0]->header('Authorization')[0] ?? '-'))->all();
    expect($tokens)->toBe([
        'https://1.1.1.1/list Bearer secret', 'https://1.1.1.1/list/2 Bearer secret',
        'https://8.8.8.8/elsewhere -', 'https://8.8.8.8/elsewhere -',
    ]);
});

it('links a job with a broken address to the list', function () {
    serveJobPages([JOBS_PAGE => str_replace('/jobs/1', 'https://', jobsPage([['id' => 1, 'title' => 'محاسب']]))]);

    expect(app(JobSourceReader::class)->read(jobSource())[0]['url'])->toBe(JOBS_PAGE);
});

it('turns a broken redirect or a page too large into a failed read', function (string $url) {
    Http::fake([
        '*/moved' => Http::response('', 302, ['Location' => 'http://example.org:99999/']),
        '*/large' => Http::response(str_repeat('a', 5 * 1024 * 1024 + 1)),
    ]);
    // A public address, so no name has to be resolved.
    $fetcher = app(JobPageFetcher::class);

    expect(fn () => $fetcher->body('https://1.1.1.1'.$url))->toThrow(JobSourceException::class, $url === '/large' ? 'too large' : 'redirect')
        ->and($fetcher->isGone('https://1.1.1.1'.$url))->toBeFalse();
})->with(['/moved', '/large']);

it('tells the governorates whose names contain each other apart', function (string $place, string $governorate) {
    expect(JobClassifier::governorate($place))->toBe($governorate);
})->with([
    ['Rural Damascus', 'rural-damascus'], ['Rif Dimashq', 'rural-damascus'], ['ريف دمشق', 'rural-damascus'],
    ['Damascus, Syria', 'damascus'], ['دمشق', 'damascus'],
]);

it('never links a job to another site', function () {
    $page = str_replace('/jobs/1', 'https://elsewhere.example/1', jobsPage([['id' => 1, 'title' => 'محاسب']]));
    serveJobPages([JOBS_PAGE => $page]);

    expect(app(JobSourceReader::class)->read(jobSource())[0]['url'])->toBe(JOBS_PAGE);
});

it('adds new jobs, closes the ones that left the page, and reopens one that came back', function () {
    expect(syncJobs([['id' => 1, 'title' => 'محاسب'], ['id' => 2, 'title' => 'سائق']]))
        ->toMatchArray(['ok' => true, 'open' => 2, 'added' => 2, 'closed' => 0]);

    expect(syncJobs([['id' => 2, 'title' => 'سائق'], ['id' => 3, 'title' => 'مترجم']]))
        ->toMatchArray(['added' => 1, 'closed' => 1]);
    $first = JobListing::where('external_id', '1')->sole();
    expect($first->status)->toBe(JobListing::CLOSED)->and($first->closed_at)->not->toBeNull()
        ->and(array_column(app(JobDirectory::class)->jobs(), 'title'))->toEqualCanonicalizing(['سائق', 'مترجم']);

    syncJobs([['id' => 1, 'title' => 'محاسب'], ['id' => 2, 'title' => 'سائق'], ['id' => 3, 'title' => 'مترجم']]);
    expect($first->refresh()->status)->toBe(JobListing::OPEN)->and($first->closed_at)->toBeNull()
        ->and(JobListing::count())->toBe(3);
});

it('keeps the jobs of a page it could not read', function () {
    syncJobs([['id' => 1, 'title' => 'محاسب']]);
    serveJobPages([]);

    $result = app(JobSyncService::class)->syncSource(jobSource());

    expect($result['ok'])->toBeFalse()
        ->and(JobListing::open()->count())->toBe(1)
        ->and(JobListingSource::sole()->error)->toBe('HTTP 503');
});

it('believes a list that empties at once only on the second check', function () {
    syncJobs([['id' => 1, 'title' => 'محاسب']]);

    expect(syncJobs([])['ok'])->toBeFalse()->and(JobListing::open()->count())->toBe(1);
    expect(syncJobs([]))->toMatchArray(['ok' => true, 'closed' => 1])->and(JobListing::open()->count())->toBe(0);
});

it('wants the two empty checks in a row', function () {
    syncJobs([['id' => 1, 'title' => 'محاسب']]);
    syncJobs([]);
    serveJobPages([]);
    app(JobSyncService::class)->syncSource(jobSource());

    expect(syncJobs([])['ok'])->toBeFalse()->and(JobListing::open()->count())->toBe(1);
    expect(syncJobs([]))->toMatchArray(['ok' => true, 'closed' => 1]);
});

it('leaves a source alone while another run reads it', function () {
    syncJobs([['id' => 1, 'title' => 'محاسب']]);
    $lock = Cache::lock('jobs-sync:example', 60);
    $lock->get();

    expect(syncJobs([['id' => 2, 'title' => 'سائق']])['ok'])->toBeFalse()->and(JobListing::pluck('external_id')->all())->toBe(['1']);

    $lock->release();
    expect(syncJobs([['id' => 2, 'title' => 'سائق']])['ok'])->toBeTrue();
});

it('keeps a job whose address an editor changed during the check', function () {
    $job = JobListing::create([
        'slug' => 'manual-moved', 'origin' => JobListing::ORIGIN_MANUAL, 'title' => 'وظيفة', 'organization' => 'شركة', 'org_type' => 'company',
        'field' => 'other', 'status' => JobListing::OPEN, 'is_active' => true, 'is_remote' => false, 'url' => 'https://example.sy/old',
    ]);
    app()->instance(JobPageFetcher::class, new class extends FakeJobPages
    {
        public function isGone(string $url): bool
        {
            JobListing::query()->update(['url' => 'https://example.sy/new']);

            return true;
        }
    });

    expect(app(JobSyncService::class)->closeEnded())->toBe(0)->and($job->refresh()->status)->toBe(JobListing::OPEN);
});

it('keeps what an editor corrected', function () {
    syncJobs([['id' => 1, 'title' => 'منسق']]);
    JobListing::sole()->update(['field' => 'social', 'governorate' => 'homs', 'is_active' => false]);

    syncJobs([['id' => 1, 'title' => 'منسق']]);
    expect(JobListing::sole())->field->toBe('social')->governorate->toBe('homs')->is_active->toBeFalse();

    // Another title is another job to classify.
    syncJobs([['id' => 1, 'title' => 'محاسب']]);
    expect(JobListing::sole()->field)->toBe('finance');
});

it('closes jobs past their deadline and added jobs whose page is gone', function () {
    $manual = fn (array $extra) => JobListing::create([
        'slug' => 'manual-'.fake()->unique()->lexify('??????'), 'origin' => JobListing::ORIGIN_MANUAL, 'title' => 'وظيفة', 'organization' => 'شركة',
        'org_type' => 'company', 'field' => 'other', 'status' => JobListing::OPEN, 'is_active' => true, 'is_remote' => false,
        'url' => 'https://example.sy/a', ...$extra,
    ]);
    $past = $manual(['deadline' => '2026-12-16']);
    $today = $manual(['deadline' => '2026-12-17']);
    $gone = $manual(['url' => 'https://example.sy/gone']);
    serveJobPages([], gone: ['https://example.sy/gone']);

    expect(app(JobSyncService::class)->closeEnded())->toBe(2)
        ->and($past->refresh()->status)->toBe(JobListing::CLOSED)
        ->and($gone->refresh()->status)->toBe(JobListing::CLOSED)
        ->and($today->refresh()->status)->toBe(JobListing::OPEN);
});

it('reads a Jard deduplicated API feed, skips portal mirrors, and maps governorates and roles', function () {
    $jardSource = [
        'key' => 'jard',
        'organization' => 'جَرد',
        'attribution' => 'جَرد (jard.chat)',
        'org_type' => 'government',
        'page_url' => 'https://jard.chat/jobs',
        'fetch_url' => 'https://jard.chat/api/v1/jobs?status=open&dedup=1&per_page=100',
        'format' => 'jard',
        'pages' => ['url' => 'https://jard.chat/api/v1/jobs?status=open&dedup=1&per_page=100&page={page}', 'size' => 100, 'first' => 1],
        'skip_portal_sources' => ['moad', 'mofa'],
        'fields' => [
            'id' => 'id',
            'title' => 'title',
            'link' => 'jard_url',
            'organization' => 'entity',
            'posted' => 'date',
            'deadline' => 'deadline',
        ],
    ];

    $payload = [
        'data' => [
            [
                'id' => 101,
                'title' => 'إعلان وزارة التنمية الإدارية',
                'entity' => 'وزارة التنمية الإدارية السورية',
                'date' => '2026-12-17',
                'deadline' => '2026-12-27',
                'job_roles' => ['finance_audit'],
                'governorates' => ['damascus'],
                'source_url' => 'https://t.me/SyMOAD/10125',
                'jard_url' => 'https://jard.chat/jobs/item/101',
                'mentions_moad' => true,
                'portal_sources' => ['moad'],
                'is_primary' => true,
            ],
            [
                'id' => 102,
                'title' => 'تعلن محافظة دير الزور عن شاغر وظيفي',
                'entity' => 'محافظة دير الزور',
                'date' => '2026-12-15',
                'deadline' => '2026-12-22',
                'job_roles' => ['media_comms'],
                'governorates' => ['deir_ez_zor'],
                'source_url' => 'https://t.me/DeirezZorGov1/16177',
                'jard_url' => 'https://jard.chat/jobs/item/102',
                'mentions_moad' => false,
                'portal_sources' => [],
                'is_primary' => true,
            ],
            [
                'id' => 103,
                'title' => 'مسابقة تعيين أعضاء الهيئة التدريسية',
                'entity' => 'وزارة التعليم العالي والبحث العلمي السورية',
                'date' => '2026-12-09',
                'deadline' => '2027-02-28',
                'job_roles' => ['education'],
                'governorates' => ['damascus', 'aleppo'],
                'source_url' => 'https://t.me/SyMOHEASR/14188',
                'jard_url' => 'https://jard.chat/jobs/item/103',
                'mentions_moad' => false,
                'portal_sources' => [],
                'is_primary' => true,
            ],
        ],
        'meta' => ['pagination' => ['current_page' => 1, 'last_page' => 1, 'per_page' => 100, 'total' => 3]],
    ];

    serveJobPages(['https://jard.chat/api/v1/jobs?status=open&dedup=1&per_page=100' => json_encode($payload, JSON_UNESCAPED_UNICODE)]);

    $jobs = app(JobSourceReader::class)->read($jardSource);

    expect($jobs)->toHaveCount(2)
        ->and($jobs[0])->toMatchArray([
            'external_id' => '102',
            'organization' => 'محافظة دير الزور',
            'field' => 'design',
            'governorate' => 'deir-ez-zor',
            'place' => null,
            'url' => 'https://jard.chat/jobs/item/102',
            'official_url' => 'https://t.me/DeirezZorGov1/16177',
            'deadline' => '2026-12-22',
        ])
        ->and($jobs[1])->toMatchArray([
            'external_id' => '103',
            'field' => 'research',
            'governorate' => null,
            'place' => 'دمشق، حلب',
            'url' => 'https://jard.chat/jobs/item/103',
            'official_url' => 'https://t.me/SyMOHEASR/14188',
        ]);
});

it('refuses a Jard feed it cannot trust', function (string $body, string $why) {
    $jardSource = [
        'key' => 'jard',
        'organization' => 'جَرد',
        'org_type' => 'government',
        'page_url' => 'https://jard.chat/jobs',
        'fetch_url' => 'https://jard.chat/api/v1/jobs?status=open&dedup=1&per_page=100',
        'format' => 'jard',
        'fields' => ['id' => 'id', 'title' => 'title', 'link' => 'jard_url'],
    ];
    serveJobPages(['https://jard.chat/api/v1/jobs?status=open&dedup=1&per_page=100' => $body]);

    expect(fn () => app(JobSourceReader::class)->read($jardSource))->toThrow(JobSourceException::class, $why);
})->with([
    'an object for a list' => ['{"data":{},"meta":{"pagination":{"total":0}}}', 'no longer looks like a job list'],
    'no total' => ['{"data":[],"meta":{}}', 'no longer looks like a job list'],
    'negative total' => [json_encode(['data' => [['id' => 1, 'title' => 'وظيفة']], 'meta' => ['pagination' => ['total' => -1]]]), 'no longer looks like a job list'],
    'fewer items than announced' => [json_encode(['data' => [['id' => 1, 'title' => 'وظيفة']], 'meta' => ['pagination' => ['total' => 5]]]), 'read 1 jobs, the page announces 5'],
]);

it('clears a stale single governorate when a Jard job becomes multi-governorate and drops non-Telegram official URLs', function () {
    $jardSource = [
        'key' => 'jard',
        'organization' => 'جَرد',
        'org_type' => 'government',
        'page_url' => 'https://jard.chat/jobs',
        'fetch_url' => 'https://jard.chat/api/v1/jobs?status=open&dedup=1&per_page=100',
        'format' => 'jard',
        'fields' => ['id' => 'id', 'title' => 'title', 'link' => 'jard_url', 'organization' => 'entity'],
    ];

    $sync = function (array $governorates, string $sourceUrl) use ($jardSource): void {
        $payload = [
            'data' => [[
                'id' => 501,
                'title' => 'إعلان شاغر',
                'entity' => 'وزارة الصحة',
                'governorates' => $governorates,
                'source_url' => $sourceUrl,
                'jard_url' => 'https://jard.chat/jobs/item/501',
                'mentions_moad' => false,
                'portal_sources' => [],
                'is_primary' => true,
            ]],
            'meta' => ['pagination' => ['total' => 1]],
        ];
        serveJobPages([$jardSource['fetch_url'] => json_encode($payload, JSON_UNESCAPED_UNICODE)]);
        app(JobSyncService::class)->syncSource($jardSource);
    };

    $sync(['damascus'], 'https://evil.example/phish');
    expect(JobListing::sole())->governorate->toBe('damascus')->official_url->toBeNull();

    $sync(['damascus', 'aleppo'], 'https://t.me/SyMOH/123');
    expect(JobListing::sole())->governorate->toBeNull()->place->toBe('دمشق، حلب')->official_url->toBe('https://t.me/SyMOH/123');
});

it('reads every source through the command and reports the ones that failed', function () {
    serveJobPages([]);

    $this->artisan('jobs:sync', ['--source' => ['ssf']])->expectsOutputToContain('ssf');
    expect(JobListingSource::pluck('key')->all())->toBe(['ssf']);
});

it('configures only sources and links the page can show', function () {
    $sources = JobSources::all();
    expect($sources)->not->toBeEmpty()
        ->and(array_unique(array_column($sources, 'key')))->toHaveCount(count($sources));

    foreach ($sources as $source) {
        expect($source['page_url'])->toStartWith('https://')
            ->and($source['org_type'])->toBeIn(['government', 'ngo', 'company'])
            ->and($source['fields'])->toHaveKey('title')
            ->and($source['format'])->toBeIn(['html', 'json', 'next', 'jard']);
        if (isset($source['token'])) {
            // The token itself lives in the environment; the entry names it.
            expect(config('services.job_sources.tokens'))->toHaveKey($source['token'])
                ->and(array_unique(array_map(
                    fn (string $url): ?string => parse_url($url, PHP_URL_HOST),
                    array_filter([$source['page_url'], $source['fetch_url'] ?? null, $source['pages']['url'] ?? null]),
                )))->toHaveCount(1);
        }
        if ($source['format'] === 'json' && isset($source['item'])) {
            // A list in parts is whole only against the total it states.
            expect($source)->toHaveKeys(['total', 'pages']);
        }
        if ($source['format'] === 'next') {
            expect($source)->toHaveKey('item');
        }
        if ($source['format'] === 'html') {
            // Without a marker, a redesigned page would read as "no jobs".
            expect($source)->toHaveKey('item')
                ->and(isset($source['marker']) || isset($source['marker_text']))->toBeTrue($source['key']);
        }
    }

    foreach (JobSources::portals() as $portal) {
        expect($portal['url'])->toStartWith('https://')->and($portal['org_type'])->toBeIn(JobRules::orgTypes());
    }
});
