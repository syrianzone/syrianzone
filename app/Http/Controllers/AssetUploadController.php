<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Admin\AssetLibrary;
use App\Services\Admin\AssetRules;
use App\Support\Auth\Actor;
use Aws\Exception\AwsException;
use Aws\S3\S3Client;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class AssetUploadController extends Controller
{
    public function index()
    {
        return inertia('Admin/AssetManager/Index');
    }

    private function r2Client(): S3Client
    {
        // A bound client replaces the configured one (tests bind a mock).
        if (app()->bound(S3Client::class)) {
            return app(S3Client::class);
        }

        $cfg = config('filesystems.disks.r2');

        if (empty($cfg['endpoint']) || empty($cfg['key']) || empty($cfg['secret']) || empty($cfg['bucket'])) {
            abort(503, 'R2 storage is not configured.');
        }

        return new S3Client([
            'version'                 => 'latest',
            'region'                  => $cfg['region'] ?? 'auto',
            'endpoint'                => $cfg['endpoint'],
            'use_path_style_endpoint' => $cfg['use_path_style_endpoint'] ?? true,
            'credentials'             => [
                'key'    => $cfg['key'],
                'secret' => $cfg['secret'],
            ],
        ]);
    }

    /**
     * Cache key for the first page (no cursor).
     */
    private const FIRST_PAGE_CACHE_KEY = AssetLibrary::FIRST_PAGE_CACHE_KEY;

    /** @var list<string> */
    private const ALLOWED_FOLDERS = [
        'uploads', 'downloads', 'tierlist', 'syofficial', 'govapps',
        'avatars', 'guesswho', 'places', 'compass',
    ];

    /** @var list<string> */
    private const ALLOWED_EXTENSIONS = AssetRules::ALLOWED_EXTENSIONS;

    /**
     * List assets from Cloudflare R2 with cursor-based pagination.
     * Uses S3 ListObjectsV2 directly so we never fetch the whole bucket.
     */
    public function list(Request $request)
    {
        $validated = $request->validate(AssetRules::listing());
        $cursor  = $validated['cursor'] ?? null;
        $perPage = min((int) ($validated['per_page'] ?? 50), 200);
        $refresh = (bool) ($validated['refresh'] ?? false);

        // Only cache the first page (no cursor); deep pages are cheap anyway.
        $isFirstPage = empty($cursor);
        $cacheKey    = $isFirstPage ? self::FIRST_PAGE_CACHE_KEY : null;

        if ($isFirstPage && $refresh) {
            Cache::forget($cacheKey);
        }

        $fetch = function () use ($cursor, $perPage) {
            $cfg    = config('filesystems.disks.r2');
            $client = $this->r2Client();
            $disk   = Storage::disk('r2');

            $params = [
                'Bucket'  => $cfg['bucket'],
                'MaxKeys' => $perPage,
            ];
            if (!empty($cursor)) {
                $params['ContinuationToken'] = $cursor;
            }

            $response = $client->listObjectsV2($params);

            $files = [];
            foreach ($response['Contents'] ?? [] as $object) {
                $path = $object['Key'];

                if (Str::startsWith(basename($path), '.')) {
                    continue;
                }

                $parts    = explode('/', $path);
                $folder   = count($parts) > 1
                    ? implode('/', array_slice($parts, 0, -1))
                    : 'root';
                $filename = basename($path);

                $files[] = [
                    'path'          => $path,
                    'filename'      => $filename,
                    'folder'        => $folder,
                    'size'          => (int) ($object['Size'] ?? 0),
                    'last_modified' => isset($object['LastModified'])
                        ? (int) $object['LastModified']->getTimestamp()
                        : null,
                    'url'           => $disk->url($path),
                ];
            }

            return [
                'files'       => $files,
                'next_cursor' => $response['NextContinuationToken'] ?? null,
                'has_more'    => (bool) ($response['IsTruncated'] ?? false),
            ];
        };

        try {
            $result = $isFirstPage
                ? Cache::remember($cacheKey, 300, $fetch)
                : $fetch();
        } catch (\Throwable $e) {
            report($e);

            // A tampered cursor (ContinuationToken) is refused by the storage
            // with a 400: that one is the caller's mistake. Anything else
            // (storage not configured, unreachable, credentials refused) is
            // not, and must not be reported as a bad cursor.
            if (! $isFirstPage && $e instanceof AwsException && $e->getStatusCode() === 400) {
                return response()->json(['success' => false, 'message' => 'Invalid cursor.'], 422);
            }

            return response()->json(['success' => false, 'message' => 'تعذر الوصول إلى مخزن الملفات. حاول مجدداً بعد قليل.'], 503);
        }

        // One cursor page: the files are `data`; where the next page starts
        // and this page's byte total are `meta`.
        $meta = [
            'next_cursor' => $result['next_cursor'],
            'has_more'    => $result['has_more'],
            'total_size'  => (int) array_sum(array_column($result['files'], 'size')),
        ];

        return Envelope::make(
            $result['files'],
            meta: $meta,
            // previous: the pre-envelope keys, for one release (ADR-0003)
            previous: ['success' => true, 'files' => $result['files']] + $meta,
        );
    }

    public function store(Request $request, AssetLibrary $assets)
    {
        $request->validate(AssetRules::upload());

        $file   = $request->file('file');
        $rawFolder = trim((string) $request->input('folder', 'uploads'), '/');
        if (str_contains($rawFolder, '..')) {
            return response()->json(['success' => false, 'message' => 'This folder is not allowed.'], 422);
        }

        $folder = trim((string) preg_replace('/[^a-zA-Z0-9_\-\/]/', '', $rawFolder), '/') ?: 'uploads';
        $top = explode('/', $folder)[0] ?? '';
        if (! in_array($top, self::ALLOWED_FOLDERS, true)) {
            return response()->json(['success' => false, 'message' => 'This folder is not allowed.'], 422);
        }

        // Derive the stored extension from content sniffing, never the client filename,
        // and enforce the explicit allowlist (blocking html/htm/svg/js/xml/php).
        $extension = strtolower((string) $file->extension());
        if (! in_array($extension, self::ALLOWED_EXTENSIONS, true)) {
            return response()->json(['success' => false, 'message' => 'File type is not allowed.'], 422);
        }

        $originalName = pathinfo($file->getClientOriginalName(), PATHINFO_FILENAME);
        $cleanName    = Str::slug($originalName) ?: 'asset';
        $filename     = $cleanName . '-' . Str::random(6) . '.' . $extension;

        $path = $folder . '/' . $filename;

        $url = $assets->store(Actor::fromRequest($request), $file, $folder, $filename);

        $stored = [
            'url'      => $url,
            'path'     => $path,
            'filename' => $filename,
            'size'     => (int) $file->getSize(),
        ];

        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make($stored, 201, previous: ['success' => true] + $stored);
    }

    public function destroy(Request $request, AssetLibrary $assets)
    {
        $request->validate(AssetRules::destroy());

        $path = trim($request->input('path'), '/');

        // Allowlist: keys must live under a known top-level folder and must
        // not traverse. Without this any superadmin session (or CSRF'd browser)
        // could delete avatars, entity icons, or the brandkit zip.
        $top = explode('/', $path)[0] ?? '';
        if (str_contains($path, '..') || ! in_array($top, self::ALLOWED_FOLDERS, true)) {
            return response()->json(['success' => false, 'message' => 'This path cannot be deleted.'], 422);
        }

        if ($assets->delete(Actor::fromRequest($request), $path)) {
            // No body: neither this release's page nor the previous one
            // reads anything from a delete's answer.
            return response()->noContent();
        }

        return response()->json(['success' => false, 'message' => 'الملف غير موجود'], 404);
    }
}

