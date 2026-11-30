<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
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

    // Both null until the user's first save.
    $state = [
      'document' => $board?->apiDocument(),
      'updated_at' => $board?->updated_at?->toIso8601String(),
    ];

    // previous: the pre-envelope keys, for one release (ADR-0003)
    return Envelope::make($state, previous: $state);
  }

  public function update(Request $request, Boards $boards)
  {
    // Cheap guard before validation: `c` is an open bag holding user text, so
    // cap the payload by bytes rather than trying to bound every field.
    // The decoded document is what gets stored, and a form or multipart body
    // leaves the raw content empty, so both are measured. Encoded as the
    // browser does (no \u escapes), or Arabic text would count three times.
    $document = $request->input('document');
    $stored = is_array($document)
      ? strlen((string) json_encode($document, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES))
      : 0;
    if (max(strlen($request->getContent()), $stored) > self::MAX_BYTES) {
      return response()->json(['message' => 'حجم اللوحة كبير جداً'], 422);
    }

    $request->validate(AccountRules::board(), AccountRules::boardMessages());

    $board = $boards->save($request->user()->id, $request->input('document'));

    $saved = ['updated_at' => $board->updated_at->toIso8601String()];

    // previous: the pre-envelope keys, for one release (ADR-0003)
    return Envelope::make($saved, previous: $saved);
  }
}
