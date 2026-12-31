<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Http\Responses\Envelope;
use App\Services\Codex\CodexData;
use App\Services\Codex\CodexRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Public, read-only JSON API for the Codex Syrian open-source projects and contributors directory. */
class CodexApiController extends Controller
{
    public function __construct(
        private readonly CodexData $data,
    ) {}

    /**
     * Published Syrian open-source projects in Codex, filterable by query,
     * category, language, status, and contributor availability.
     */
    public function projects(Request $request): JsonResponse
    {
        $validated = $request->validate(CodexRules::publicProjectsIndex());

        $response = Envelope::paginated($this->data->paginateProjects($validated));
        CachedJson::share($request, $response);

        return $response;
    }

    /**
     * A single published Syrian open-source project and related projects.
     */
    public function showProject(Request $request, string $slug): JsonResponse
    {
        $project = $this->data->findProject($slug);
        abort_if($project === null, 404);

        $response = Envelope::make($project, meta: [
            'related' => $this->data->relatedProjects($project),
        ]);
        CachedJson::share($request, $response);

        return $response;
    }

    /**
     * Syrian GitHub open-source contributors directory, enriched with maintained Codex projects.
     */
    public function developers(Request $request): JsonResponse
    {
        $validated = $request->validate(CodexRules::publicDevelopersIndex());

        $response = Envelope::paginated($this->data->paginateDevelopers($validated));
        CachedJson::share($request, $response);

        return $response;
    }
}
