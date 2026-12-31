<?php

use App\Http\Controllers\Admin\DirectoryParityAdminController;
use App\Http\Controllers\Admin\GovWebAdminController;
use App\Http\Controllers\Admin\MinistryAdminController;
use App\Http\Controllers\Admin\WildlifeAdminController;
use Illuminate\Support\Facades\Route;

// Inertia admin consoles for Wildlife, GovWeb Observatory, Ministries Hierarchy,
// and Directory Parity & Host Lookup (ADM-H1).
// Intended to be required at top-level from routes/web.php.
Route::middleware('auth')->group(function () {
    Route::get('/admin/wildlife', [WildlifeAdminController::class, 'renderIndex'])
        ->middleware(['wildlife_admin', 'wildlife_admin:any'])
        ->name('admin.wildlife.index');

    Route::get('/admin/gov-web', [GovWebAdminController::class, 'renderIndex'])
        ->middleware(['govweb_admin', 'govweb_admin:any'])
        ->name('admin.gov-web.index');

    Route::get('/admin/ministries', [MinistryAdminController::class, 'renderIndex'])
        ->middleware(['govtcvs_admin', 'govtcvs_admin:govtcvs.slots'])
        ->name('admin.ministries.index');

    Route::get('/admin/directories', [DirectoryParityAdminController::class, 'renderIndex'])
        ->middleware('superadmin')
        ->name('admin.directories.index');
});
