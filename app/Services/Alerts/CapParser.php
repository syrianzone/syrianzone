<?php

namespace App\Services\Alerts;

use App\Models\EmergencyAlert;
use DOMDocument;
use Illuminate\Support\Carbon;
use SimpleXMLElement;

/**
 * Parses ClimWeb CAP RSS 2.0 feeds and OASIS CAP 1.2 XML alert documents.
 *
 * Security: XML is size-limited and DTDs and external resolution are disabled.
 * Safety: rejects non-Actual (Test/Exercise/System/Draft), non-Public, and
 * Ack/Error CAP messages so test drills never appear on the public portal.
 */
final class CapParser
{
    public const MAX_DOCUMENT_BYTES = 512 * 1024;

    private const CAP_NS = 'urn:oasis:names:tc:emergency:cap:1.2';

    private const ALLOWED_CATEGORIES = [
        'Geo', 'Met', 'Safety', 'Security', 'Rescue', 'Fire',
        'Health', 'Env', 'Transport', 'Infra', 'CBRNE', 'Other',
    ];

    private const ALLOWED_URGENCY = ['Immediate', 'Expected', 'Future', 'Past', 'Unknown'];

    private const ALLOWED_SEVERITY = ['Extreme', 'Severe', 'Moderate', 'Minor', 'Unknown'];

    private const ALLOWED_CERTAINTY = ['Observed', 'Likely', 'Possible', 'Unlikely', 'Unknown'];

    /**
     * Parse a CAP RSS 2.0 document into normalized item entries.
     *
     * @return list<array{title: string, link: string, guid: string|null, pub_date: string|null, description: string|null}>
     */
    public static function parseRss(string $xml): array
    {
        $root = self::loadXml($xml);
        if ($root === null || $root->getName() !== 'rss' || ! isset($root->channel)) {
            throw new \RuntimeException('Invalid RSS XML document.');
        }

        $items = [];
        foreach ($root->channel->item as $item) {
            $link = trim((string) ($item->link ?? ''));
            if ($link === '') {
                throw new \RuntimeException('RSS item is missing its CAP document link.');
            }

            $guid = trim((string) ($item->guid ?? ''));
            $pubDate = trim((string) ($item->pubDate ?? ''));
            $desc = trim((string) ($item->description ?? ''));

            $items[] = [
                'title' => trim((string) ($item->title ?? '')),
                'link' => $link,
                'guid' => $guid !== '' ? $guid : null,
                'pub_date' => $pubDate !== '' ? $pubDate : null,
                'description' => $desc !== '' ? $desc : null,
            ];
        }

        return $items;
    }

    /**
     * Parse a CAP 1.2 XML alert document.
     *
     * Returns either:
     *   ['accepted' => true, 'data' => array<string, mixed>]
     * or:
     *   ['accepted' => false, 'reason' => string, 'identifier' => string|null]
     *
     * @return array{accepted: bool, reason?: string, identifier?: string|null, data?: array<string, mixed>}
     */
    public static function parseAlert(string $xml): array
    {
        $root = self::loadXml($xml);
        if ($root === null || $root->getName() !== 'alert') {
            return ['accepted' => false, 'reason' => 'invalid_xml', 'identifier' => null];
        }

        $ns = self::resolveCapNamespace($root);
        $children = $ns !== null ? $root->children($ns) : $root->children();

        $identifier = self::text($children->identifier ?? null);
        if ($identifier === null) {
            return ['accepted' => false, 'reason' => 'missing_identifier', 'identifier' => null];
        }

        $status = self::text($children->status ?? null) ?? '';
        if (strcasecmp($status, EmergencyAlert::STATUS_ACTUAL) !== 0) {
            return ['accepted' => false, 'reason' => 'non_actual_status:'.$status, 'identifier' => $identifier];
        }

        $scope = self::text($children->scope ?? null) ?? '';
        if (strcasecmp($scope, EmergencyAlert::SCOPE_PUBLIC) !== 0) {
            return ['accepted' => false, 'reason' => 'non_public_scope:'.$scope, 'identifier' => $identifier];
        }

        $msgType = self::normalizeMsgType(self::text($children->msgType ?? null) ?? '');
        if ($msgType === null) {
            return ['accepted' => false, 'reason' => 'unsupported_msg_type:'.(self::text($children->msgType ?? null) ?? ''), 'identifier' => $identifier];
        }

        $sender = self::text($children->sender ?? null);
        $sentAt = self::parseTimestamp(self::text($children->sent ?? null));
        if ($sender === null || $sentAt === null) {
            return ['accepted' => false, 'reason' => 'invalid_sender_or_sent', 'identifier' => $identifier];
        }

        $referencesRaw = self::text($children->references ?? null);
        $references = self::parseReferences($referencesRaw);
        if ($msgType !== EmergencyAlert::MSG_ALERT && $references === []) {
            return ['accepted' => false, 'reason' => 'missing_valid_references', 'identifier' => $identifier];
        }

        $referencedIdentifiers = array_values(array_unique(array_column($references, 'identifier')));

        // Select preferred <info> block (Arabic first, else first available).
        $infoNode = self::selectPreferredInfo($children->info ?? null, $ns);

        if ($infoNode === null && $msgType !== EmergencyAlert::MSG_CANCEL) {
            return ['accepted' => false, 'reason' => 'missing_info_block', 'identifier' => $identifier];
        }

        $info = $infoNode !== null ? ($ns !== null ? $infoNode->children($ns) : $infoNode->children()) : null;

        $language = $info !== null ? (self::text($info->language ?? null) ?? 'ar') : 'ar';
        $categories = [];
        if ($info !== null && isset($info->category)) {
            foreach ($info->category as $catNode) {
                $cat = self::normalizeEnum(trim((string) $catNode), self::ALLOWED_CATEGORIES, 'Other');
                if (! in_array($cat, $categories, true)) {
                    $categories[] = $cat;
                }
            }
        }
        $primaryCategory = $categories[0] ?? 'Other';

        $responseTypes = [];
        if ($info !== null && isset($info->responseType)) {
            foreach ($info->responseType as $rtNode) {
                $rt = trim((string) $rtNode);
                if ($rt !== '' && ! in_array($rt, $responseTypes, true)) {
                    $responseTypes[] = $rt;
                }
            }
        }

        $eventCode = null;
        if ($info !== null && isset($info->eventCode)) {
            foreach ($info->eventCode as $codeNode) {
                $codeChildren = $ns !== null ? $codeNode->children($ns) : $codeNode->children();
                $val = self::text($codeChildren->value ?? null);
                if ($val !== null) {
                    $eventCode = $val;
                    break;
                }
            }
        }

        $event = $info !== null ? self::text($info->event ?? null) : null;
        $headline = $info !== null ? self::text($info->headline ?? null) : null;
        if ($headline === null && $event !== null) {
            $headline = $event;
        }
        if ($headline === null && $msgType === EmergencyAlert::MSG_CANCEL) {
            $headline = 'إلغاء تحذير سابق';
        }
        if ($headline === null) {
            return ['accepted' => false, 'reason' => 'missing_headline', 'identifier' => $identifier];
        }
        $event ??= $headline;

        $urgency = $info !== null ? self::normalizeEnum(self::text($info->urgency ?? null) ?? '', self::ALLOWED_URGENCY, 'Unknown') : 'Unknown';
        $severity = $info !== null ? self::normalizeEnum(self::text($info->severity ?? null) ?? '', self::ALLOWED_SEVERITY, 'Unknown') : 'Unknown';
        $certainty = $info !== null ? self::normalizeEnum(self::text($info->certainty ?? null) ?? '', self::ALLOWED_CERTAINTY, 'Unknown') : 'Unknown';

        $senderName = $info !== null ? self::text($info->senderName ?? null) : null;
        $audience = $info !== null ? self::text($info->audience ?? null) : null;
        $description = $info !== null ? self::text($info->description ?? null) : null;
        $instruction = $info !== null ? self::text($info->instruction ?? null) : null;
        $contact = $info !== null ? self::text($info->contact ?? null) : null;
        $webUrl = $info !== null ? EmergencyAlertRules::sourceUrl(self::text($info->web ?? null)) : null;

        $timing = [];
        foreach (['effective', 'onset', 'expires'] as $field) {
            $raw = $info !== null ? self::text($info->{$field} ?? null) : null;
            $timing[$field] = self::parseTimestamp($raw);
            if ($raw !== null && $timing[$field] === null) {
                return ['accepted' => false, 'reason' => 'invalid_'.$field, 'identifier' => $identifier];
            }
        }

        $areas = [];
        $areaDescs = [];
        if ($info !== null && isset($info->area)) {
            foreach ($info->area as $areaNode) {
                $areaChildren = $ns !== null ? $areaNode->children($ns) : $areaNode->children();
                $desc = self::text($areaChildren->areaDesc ?? null) ?? '';
                if ($desc !== '') {
                    $areaDescs[] = $desc;
                }

                $polygons = [];
                if (isset($areaChildren->polygon)) {
                    foreach ($areaChildren->polygon as $polyNode) {
                        $ring = CapGeometry::parsePolygon((string) $polyNode);
                        if ($ring !== null) {
                            $polygons[] = $ring;
                        }
                    }
                }

                $circles = [];
                if (isset($areaChildren->circle)) {
                    foreach ($areaChildren->circle as $circleNode) {
                        $parsedCircle = CapGeometry::parseCircle((string) $circleNode);
                        if ($parsedCircle !== null) {
                            $circles[] = $parsedCircle;
                        }
                    }
                }

                $geocodes = [];
                if (isset($areaChildren->geocode)) {
                    foreach ($areaChildren->geocode as $geoNode) {
                        $geoChildren = $ns !== null ? $geoNode->children($ns) : $geoNode->children();
                        $gName = self::text($geoChildren->valueName ?? null);
                        $gVal = self::text($geoChildren->value ?? null);
                        if ($gName !== null && $gVal !== null) {
                            $geocodes[] = ['name' => $gName, 'value' => $gVal];
                        }
                    }
                }

                if ($desc !== '' || $polygons !== [] || $circles !== [] || $geocodes !== []) {
                    $areas[] = [
                        'desc' => $desc,
                        'polygons' => $polygons,
                        'circles' => $circles,
                        'geocodes' => $geocodes,
                    ];
                }
            }
        }

        $geometry = CapGeometry::buildFeatureCollection($areas, [
            'identifier' => $identifier,
            'severity' => $severity,
            'category' => $primaryCategory,
        ]);

        $govMatch = GovernorateMatcher::match(
            $areaDescs,
            $headline,
            $audience,
            $description,
            $geometry['bbox'],
        );

        $areaSummary = $areaDescs !== [] ? implode('، ', array_unique($areaDescs)) : null;

        // Strip redundant polygon rings from stored `areas` metadata to keep DB lean
        // (full polygons live cleanly inside `geojson`).
        $compactAreas = array_map(static fn (array $area): array => [
            'desc' => $area['desc'],
            'polygon_count' => count($area['polygons']),
            'circles' => array_map(static fn (array $c): array => [
                'lat' => $c['lat'],
                'lng' => $c['lng'],
                'radius_km' => $c['radius_km'],
            ], $area['circles']),
            'geocodes' => $area['geocodes'],
        ], $areas);

        return [
            'accepted' => true,
            'identifier' => $identifier,
            'data' => [
                'identifier' => $identifier,
                'sender' => $sender,
                'sender_name' => $senderName ?? (string) config('alerts.source_name', 'وزارة الطوارئ وإدارة الكوارث'),
                'sent_at' => $sentAt,
                'status' => EmergencyAlert::STATUS_ACTUAL,
                'msg_type' => $msgType,
                'scope' => EmergencyAlert::SCOPE_PUBLIC,
                'references_raw' => $referencesRaw,
                'referenced_identifiers' => $referencedIdentifiers,
                'language' => $language,
                'category' => $primaryCategory,
                'categories' => $categories !== [] ? $categories : ['Other'],
                'event' => $event,
                'event_code' => $eventCode,
                'response_types' => $responseTypes,
                'urgency' => $urgency,
                'severity' => $severity,
                'certainty' => $certainty,
                'audience' => $audience,
                'headline' => $headline,
                'description' => $description,
                'instruction' => $instruction,
                'contact' => $contact,
                'source_web_url' => $webUrl,
                'effective_at' => $timing['effective'],
                'onset_at' => $timing['onset'],
                'expires_at' => $timing['expires'],
                'areas' => $compactAreas,
                'geojson' => $geometry['geojson'],
                'governorates' => $govMatch['governorates'],
                'is_nationwide' => $govMatch['is_nationwide'],
                'area_summary' => $areaSummary !== null ? mb_substr($areaSummary, 0, 500) : null,
                'centroid_lat' => $geometry['centroid_lat'],
                'centroid_lng' => $geometry['centroid_lng'],
                'bbox' => $geometry['bbox'],
            ],
        ];
    }

    /**
     * Parse CAP `<references>` into message identities.
     *
     * Spec format: whitespace-delimited triplets `sender,identifier,sent`.
     *
     * @return list<array{sender: string, identifier: string, sent: Carbon}>
     */
    public static function parseReferences(?string $raw): array
    {
        if ($raw === null || trim($raw) === '') {
            return [];
        }

        // Respect quoted triplets if any, otherwise split on whitespace.
        preg_match_all('/"([^"]+)"|(\S+)/', trim($raw), $matches);
        $tokens = [];
        foreach ($matches[0] as $i => $full) {
            $token = $matches[1][$i] !== '' ? $matches[1][$i] : $matches[2][$i];
            if ($token !== '') {
                $tokens[] = $token;
            }
        }

        $references = [];
        foreach ($tokens as $token) {
            $parts = explode(',', $token);
            if (count($parts) !== 3 || $parts[0] === '' || $parts[1] === '') {
                continue;
            }

            $sent = self::parseTimestamp($parts[2]);
            if ($sent !== null) {
                $references[] = ['sender' => $parts[0], 'identifier' => $parts[1], 'sent' => $sent];
            }
        }

        return $references;
    }

    private static function loadXml(string $xml): ?SimpleXMLElement
    {
        if (strlen($xml) > self::MAX_DOCUMENT_BYTES) {
            return null;
        }

        $trimmed = trim($xml);
        if ($trimmed === '') {
            return null;
        }

        $previous = libxml_use_internal_errors(true);
        try {
            $document = new DOMDocument;
            $flags = LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING;
            if (defined('LIBXML_NO_XXE')) {
                $flags |= LIBXML_NO_XXE;
            }
            if (! $document->loadXML($trimmed, $flags) || $document->doctype !== null) {
                return null;
            }

            $element = simplexml_import_dom($document);

            return $element instanceof SimpleXMLElement ? $element : null;
        } finally {
            libxml_clear_errors();
            libxml_use_internal_errors($previous);
        }
    }

    private static function resolveCapNamespace(SimpleXMLElement $root): ?string
    {
        $namespaces = $root->getNamespaces(true);
        foreach ($namespaces as $uri) {
            if ($uri === self::CAP_NS || str_starts_with($uri, 'urn:oasis:names:tc:emergency:cap:')) {
                return $uri;
            }
        }

        return null;
    }

    private static function selectPreferredInfo(?SimpleXMLElement $infos, ?string $ns): ?SimpleXMLElement
    {
        if ($infos === null) {
            return null;
        }

        $fallback = null;
        foreach ($infos as $info) {
            $fallback ??= $info;
            $children = $ns !== null ? $info->children($ns) : $info->children();
            $lang = strtolower(self::text($children->language ?? null) ?? '');
            if ($lang === 'ar' || str_starts_with($lang, 'ar-')) {
                return $info;
            }
        }

        return $fallback;
    }

    private static function text(?SimpleXMLElement $node): ?string
    {
        if ($node === null) {
            return null;
        }

        $value = trim((string) $node);

        return $value !== '' ? $value : null;
    }

    private static function parseTimestamp(?string $raw): ?Carbon
    {
        if ($raw === null || ! preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/D', $raw)) {
            return null;
        }

        try {
            $date = Carbon::parse($raw);
            $errors = \DateTimeImmutable::getLastErrors();

            return $errors === false || $errors['warning_count'] === 0 ? $date->utc() : null;
        } catch (\Throwable) {
            return null;
        }
    }

    private static function normalizeMsgType(string $raw): ?string
    {
        return match (strtolower(trim($raw))) {
            'alert' => EmergencyAlert::MSG_ALERT,
            'update' => EmergencyAlert::MSG_UPDATE,
            'cancel' => EmergencyAlert::MSG_CANCEL,
            default => null,
        };
    }

    /**
     * @param  list<string>  $allowed
     */
    private static function normalizeEnum(string $raw, array $allowed, string $fallback): string
    {
        $needle = strtolower(trim($raw));
        foreach ($allowed as $candidate) {
            if (strtolower($candidate) === $needle) {
                return $candidate;
            }
        }

        return $fallback;
    }
}
