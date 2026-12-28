<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Models\NewsStory;
use App\Services\NewsMap\NewsMapEditor;
use App\Services\NewsMap\NewsMapRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** /admin/news-map: takes a story off the news map or puts it back, and says which channels do not answer. */
class NewsMapAdminController extends Controller
{
    public function __construct(private readonly NewsMapEditor $editor) {}

    public function renderIndex(Request $request): Response
    {
        $filters = $request->validate(NewsMapRules::adminIndex());
        $words = trim($filters['q'] ?? '');
        $hidden = (bool) ($filters['hidden'] ?? false);

        return Inertia::render('Admin/NewsMap/Index', [
            ...$this->editor->find($words, $hidden),
            'filters' => ['q' => $words, 'hidden' => $hidden],
            'failing' => $this->editor->failing(),
        ]);
    }

    public function update(Request $request, NewsStory $story): JsonResponse
    {
        $data = $request->validate(NewsMapRules::hide());

        return Envelope::make(['hidden' => $this->editor->hide($story, (bool) $data['hidden'])]);
    }
}
