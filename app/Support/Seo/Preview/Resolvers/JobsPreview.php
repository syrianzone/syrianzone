<?php

namespace App\Support\Seo\Preview\Resolvers;

use App\Services\Jobs\JobDirectory;
use App\Support\ArabicSearch;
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
}
