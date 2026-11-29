<?php

namespace App\Http\Controllers\Concerns;

use App\Http\Responses\Envelope;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\RedirectResponse;

/**
 * One answer for an admin write, whichever client sent it.
 *
 * The admin pages call through the JSON client and get the envelope: what was
 * written as `data`, the confirmation as `meta.message`. An Inertia form post
 * (a page still running the previous release's JavaScript during a blue/green
 * switch) gets the redirect it always did. The redirect branch goes once the
 * module's routes move to routes/admin.php.
 */
trait AnswersAdminWrites
{
    protected function done(Request $request, string $message, mixed $data = null, int $status = 200): JsonResponse|RedirectResponse
    {
        if ($request->wantsJson()) {
            return Envelope::make($data, $status, meta: ['message' => $message]);
        }

        return redirect()->back()->with('success', $message);
    }
}
