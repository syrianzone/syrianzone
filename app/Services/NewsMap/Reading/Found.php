<?php

namespace App\Services\NewsMap\Reading;

/** One match of a pattern. Positions are bytes, as PHP counts them. */
final readonly class Found
{
    public int $start;

    public int $end;

    public string $text;

    /** @param array<int|string, array{0: string|null, 1: int}> $groups */
    public function __construct(private array $groups)
    {
        $this->text = (string) $groups[0][0];
        $this->start = $groups[0][1];
        $this->end = $this->start + strlen($this->text);
    }

    public function group(int $number): ?string
    {
        return $this->groups[$number][0] ?? null;
    }
}
