<?php

namespace App\Support\Security;

use Sentry\Breadcrumb;
use Sentry\Event;

/**
 * Keeps submitted links, reports and moderation details out of Sentry.
 */
final class SentryScrubber
{
    private const SENSITIVE_PATH = '~/api/v1/(?:aman/links|admin/aman-links)(?:[/\s?#]|$)~';

    public static function scrub(Event $event): ?Event
    {
        if (self::isSensitive($event->getRequest()['url'] ?? null) || self::isSensitive($event->getTransaction())) {
            // Payloads can also be repeated in exception messages and span attributes.
            return null;
        }

        $breadcrumbs = $event->getBreadcrumbs();
        if ($breadcrumbs !== []) {
            $event->setBreadcrumb(array_values(array_filter(array_map(
                self::scrubBreadcrumb(...),
                $breadcrumbs,
            ))));
        }

        return $event;
    }

    public static function scrubBreadcrumb(Breadcrumb $breadcrumb): ?Breadcrumb
    {
        return self::isSensitive($breadcrumb->getMetadata()['url'] ?? null) || self::isSensitive($breadcrumb->getMessage())
            ? null
            : $breadcrumb;
    }

    private static function isSensitive(mixed $uri): bool
    {
        return is_string($uri) && preg_match(self::SENSITIVE_PATH, $uri) === 1;
    }
}
