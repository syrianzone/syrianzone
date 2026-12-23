<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Directories\DirectoryParityRules;
use App\Services\Directories\DirectoryParityService;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DirectoryParityAdminController extends Controller
{
    public function __construct(
        private readonly DirectoryParityService $parity,
    ) {}

    public function renderIndex(Request $request): Response
    {
        $allowedModules = $this->parity->allowedModulesFor(Actor::fromRequest($request));

        return Inertia::render('Admin/Directories/Index', [
            'initialAudit' => $this->parity->auditParity($allowedModules),
        ]);
    }

    /**
     * Look up a URL or bare host across authorized linked directory tables by canonical host.
     */
    public function hostLookup(Request $request): JsonResponse
    {
        $data = $request->validate(DirectoryParityRules::hostLookup());
        $allowedModules = $this->parity->allowedModulesFor(Actor::fromRequest($request));

        return Envelope::make($this->parity->lookupByHost((string) $data['url'], $allowedModules));
    }

    /**
     * Run a read-only cross-directory parity and drift audit scoped to the caller's modules.
     */
    public function parityAudit(Request $request): JsonResponse
    {
        $allowedModules = $this->parity->allowedModulesFor(Actor::fromRequest($request));

        return Envelope::make($this->parity->auditParity($allowedModules));
    }
}
