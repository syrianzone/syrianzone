<?php

namespace App\Services\Aman;

/**
 * Validation rules for the Aman link checker, anonymous link reporting,
 * and superadmin moderation endpoints.
 */
final class AmanLinkRules
{
    /** @return array<string, mixed> */
    public static function check(): array
    {
        return [
            'url' => ['required', 'string', 'max:'.AmanLink::MAX_LENGTH],
        ];
    }

    /** @return array<string, mixed> */
    public static function report(): array
    {
        return [
            'url' => ['required', 'string', 'max:'.AmanLink::MAX_LENGTH],
            'note' => ['nullable', 'string', 'max:600'],
        ];
    }

    /** @return array<string, mixed> */
    public static function cases(): array
    {
        return [
            'status' => ['sometimes', 'in:pending,published,dismissed'],
            'q' => ['sometimes', 'nullable', 'string', 'max:200'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000'],
        ];
    }

    /** @return array<string, mixed> */
    public static function store(): array
    {
        return [
            'link_url' => ['required', 'string', 'max:'.AmanLink::MAX_LENGTH],
            'scope' => ['required', 'in:url,host'],
            'category' => ['required', 'in:suspicious,phishing,scam,malware'],
            'public_note' => ['required', 'string', 'max:600'],
            'review_reference' => ['nullable', 'string', 'max:600'],
        ];
    }

    /** @return array<string, mixed> */
    public static function update(): array
    {
        return [
            'status' => ['required', 'in:published,dismissed'],
            'scope' => ['sometimes', 'in:url,host'],
            'apply_to_host' => ['sometimes', 'boolean'],
            'category' => ['required_if:status,published', 'nullable', 'in:suspicious,phishing,scam,malware'],
            'public_note' => ['required_if:status,published', 'nullable', 'string', 'max:600'],
            'review_reference' => ['nullable', 'string', 'max:600'],
        ];
    }
}
