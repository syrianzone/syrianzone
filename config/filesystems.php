<?php

return [

    'default' => env('FILESYSTEM_DISK', 'local'),

    // disk used for user-facing media (place photos, avatars); tests rely on the
    // 'public' default so Storage::fake('public') keeps working untouched
    'media_disk' => env('MEDIA_DISK', 'public'),

    'media_writer_gate' => env('MEDIA_WRITER_GATE_DIRECTORY'),

    // Every public base of the media store, the current one and each earlier
    // one. A stored row keeps the url it was written with, so its host stays ours
    // (App\Support\MediaStore::hosts()) after R2_URL and media.json move on. Add a
    // base in the release that starts to use it, and never remove one.
    'media_bases' => [
        'https://media.syrian.zone',
        'https://pub-1d51b625c56e4fd085c58a79672e1b15.r2.dev',
    ],

    'disks' => [

        'local' => [
            'driver' => 'local',
            'root' => storage_path('app/private'),
            'serve' => true,
            'throw' => false,
            'report' => false,
        ],

        'public' => [
            'driver' => 'local',
            'root' => storage_path('app/public'),
            'url' => env('APP_URL').'/storage',
            'visibility' => 'public',
            'throw' => false,
            'report' => false,
        ],

        's3' => [
            'driver' => 's3',
            'key' => env('AWS_ACCESS_KEY_ID'),
            'secret' => env('AWS_SECRET_ACCESS_KEY'),
            'region' => env('AWS_DEFAULT_REGION'),
            'bucket' => env('AWS_BUCKET'),
            'url' => env('AWS_URL'),
            'endpoint' => env('AWS_ENDPOINT'),
            'use_path_style_endpoint' => env('AWS_USE_PATH_STYLE_ENDPOINT', false),
            'throw' => false,
            'report' => false,
        ],

        'r2' => [
            'driver' => env('MEDIA_WRITER_GATE_DIRECTORY') ? 'guarded-media-s3' : 's3',
            'key' => env('R2_ACCESS_KEY_ID'),
            'secret' => env('R2_SECRET_ACCESS_KEY'),
            'region' => 'auto',
            'bucket' => env('R2_BUCKET'),
            'url' => env('R2_URL'),
            'endpoint' => env('R2_ENDPOINT'),
            'use_path_style_endpoint' => true,
            'throw' => false,
            'report' => false,
        ],

        'backups' => [
            'driver' => 'local',
            'root' => storage_path('app/backups'),
            'throw' => false,
        ],

        // Offsite copy of the db backups. Separate PRIVATE bucket: the media
        // bucket is world-readable via its r2.dev url, a db dump must never land there.
        // Separate creds too: the media token is scoped to its bucket only.
        'r2-backups' => [
            'driver' => 's3',
            'key' => env('R2_BACKUP_ACCESS_KEY_ID', env('R2_ACCESS_KEY_ID')),
            'secret' => env('R2_BACKUP_SECRET_ACCESS_KEY', env('R2_SECRET_ACCESS_KEY')),
            'region' => 'auto',
            'bucket' => env('R2_BACKUP_BUCKET'),
            'endpoint' => env('R2_ENDPOINT'),
            'use_path_style_endpoint' => true,
            'throw' => false,
            'report' => false,
        ],

    ],

    'links' => [
        public_path('storage') => storage_path('app/public'),
    ],

];
