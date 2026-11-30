<?php

namespace App\Http\Controllers;

use App\Exceptions\UpstreamUnavailable;
use App\Http\Responses\Envelope;
use App\Services\Feeds\FeedService;
use Illuminate\Http\Request;

class FeedController extends Controller
{
  public function show(Request $request, FeedService $feeds)
  {
    $validated = $request->validate([
      'source' => 'required|string|in:'.implode(',', array_keys(FeedService::SOURCES)),
    ], [
      'source.required' => 'المصدر مطلوب',
      'source.in' => 'مصدر غير معروف',
    ]);

    try {
      $payload = $feeds->latest($validated['source']);
    } catch (UpstreamUnavailable) {
      return response()->json(['message' => 'تعذر تحميل الأخبار'], 502);
    }

    return Envelope::make($payload)->header('Cache-Control', 'public, max-age=300');
  }
}
