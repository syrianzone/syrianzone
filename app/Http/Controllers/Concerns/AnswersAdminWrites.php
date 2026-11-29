<?php

namespace App\Http\Controllers\Concerns;

use App\Http\Responses\Envelope;
use Illuminate\Http\JsonResponse;

/**
 * One answer for an admin write: what was written as `data`, the
 * confirmation as `meta.message`.
 */
trait AnswersAdminWrites
{
    protected function done(string $message, mixed $data = null, int $status = 200): JsonResponse
    {
        return Envelope::make($data, $status, meta: ['message' => $message]);
    }
}
