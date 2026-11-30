<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Account\AccountRules;
use App\Services\Account\QuranBookmarks;
use Illuminate\Http\Request;

class QuranBookmarkController extends Controller
{
  // Ayah bookmarks for logged-in users. Mirrors
  // PlaceEngagementController::save/unsave/mySaves: updateOrCreate +
  // unique(user,surah,ayah), session + CSRF (lives in web.php auth group).
  public function index(Request $request, QuranBookmarks $bookmarks)
  {
    $list = $bookmarks->listFor($request->user()->id);

    // previous: the pre-envelope keys, for one release (ADR-0003)
    return Envelope::make($list, previous: ['bookmarks' => $list]);
  }

  public function store(Request $request, QuranBookmarks $bookmarks)
  {
    $validated = $request->validate(AccountRules::quranBookmark());

    $bookmark = $bookmarks->save($request->user()->id, $validated);

    return Envelope::make(
      $bookmark,
      status: 201,
      // previous: the pre-envelope keys, for one release (ADR-0003)
      previous: ['saved' => true, 'surah' => $validated['surah'], 'ayah' => $validated['ayah']],
    );
  }

  public function destroy(Request $request, QuranBookmarks $bookmarks, int $surah, int $ayah)
  {
    if ($surah < 1 || $surah > 114 || $ayah < 1 || $ayah > 286) {
      return response()->json(['message' => 'العنصر غير موجود.'], 404);
    }

    $bookmarks->remove($request->user()->id, $surah, $ayah);

    // No release of the web app reads a body here.
    return response()->noContent();
  }
}
