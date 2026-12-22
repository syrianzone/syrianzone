<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Push\PushRules;
use App\Services\Push\PushSender;
use App\Services\Push\PushSubscriptions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class NotificationsController extends Controller
{
    /** The page where a visitor picks topics. No key means push is off on this server. */
    public function index(): Response
    {
        return Inertia::render('Notifications/Index', [
            'publicKey' => PushSender::isConfigured() ? config('services.web_push.public_key') : null,
        ]);
    }

    /** Sets the topics of the calling browser. An empty list ends its subscription. */
    public function update(Request $request, PushSubscriptions $subscriptions): JsonResponse
    {
        return Envelope::make($subscriptions->save($request->validate(PushRules::subscription())));
    }
}
