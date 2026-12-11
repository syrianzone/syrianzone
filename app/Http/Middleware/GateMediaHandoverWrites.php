<?php

namespace App\Http\Middleware;

use App\Support\MediaWriterGate;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class GateMediaHandoverWrites
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->isMethodSafe() && ! $request->is('auth/google/callback')) {
            return $next($request);
        }

        return MediaWriterGate::run(
            config('filesystems.media_writer_gate'),
            fn (): Response => $next($request),
            fn (): Response => response()->json([
                'message' => 'رفع الملفات والتعديلات متوقفان مؤقتاً. حاول مرة أخرى بعد قليل.',
            ], 503, ['Retry-After' => '5', 'Cache-Control' => 'no-store']),
        );
    }
}
