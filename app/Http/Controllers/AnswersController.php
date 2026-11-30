<?php

namespace App\Http\Controllers;

use App\Exceptions\UpstreamUnavailable;
use App\Http\Responses\Envelope;
use App\Services\Answers\AnswersService;
use Illuminate\Http\Request;

class AnswersController extends Controller
{
  // Server-side proxy for the Apache Answer instance at answers.syrian.zone:
  // the browser never talks to a third-party host, and proxying gives us
  // caching plus a payload we control (see AnswersService).
  private const DEFAULT_LIMIT = 8;

  private const MAX_LIMIT = 20;

  public function index(Request $request, AnswersService $answers)
  {
    $validated = $request->validate([
      'limit' => 'sometimes|integer|min:1|max:'.self::MAX_LIMIT,
    ], [
      'limit.integer' => 'الحد يجب أن يكون رقماً',
      'limit.min' => 'الحد أصغر من المسموح',
      'limit.max' => 'الحد أكبر من المسموح',
    ]);

    $limit = (int) ($validated['limit'] ?? self::DEFAULT_LIMIT);

    try {
      $items = $answers->newest($limit);
    } catch (UpstreamUnavailable) {
      return response()->json(['message' => 'تعذر تحميل الأسئلة'], 502);
    }

    return Envelope::make($items)->header('Cache-Control', 'public, max-age=300');
  }
}
