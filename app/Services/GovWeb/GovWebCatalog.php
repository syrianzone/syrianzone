<?php

namespace App\Services\GovWeb;

use App\Support\Facts;

/**
 * Loads the NANS Government Website Guidelines catalog (`resources/data/gov_web_rules.json`)
 * and computes consistent axis, automated, and overall compliance scores (0–100).
 */
final class GovWebCatalog
{
    /** @var array<string, array{id: string, clause: string, axis: string, check_mode: string, weight: int, title_ar: string, description_ar: string, fix_hint_ar: string}>|null */
    private ?array $rulesById = null;

    /**
     * @return array{title_ar: string, issuer_ar: string, version: string, total_clauses_in_official_guide: int, official_url: string, pdf_url: string}
     */
    public function guide(): array
    {
        /** @var array{title_ar: string, issuer_ar: string, version: string, total_clauses_in_official_guide: int, official_url: string, pdf_url: string} $guide */
        $guide = Facts::json('gov_web_rules')['guide'];

        return $guide;
    }

    /**
     * @return list<array{key: string, label_ar: string, weight: int}>
     */
    public function axes(): array
    {
        /** @var list<array{key: string, label_ar: string, weight: int}> $axes */
        $axes = array_values(Facts::json('gov_web_rules')['axes']);

        return $axes;
    }

    /**
     * @return list<string>
     */
    public function axisKeys(): array
    {
        return array_values(array_map(
            static fn (array $axis): string => (string) $axis['key'],
            $this->axes(),
        ));
    }

    /**
     * @return list<array{id: string, clause: string, axis: string, check_mode: string, weight: int, title_ar: string, description_ar: string, fix_hint_ar: string}>
     */
    public function rules(): array
    {
        /** @var list<array{id: string, clause: string, axis: string, check_mode: string, weight: int, title_ar: string, description_ar: string, fix_hint_ar: string}> $rules */
        $rules = array_values(Facts::json('gov_web_rules')['rules']);

        return $rules;
    }

    /**
     * @return array{id: string, clause: string, axis: string, check_mode: string, weight: int, title_ar: string, description_ar: string, fix_hint_ar: string}|null
     */
    public function ruleById(string $id): ?array
    {
        if ($this->rulesById === null) {
            $this->rulesById = [];
            foreach ($this->rules() as $rule) {
                $this->rulesById[$rule['id']] = $rule;
            }
        }

        return $this->rulesById[$id] ?? null;
    }

    /**
     * @return list<string>
     */
    public function ruleIds(): array
    {
        return array_values(array_map(
            static fn (array $rule): string => (string) $rule['id'],
            $this->rules(),
        ));
    }

    /**
     * Compute overall score, automated-only score, and per-axis scores (0–100)
     * from scanner rule results and optional human-verified manual checks.
     *
     * Status weights: `pass` = 1.0, `warn` = 0.5, `fail` = 0.0, `na`/missing = excluded from denominator.
     *
     * @param  list<array{rule_id: string, status: string, detail?: string|null, value?: mixed}>  $ruleResults
     * @param  array<string, array{status?: string, note_ar?: string|null, verified_at?: string|null}>  $manualChecks
     * @return array{
     *     overall_score: int,
     *     automated_score: int,
     *     axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}
     * }
     */
    public function computeScores(array $ruleResults, array $manualChecks = []): array
    {
        $automatedByRule = [];
        foreach ($ruleResults as $entry) {
            if (! is_array($entry) || ! isset($entry['rule_id'], $entry['status'])) {
                continue;
            }
            $automatedByRule[(string) $entry['rule_id']] = (string) $entry['status'];
        }

        $autoAxisEarned = [];
        $autoAxisPossible = [];
        $overallAxisEarned = [];
        $overallAxisPossible = [];

        foreach ($this->axes() as $axis) {
            $key = $axis['key'];
            $autoAxisEarned[$key] = 0.0;
            $autoAxisPossible[$key] = 0.0;
            $overallAxisEarned[$key] = 0.0;
            $overallAxisPossible[$key] = 0.0;
        }

        foreach ($this->rules() as $rule) {
            $ruleId = $rule['id'];
            $axisKey = $rule['axis'];
            $weight = max(1, (int) $rule['weight']);

            $autoStatus = $automatedByRule[$ruleId] ?? null;
            if ($rule['check_mode'] === 'automated' && $autoStatus !== null) {
                $factor = $this->statusFactor($autoStatus);
                if ($factor !== null) {
                    $autoAxisEarned[$axisKey] += $weight * $factor;
                    $autoAxisPossible[$axisKey] += $weight;
                }
            }

            $manualStatus = isset($manualChecks[$ruleId]['status']) ? (string) $manualChecks[$ruleId]['status'] : null;
            $effectiveStatus = $manualStatus ?? ($rule['check_mode'] === 'automated' ? $autoStatus : null);

            if ($effectiveStatus !== null) {
                $factor = $this->statusFactor($effectiveStatus);
                if ($factor !== null) {
                    $overallAxisEarned[$axisKey] += $weight * $factor;
                    $overallAxisPossible[$axisKey] += $weight;
                }
            }
        }

        $axisScores = [
            'identity_domain' => 0,
            'security_tls' => 0,
            'design_accessibility' => 0,
            'content_services' => 0,
        ];

        $overallWeightedSum = 0.0;
        $overallAxisWeightTotal = 0.0;
        $autoWeightedSum = 0.0;
        $autoAxisWeightTotal = 0.0;

        foreach ($this->axes() as $axis) {
            $key = $axis['key'];
            $axisWeight = max(1, (int) $axis['weight']);

            if ($overallAxisPossible[$key] > 0.0) {
                $pct = ($overallAxisEarned[$key] / $overallAxisPossible[$key]) * 100.0;
                $axisScores[$key] = (int) round($pct);
                $overallWeightedSum += $pct * $axisWeight;
                $overallAxisWeightTotal += $axisWeight;
            } else {
                $axisScores[$key] = 0;
            }

            if ($autoAxisPossible[$key] > 0.0) {
                $autoPct = ($autoAxisEarned[$key] / $autoAxisPossible[$key]) * 100.0;
                $autoWeightedSum += $autoPct * $axisWeight;
                $autoAxisWeightTotal += $axisWeight;
            }
        }

        $overallScore = $overallAxisWeightTotal > 0.0
            ? (int) round($overallWeightedSum / $overallAxisWeightTotal)
            : 0;

        $automatedScore = $autoAxisWeightTotal > 0.0
            ? (int) round($autoWeightedSum / $autoAxisWeightTotal)
            : 0;

        return [
            'overall_score' => max(0, min(100, $overallScore)),
            'automated_score' => max(0, min(100, $automatedScore)),
            'axis_scores' => $axisScores,
        ];
    }

    private function statusFactor(string $status): ?float
    {
        return match ($status) {
            'pass' => 1.0,
            'warn' => 0.5,
            'fail' => 0.0,
            default => null,
        };
    }
}
