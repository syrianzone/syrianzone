<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Services\Jobs\JobDirectory;
use App\Support\ArabicSearch;
use App\Support\Facts;
use App\Support\Seo\Preview\Preview;
use App\Support\Seo\Preview\PreviewResolver;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/**
 * `/jobs`: its fixed page metadata enriched with a real `dateModified` from
 * the latest successful source check and an `ItemList` JSON-LD of unique open
 * government job openings (linking each item to its official announcement).
 */
final class JobsPreview implements PreviewResolver
{
    private const EMPLOYMENT_TYPES = [
        'full_time' => 'FULL_TIME',
        'part_time' => 'PART_TIME',
        'contract' => 'CONTRACTOR',
        'freelance' => 'CONTRACTOR',
        'internship' => 'INTERN',
        'volunteer' => 'VOLUNTEER',
    ];

    public function __construct(
        private readonly JobDirectory $directory,
    ) {}

    public function resolve(Request $request, string $path): ?Preview
    {
        if ($path !== '/jobs') {
            return null;
        }

        $page = SeoMeta::fixedPage('/jobs');
        if ($page === null) {
            return null;
        }

        try {
            $jobs = $this->directory->jobs();
            $checkedAt = $this->directory->checkedAt();
        } catch (\Throwable) {
            $jobs = [];
            $checkedAt = null;
        }

        $items = [];
        $seen = [];
        foreach ($jobs as $job) {
            $sig = implode('|', [
                ArabicSearch::fold($job['organization']),
                ArabicSearch::fold((string) ($job['unit'] ?? '')),
                ArabicSearch::fold($job['title']),
                $job['field'],
                (string) ($job['employment_type'] ?? ''),
                (string) ($job['deadline'] ?? ''),
            ]);
            if (isset($seen[$sig])) {
                continue;
            }
            $seen[$sig] = true;

            $items[] = [
                '@type' => 'ListItem',
                'position' => count($items) + 1,
                'name' => $job['title'].' — '.$job['organization'],
                'url' => $job['url'],
                'item' => $this->jobPosting($job),
            ];
        }

        $modified = $checkedAt !== null ? Carbon::parse($checkedAt) : $page->modified;

        return new Preview(
            title: $page->title,
            description: $page->description,
            canonicalPath: $page->canonicalPath,
            image: $page->image,
            type: $page->type,
            noindex: $page->noindex,
            schema: $page->schema,
            parent: $page->parent,
            shareTitle: $page->shareTitle,
            published: $page->published,
            modified: $modified,
            mainEntity: $items !== [] ? [
                '@type' => 'ItemList',
                'numberOfItems' => count($items),
                'itemListElement' => $items,
            ] : null,
            extraGraph: $page->extraGraph,
            breadcrumbLabel: $page->breadcrumbLabel,
            parents: $page->parents,
        );
    }

    /**
     * Build a valid Schema.org `JobPosting` node, omitting empty optional fields.
     *
     * @param  array{slug: string, title: string, organization: string, org_type: string, unit: string|null, field: string, employment_type: string|null, governorate: string|null, place: string|null, country: string|null, is_remote: bool, vacancies: int|null, url: string, official_url: string|null, via: string|null, posted_at: string|null, deadline: string|null}  $job
     * @return array<string, mixed>
     */
    private function jobPosting(array $job): array
    {
        $hiringOrganization = array_filter([
            '@type' => 'Organization',
            'name' => trim($job['organization']),
            'department' => $job['unit'] !== null && trim($job['unit']) !== '' ? trim($job['unit']) : null,
        ], static fn (mixed $v): bool => $v !== null && $v !== '');

        $address = $this->jobAddress($job);
        $employmentType = $job['employment_type'] !== null
            ? (self::EMPLOYMENT_TYPES[$job['employment_type']] ?? null)
            : null;

        return array_filter([
            '@type' => 'JobPosting',
            'title' => trim($job['title']),
            'url' => $job['url'],
            'hiringOrganization' => $hiringOrganization,
            'jobLocation' => $address !== null ? [
                '@type' => 'Place',
                'address' => $address,
            ] : null,
            'jobLocationType' => $job['is_remote'] ? 'TELECOMMUTE' : null,
            'employmentType' => $employmentType,
            'datePosted' => $job['posted_at'],
            'validThrough' => $job['deadline'],
        ], static fn (mixed $v): bool => $v !== null && $v !== '' && $v !== []);
    }

    /**
     * @param  array{governorate: string|null, place: string|null, country: string|null}  $job
     * @return array<string, string>|null
     */
    private function jobAddress(array $job): ?array
    {
        $governorate = $job['governorate'] !== null ? Facts::governorate($job['governorate']) : null;
        $region = $governorate['name_ar'] ?? null;
        $locality = $job['place'] !== null && trim($job['place']) !== '' ? trim($job['place']) : null;
        $country = $job['country'] !== null && trim($job['country']) !== '' ? trim($job['country']) : null;

        if ($country === null && ($region !== null || $locality !== null)) {
            $country = 'SY';
        }

        if ($country === null && $region === null && $locality === null) {
            return null;
        }

        return array_filter([
            '@type' => 'PostalAddress',
            'addressLocality' => $locality,
            'addressRegion' => $region,
            'addressCountry' => $country,
        ], static fn (mixed $v): bool => $v !== null && $v !== '');
    }
}
