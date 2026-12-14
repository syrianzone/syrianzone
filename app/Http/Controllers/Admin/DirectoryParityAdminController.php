<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Directories\DirectoryParityRules;
use App\Services\Directories\DirectoryParityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DirectoryParityAdminController extends Controller
{
    public function __construct(
        private readonly DirectoryParityService $parity,
    ) {}

    /**
     * Look up a URL or bare host across all linked directory tables by canonical host.
     */
    public function hostLookup(Request $request): JsonResponse
    {
        $data = $request->validate(DirectoryParityRules::hostLookup());

        return Envelope::make($this->parity->lookupByHost((string) $data['url']));
    }

    /**
     * Run a read-only cross-directory parity and drift audit.
     */
    public function parityAudit(): JsonResponse
    {
        return Envelope::make($this->parity->auditParity());
    }
}
