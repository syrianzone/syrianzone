<?php

namespace App\Services\Civic;

use App\Support\Facts;

/**
 * The reconstruction-priorities simulator (/priorities): the files a person
 * spreads a budget of points over, their sub-files, the reference profiles a
 * result is compared with, which sub-files depend on others, how tangled a
 * plan is, and the persona a finished plan earns.
 *
 * The content is `resources/data/priorities.json`, which the web page imports
 * too. Nothing a person chooses reaches the server on its own: a plan is kept in
 * their browser, and shared as a link.
 */
final class PrioritiesData
{
    /**
     * @return array{
     *     budget: int,
     *     max_sub_files: int,
     *     topics: list<array{id: string, name: string, short_name: string, emoji: string, desc: string, sub_files: list<array{id: string, name: string, desc: string}>, persona: array{emoji: string, tag: string, title: string, desc: string}}>,
     *     comparisons: list<array{id: string, title: string, points: array<string, int>}>,
     *     dependencies: list<array{sub_file: string, requires: list<string>, warning: string}>,
     *     complexity: array{base: int, per_sub_file: int, per_dependency: int, levels: list<array{min: int, label: string, explanation: string}>, empty: array{label: string, explanation: string}}
     * }
     */
    public function all(): array
    {
        /** @var array{budget: int, max_sub_files: int, topics: list<array{id: string, name: string, short_name: string, emoji: string, desc: string, sub_files: list<array{id: string, name: string, desc: string}>, persona: array{emoji: string, tag: string, title: string, desc: string}}>, comparisons: list<array{id: string, title: string, points: array<string, int>}>, dependencies: list<array{sub_file: string, requires: list<string>, warning: string}>, complexity: array{base: int, per_sub_file: int, per_dependency: int, levels: list<array{min: int, label: string, explanation: string}>, empty: array{label: string, explanation: string}}} $facts */
        $facts = Facts::json('priorities');

        return [
            'budget' => (int) $facts['budget'],
            'max_sub_files' => (int) $facts['max_sub_files'],
            'topics' => $facts['topics'],
            'comparisons' => $facts['comparisons'],
            'dependencies' => $facts['dependencies'],
            'complexity' => $facts['complexity'],
        ];
    }
}
