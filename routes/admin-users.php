<?php

use App\Http\Controllers\Admin\UsersAdminController;
use Illuminate\Support\Facades\Route;

// Inertia Users & Permissions Manager (required from routes/web.php). Its
// JSON API lives in routes/admin.php.
// Superadmins automatically satisfy `users_admin:users.ban`.
Route::middleware(['auth', 'users_admin:users.ban'])
    ->get('/admin/users', [UsersAdminController::class, 'index'])
    ->name('admin.users.index');
