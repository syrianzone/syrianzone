<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\Promise;
use App\Services\Promises\PromiseDirectory;
use App\Services\Promises\PromisePresenter;
use App\Services\Promises\PromiseRules;
use App\Services\Promises\PromiseSubmissionService;
use App\Services\Promises\PromiseVoteService;
use App\Services\Promises\SpeakerDirectory;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Response;

/**
 * Public side of the promises tracker (عداد الوعود): the list, the detail
 * page, the suggestion form, and the visitor JSON endpoints (speaker search,
 * suggestions, reports, votes). Domain rules live in App\Services\Promises.
 */
class PromiseController extends Controller
{
    public function __construct(
        private readonly PromisePresenter $presenter,
        private readonly PromiseSubmissionService $submissions,
        private readonly PromiseVoteService $votes,
        private readonly SpeakerDirectory $speakers,
        private readonly PromiseRules $rules,
        private readonly PromiseDirectory $promises,
    ) {}

    public function index(): Response
    {
        return inertia('Promises/Index', [
            ...$this->presenter->index(),
            'suggestMeta' => [
                'venues' => Promise::VENUES,
                'earliestDate' => Promise::EARLIEST_STATEMENT_DATE,
                'today' => Promise::today()->format('Y-m-d'),
            ],
        ]);
    }

    public function show(int $number): Response
    {
        $promise = $this->findPublished($number);
        SeoMeta::remember(request(), 'promise', $promise);

        return inertia('Promises/Show', [
            'promise' => $this->presenter->detail($promise),
        ]);
    }

    public function suggest(): Response
    {
        return inertia('Promises/Suggest', [
            'venues' => Promise::VENUES,
            'earliestDate' => Promise::EARLIEST_STATEMENT_DATE,
            'today' => Promise::today()->format('Y-m-d'),
        ]);
    }

    /**
     * Search the people a promise can be attributed to.
     *
     * Matches approved speakers, candidates, official entities and members of
     * the People's Assembly by name, and returns each person once. Pass the
     * chosen `ref` as `speaker_ref` when suggesting a promise.
     *
     * @response array{data: list<array{ref: string, name: string, title: string|null, image: string|null, source: 'speaker'|'candidate'|'official'|'house', pending: bool}>}
     */
    public function speakers(Request $request): JsonResponse
    {
        $q = mb_substr((string) $request->query('q', ''), 0, 80);

        $speakers = $this->speakers->search($q);

        return Envelope::make($speakers);
    }

    public function storeSuggestion(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules->suggestion(), $this->rules->suggestionMessages());

        $this->submissions->suggest($request->user(), $data);

        $message = 'شكراً لك، وصل اقتراحك وسيُراجَع قبل نشره';

        return Envelope::make(null, 201, meta: ['message' => $message]);
    }

    public function storeReport(Request $request, int $number): JsonResponse
    {
        $promise = $this->findPublished($number);

        $data = $request->validate(
            $this->rules->visitorReport($request->input('kind') === 'progress'),
            $this->rules->visitorReportMessages(),
        );

        $this->submissions->report($request->user(), $promise, $data);

        $message = 'شكراً لك، سيراجع المحررون ما أرسلته';

        return Envelope::make(null, 201, meta: ['message' => $message]);
    }

    public function vote(Request $request, int $number): JsonResponse
    {
        $promise = $this->findPublished($number);

        $data = $request->validate($this->rules->vote(), $this->rules->voteMessages());

        $tally = $this->votes->cast(
            $promise,
            (bool) $data['believes'],
            $request->user(),
            $data['device_id'] ?? null,
            $request->ip(),
        );

        return Envelope::make($tally);
    }

    private function findPublished(int $number): Promise
    {
        return $this->promises->findPublished($number) ?? abort(404);
    }
}
