<?php

use Illuminate\Support\Facades\Schedule;

// Production only, deliberately.
//
// backup:clean applies the retention policy to every configured destination
// disk. A staging box that ever picked up R2_BACKUP_BUCKET would happily prune
// production's archives, so the schedule is gated on the environment rather
// than trusting staging's .env to stay blank forever. Belt and braces.
if (app()->environment('production')) {
    Schedule::command('backup:clean')->daily()->at('01:00');
    Schedule::command('backup:run --only-db')->everySixHours();
    Schedule::command('tierlist:detect-rank-changes')
        ->everyFiveMinutes()
        ->withoutOverlapping(10)
        ->onOneServer();
    Schedule::command('indexnow:submit')
        ->everyFiveMinutes()
        ->withoutOverlapping(10)
        ->onOneServer();
    // Re-open every link of the Syrians-abroad directory once a month; the
    // results reach editors in the admin queue. Production only, like the
    // other jobs that call third-party sites.
    Schedule::command('abroad:check-links')
        ->monthlyOn(1, '04:00')
        ->withoutOverlapping(60)
        ->onOneServer();

    // Read the official job pages of /jobs every morning (06:30 in Damascus):
    // new openings appear, filled and expired ones close.
    Schedule::command('jobs:sync')
        ->dailyAt('03:30')
        ->withoutOverlapping(60)
        ->onOneServer();

    // Read what the official channels posted into the news map.
    Schedule::command('news-map:sync')
        ->everyFiveMinutes()
        ->runInBackground()
        ->withoutOverlapping(30)
        ->onOneServer();

    // Sync official national early warning CAP 1.2 alerts from ClimWeb.
    Schedule::command('alerts:sync')
        ->everyFifteenMinutes()
        ->runInBackground()
        ->withoutOverlapping(14)
        ->onOneServer();

    // Refresh Codex open-source project metadata (stars, forks, issues, last
    // push) via GitHub REST with ETag caching for unchanged repositories.
    Schedule::command('codex:sync-projects')
        ->dailyAt('04:15')
        ->runInBackground()
        ->withoutOverlapping(30)
        ->onOneServer();

    // Refresh Codex directory repository contributors weekly via GitHub REST
    // with ETag caching, persisting the snapshot in `site_settings` so new
    // projects added in `/admin/codex` are included automatically without PRs.
    Schedule::command('codex:sync-contributors')
        ->weeklyOn(0, '06:00')
        ->runInBackground()
        ->withoutOverlapping(30)
        ->onOneServer();

    // Note: `gov-web:scan` requires Python + Playwright/Chromium which are not
    // shipped in the lean PHP production container; monthly scans run externally
    // and publish snapshots via the `record-gov-web-audit` MCP tool.
}

// Sync hotel data from HalaSyria every 2 days at 03:00
Schedule::command('hotels:sync')->cron('0 3 */2 * *');

// Prune stale Guess Who rooms daily so guess_who_games stays bounded.
// Runs on all envs (cheap delete); safe on staging (own DB).
Schedule::command('guesswho:prune')->daily();

// Erase accounts their owners deleted more than 30 days ago (the grace period
// in which signing in reopens them). Every env: each has its own users.
Schedule::command('accounts:purge-deleted')->daily()->withoutOverlapping(30);

// Settle online «الأربعة تربح» clocks nobody is looking at: a side that ran
// out of time loses, an unjoined game expires after 24 h. Every env.
Schedule::command('arbaa:sweep')->everyFiveMinutes()->withoutOverlapping(10);

// The same for online «شطرنج»: flag falls nobody watched, unjoined games.
Schedule::command('chess:sweep')->everyMinute()->withoutOverlapping(5);

// And for the online tables («طرنيب», «تركس», «لودو», «برسيس»): computer turns, timed-out
// players and the next deal at tables nobody is looking at.
Schedule::command('cards:sweep')->everyMinute()->withoutOverlapping(5);

// Push notifications (docs/modules/pwa.md). Both send nothing without keys.
Schedule::command('push:prayer')->everyMinute()->onOneServer();
// Once a day from 10:00 in Damascus, after the morning's jobs:sync. The command
// itself sends one digest a day; the window covers a minute the scheduler skips.
Schedule::command('push:digest')->everyFiveMinutes()->between('7:00', '9:00')->onOneServer();
