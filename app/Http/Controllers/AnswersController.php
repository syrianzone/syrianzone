<?php

namespace App\Http\Controllers;

use App\Exceptions\UpstreamUnavailable;
use App\Http\Responses\Envelope;
use App\Services\Answers\AnswersRules;
use App\Services\Answers\AnswersService;
use Illuminate\Http\Request;

class AnswersController extends Controller
{
  // Server-side proxy for the Apache Answer instance at answers.syrian.zone:
  // the browser never talks to a third-party host, and proxying gives us
  // caching plus a payload we control (see AnswersService).
  private const DEFAULT_LIMIT = 8;

  public function index(Request $request, AnswersService $answers)
  {
    $validated = $request->validate(AnswersRules::index(), AnswersRules::indexMessages());

    $limit = (int) ($validated['limit'] ?? self::DEFAULT_LIMIT);

    try {
      $items = $answers->newest($limit);
    } catch (UpstreamUnavailable) {
      return response()->json(['message' => 'تعذر تحميل الأسئلة'], 502);
    }

    return Envelope::make($items)->header('Cache-Control', 'public, max-age=300');
  }
}
