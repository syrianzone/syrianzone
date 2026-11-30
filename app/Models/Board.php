<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use App\Support\JsonMap;
use Illuminate\Database\Eloquent\Model;

class Board extends Model
{
  use HasFactory;

  protected $fillable = ['user_id', 'version', 'document'];

  protected $casts = ['document' => 'array'];

  public function user() { return $this->belongsTo(User::class); }

  /**
   * The stored document as the API answers it. Every write is validated
   * against this shape (BoardController::update, since the table exists), so
   * it is answered as stored rather than rebuilt: re-shaping a user's board on
   * read could only lose data. The one exception is a widget's `c` (its own
   * settings, opaque to the server): PHP stores an empty `{}` as `[]`, so it
   * goes out through JsonMap to stay a JSON object.
   *
   * @return array{v: int, activeId: string, updatedAt: string, dashboards: list<array{id: string, name: string, widgets: list<array{i: string, d: string, w: int, h: int, c: \App\Support\ApiDocs\FreeFormJson}>}>}
   */
  public function apiDocument(): array
  {
    $document = $this->document;
    foreach ($document['dashboards'] ?? [] as $d => $dashboard) {
      foreach ($dashboard['widgets'] ?? [] as $w => $widget) {
        $document['dashboards'][$d]['widgets'][$w]['c'] = JsonMap::of(is_array($widget['c'] ?? null) ? $widget['c'] : []);
      }
    }

    return $document;
  }
}
