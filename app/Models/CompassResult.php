<?php

namespace App\Models;

use App\Support\JsonMap;
use Illuminate\Database\Eloquent\Model;

class CompassResult extends Model
{
    protected $fillable = [
        'user_id',
        'version',
        'share_id',
        'answers',
        'scores',
        'align',
        'top_figure',
        'top_score',
        'spectrum',
        'consistency',
        'answered',
        'stats_consent',
    ];

    protected $casts = [
        'answers' => 'array',
        'scores' => 'array',
        'align' => 'array',
        'top_score' => 'float',
        'consistency' => 'float',
        'answered' => 'integer',
        'stats_consent' => 'boolean',
    ];

    protected $hidden = ['user_id'];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    /**
     * A saved run as the account's history and the result page read it.
     *
     * @return array{id: int, version: 'short'|'standard'|'full', scores: array<string, float|null>, align: array<string, float>, answers: array<string, float>, topFigure: string|null, topScore: float|null, spectrum: string|null, consistency: float|null, answered: int, createdAt: string|null, statsConsent: bool}
     */
    public function toPayload(): array
    {
        return [
            'id' => $this->id,
            'version' => $this->version,
            // Keyed maps (axis, bloc, question id): always JSON objects.
            'scores' => JsonMap::of($this->scores ?? []),
            'align' => JsonMap::of($this->align ?? []),
            'answers' => JsonMap::of($this->answers ?? []),
            'topFigure' => $this->top_figure,
            'topScore' => $this->top_score,
            'spectrum' => $this->spectrum,
            'consistency' => $this->consistency,
            'answered' => $this->answered,
            'createdAt' => $this->created_at?->toIso8601String(),
            'statsConsent' => (bool) $this->stats_consent,
        ];
    }
}
