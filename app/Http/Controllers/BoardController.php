<?php

namespace App\Http\Controllers;

use App\Services\Account\AccountRules;
use App\Services\Account\Boards;
use Illuminate\Http\Request;
use Inertia\Inertia;

class BoardController extends Controller
{
  // The document is opaque storage. The server validates its shape and size so a
  // client cannot use it as free hosting, and never interprets widget config.
  private const MAX_BYTES = 65536;

  public function renderIndex()
  {
    return Inertia::render('Board/Index');
  }

  public function show(Request $request, Boards $boards)
  {
    $board = $boards->forUser($request->user()->id);

    return response()->json([
      'document' => $board?->apiDocument(),
      'updated_at' => $board?->updated_at?->toIso8601String(),
    ]);
  }

  public function update(Request $request, Boards $boards)
  {
    // Cheap guard before validation: `c` is an open bag holding user text, so
    // cap the payload by bytes rather than trying to bound every field.
    if (strlen($request->getContent()) > self::MAX_BYTES) {
      return response()->json(['message' => 'حجم اللوحة كبير جداً'], 422);
    }

    $request->validate(AccountRules::board(), AccountRules::boardMessages());

    $board = $boards->save($request->user()->id, $request->input('document'));

    return response()->json(['updated_at' => $board->updated_at->toIso8601String()]);
  }
}
