<?php

use App\Http\Controllers\Admin\AmanLinkAdminController;
use App\Http\Controllers\Admin\CivicAdminPagesController;
use App\Http\Controllers\Admin\NewsMapAdminController;
use Illuminate\Support\Facades\Route;

// Inertia admin pages for Crossings, Syrian Sites, House Members 2026 and the news map.
// Intended to be required from routes/web.php.
Route::middleware(['auth', 'superadmin'])->group(function () {
    Route::get('/admin/aman-links', [AmanLinkAdminController::class, 'index'])
        ->name('admin.aman-links.index');

    Route::get('/admin/crossings', [CivicAdminPagesController::class, 'crossings'])
        ->name('admin.crossings.index');

    Route::get('/admin/sites', [CivicAdminPagesController::class, 'sites'])
        ->name('admin.sites.index');

    Route::get('/admin/house', [CivicAdminPagesController::class, 'house'])
        ->name('admin.house.index');

    Route::get('/admin/news-map', [NewsMapAdminController::class, 'renderIndex'])
        ->name('admin.news-map.index');
});
