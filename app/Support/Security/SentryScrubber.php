<?php

namespace App\Support\Security;

use Sentry\Breadcrumb;
use Sentry\Event;
use Sentry\EventHint;

/**
 * Prevents visitor-submitted URLs and report notes on the Aman link endpoints
 * from leaking into Sentry error payloads or breadcrumbs.
 */
final class SentryScrubber
{
    private const SENSITIVE_PATH = '/api/v1/aman/links/';

    public static function scrub(Event $event, ?EventHint $hint = null): Event
    {
        $request = $event->getRequest();
        $url = isset($request['url']) && is_string($request['url']) ? $request['url'] : '';

        if (str_contains($url, self::SENSITIVE_PATH)) {
            unset($request['data'], $request['query_string']);
            $request['url'] = self::stripQuery($url);
            $event->setRequest($request);

            // Drop exception frame locals/extra that could carry the submitted URL.
            $extra = $event->getExtra();
            unset($extra['url'], $extra['note'], $extra['link_url'], $extra['report_note']);
            $event->setExtra($extra);
        }

        $breadcrumbs = $event->getBreadcrumbs();
        if ($breadcrumbs !== []) {
            $event->setBreadcrumb(array_values(array_filter(array_map(
                static fn (Breadcrumb $crumb): ?Breadcrumb => self::scrubBreadcrumb($crumb),
                $breadcrumbs,
            ))));
        }

        return $event;
    }

    public static function scrubBreadcrumb(Breadcrumb $breadcrumb): ?Breadcrumb
    {
        $metadata = $breadcrumb->getMetadata();
        $url = isset($metadata['url']) && is_string($metadata['url']) ? $metadata['url'] : '';
        $message = $breadcrumb->getMessage() ?? '';

        if (! str_contains($url, self::SENSITIVE_PATH) && ! str_contains($message, self::SENSITIVE_PATH)) {
            return $breadcrumb;
        }

        unset($metadata['data'], $metadata['body'], $metadata['query_string'], $metadata['url_input'], $metadata['note']);
        if (isset($metadata['url']) && is_string($metadata['url'])) {
            $metadata['url'] = self::stripQuery($metadata['url']);
        }
        $cleanMessage = $breadcrumb->getMessage() !== null
            ? (string) preg_replace('/(\/api\/v1\/aman\/links\/[A-Za-z]*)[?#]\S*/', '$1', $breadcrumb->getMessage())
            : null;

        return new Breadcrumb(
            $breadcrumb->getLevel(),
            $breadcrumb->getType(),
            $breadcrumb->getCategory(),
            $cleanMessage,
            $metadata,
            $breadcrumb->getTimestamp(),
        );
    }

    private static function stripQuery(string $url): string
    {
        return (string) preg_replace('/[?#].*$/s', '', $url);
    }
}
