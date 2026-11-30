<?php

namespace App\Http\Controllers;

use App\Exceptions\DomainActionException;
use App\Exceptions\Transit\TransitActionException;
use App\Http\Controllers\Concerns\ChecksTransitScope;
use App\Http\Responses\Envelope;
use App\Models\Route;
use App\Services\Transit\CombineResult;
use App\Services\Transit\SplitResult;
use App\Services\Transit\TransitAdminService;
use App\Services\Transit\TransitPresenter;
use App\Services\Transit\TransitRouteComposer;
use App\Services\Transit\TransitRules;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response as SymfonyResponse;

/**
 * HTTP adapter for transit moderation.
 *
 * Writes delegate to TransitAdminService, which is also what the agent MCP
 * tools call. This class keeps the scope checks (they need a Request), the
 * per-route validation, and the exact status codes the dashboard already
 * depends on. Domain refusals (TransitActionException) are rendered into
 * standardized JSON error responses by bootstrap/app.php.
 */
class TransitAdminController extends Controller
{
    use ChecksTransitScope;

    public function __construct(
        private readonly TransitAdminService $transit,
        private readonly TransitRouteComposer $composer,
    ) {}

    public function index(Request $request): SymfonyResponse
    {
        return Envelope::make($this->transit->drafts($this->allowedTransitCities($request)));
    }

    public function approve(Request $request, $id): SymfonyResponse
    {
        $validated = $request->validate(TransitRules::approval());

        $draft = $this->transit->draftOrFail($id, withLinkedRoute: true);

        $this->ensureTransitCityAccess($request, $draft->city_id, [PermissionCatalogue::TRANSIT_APPROVE]);

        if ($draft->route_id) {
            $linkedCityId = $this->transit->routeCityId($draft->route_id);
            $this->ensureTransitCityAccess($request, $linkedCityId, [PermissionCatalogue::TRANSIT_APPROVE]);
        }

        return $this->respond(
            'تعذّر اعتماد المسودة. أعد المحاولة، وإن تكرّر الخطأ أبلغ المشرف.',
            fn () => $this->transit->approveDraft(
                Actor::fromRequest($request),
                $draft,
                $validated['color_index'] ?? null,
            ),
            fn (Route $approved) => $this->routeWritten($approved, $draft->route_id ? 'Draft approved and route updated' : 'Draft approved'),
        );
    }

    public function reject(Request $request, $id): SymfonyResponse
    {
        $validated = $request->validate(TransitRules::rejection(), TransitRules::rejectionMessages());

        $draft = $this->transit->draftOrFail($id);

        $this->ensureTransitCityAccess($request, $draft->city_id, [PermissionCatalogue::TRANSIT_REJECT]);

        if ($draft->route_id) {
            $linkedCityId = $this->transit->routeCityId($draft->route_id);
            $this->ensureTransitCityAccess($request, $linkedCityId, [PermissionCatalogue::TRANSIT_REJECT]);
        }

        $this->transit->rejectDraft(
            Actor::fromRequest($request),
            $draft,
            $validated['reason'] ?? null,
        );

        return $this->done('Draft rejected');
    }

    public function getPublishedRoutes(Request $request): SymfonyResponse
    {
        return Envelope::make($this->transit->routes($this->allowedTransitCities($request)));
    }

    public function getLogs(Request $request): SymfonyResponse
    {
        return Envelope::make($this->transit->logs($this->allowedTransitCities($request)));
    }

    public function updateRouteStatus(Request $request, $id): SymfonyResponse
    {
        $validated = $request->validate(TransitRules::routeStatus());

        $route = $this->transit->routeOrFail($id);

        $this->ensureTransitCityAccess($request, $route->city_id, [PermissionCatalogue::TRANSIT_EDIT_ROUTES]);

        try {
            $updated = $this->transit->setRouteStatus(
                Actor::fromRequest($request),
                $route,
                $validated['status'],
            );
        } catch (TransitActionException $e) {
            // "Already <status>" has always answered 200 here, unlike the other
            // refusals. The admin form treats it as a no-op success, so it is
            // preserved rather than normalised.
            if ($e->kind === TransitActionException::STATUS_UNCHANGED) {
                return $this->routeWritten($route, $e->getMessage());
            }

            throw $e;
        } catch (\Exception $e) {
            return $this->failure('تعذّر تحديث حالة الخط. أعد المحاولة، وإن تكرّر الخطأ أبلغ المشرف.', $e);
        }

        return $this->routeWritten($updated, 'Route status updated successfully');
    }

    public function moveRoute(Request $request, $id): SymfonyResponse
    {
        $validated = $request->validate(TransitRules::routeMove());

        $route = $this->transit->routeOrFail($id);

        $this->ensureTransitCitiesAccess(
            $request,
            [$route->city_id, $validated['city_id']],
            [PermissionCatalogue::TRANSIT_EDIT_ROUTES],
        );

        return $this->respond(
            'تعذّر نقل الخط. أعد المحاولة، وإن تكرّر الخطأ أبلغ المشرف.',
            fn () => $this->transit->moveRoute(
                Actor::fromRequest($request),
                $route,
                $validated['city_id'],
            ),
            fn (Route $moved) => $this->routeWritten($moved, 'Route moved successfully'),
        );
    }

    /**
     * Delete a route and its geometry/pivot rows, dropping stops that no
     * longer belong to any route. Governorate-scoped via transit.delete_routes.
     */
    public function destroy(Request $request, $id): SymfonyResponse
    {
        $route = $this->transit->routeOrFail($id);

        $this->ensureTransitCityAccess($request, $route->city_id, [PermissionCatalogue::TRANSIT_DELETE_ROUTES]);

        return $this->respond(
            'تعذّر حذف الخط. أعد المحاولة، وإن تكرّر الخطأ أبلغ المشرف.',
            fn () => $this->transit->destroyRoute(Actor::fromRequest($request), $route),
            // No body: neither this release's admin map nor the previous
            // one reads anything from a delete's answer.
            fn () => response()->noContent(),
        );
    }

    public function updateRoute(Request $request, $id): SymfonyResponse
    {
        $route = $this->transit->routeOrFail($id);

        // Guard before validation: an out-of-scope caller learns nothing about
        // the payload.
        $this->ensureTransitCityAccess($request, $route->city_id, [PermissionCatalogue::TRANSIT_EDIT_ROUTES]);

        $validated = $request->validate(TransitRules::routeEdit());

        $updateData = array_intersect_key($validated, array_flip([
            'name_ar', 'name_en', 'color_index', 'price_new', 'price_old',
        ]));

        // $request->has() semantics: an explicit null is a real instruction to
        // clear the column, so only wholly-absent keys are dropped.
        foreach (['name_ar', 'name_en', 'color_index', 'price_new', 'price_old'] as $field) {
            if (! $request->has($field)) {
                unset($updateData[$field]);
            }
        }

        if ($updateData === []) {
            return response()->json([
                'message' => 'لم يصل أي تعديل. أرسل حقلاً واحداً على الأقل: الاسم العربي، الاسم الإنجليزي، لون الخط، التسعيرة الجديدة أو القديمة.',
            ], 400);
        }

        if (isset($updateData['color_index'])) {
            $updateData['color_index'] = (int) $updateData['color_index'];
        }

        $updated = $this->transit->updateRoute(
            Actor::fromRequest($request),
            $route,
            $updateData,
        );

        return $this->routeWritten($updated, 'Route updated');
    }

    public function combineRoutes(Request $request): SymfonyResponse
    {
        $validated = $request->validate(TransitRules::combine());

        $routeA = $this->transit->routeOrFail($validated['route_a_id']);
        $routeB = $this->transit->routeOrFail($validated['route_b_id']);

        $this->ensureTransitCitiesAccess($request, [$routeA->city_id, $routeB->city_id], [PermissionCatalogue::TRANSIT_EDIT_ROUTES]);

        return $this->respond(
            'تعذّر دمج الخطين. أعد المحاولة، وإن تكرّر الخطأ أبلغ المشرف.',
            fn () => $this->composer->combine(
                Actor::fromRequest($request),
                $routeA,
                $routeB,
                $validated,
            ),
            fn (CombineResult $result) => $this->routeWritten($result->written(), 'Routes combined successfully'),
        );
    }

    public function splitRoute(Request $request): SymfonyResponse
    {
        $validated = $request->validate(TransitRules::split());

        $route = $this->transit->routeOrFail($validated['route_id']);

        $this->ensureTransitCityAccess($request, $route->city_id, [PermissionCatalogue::TRANSIT_EDIT_ROUTES]);

        return $this->respond(
            'تعذّر تقسيم الخط. أعد المحاولة، وإن تكرّر الخطأ أبلغ المشرف.',
            fn () => $this->composer->split(
                Actor::fromRequest($request),
                $route,
                $validated['split_stop_id'],
                $validated,
            ),
            fn (SplitResult $result) => Envelope::make(
                ['route_a' => $this->stored($result->first()), 'route_b' => $this->stored($result->second())],
                meta: ['message' => 'Route split successfully'],
            ),
        );
    }

    /**
     * The stops along a route, in order, each with its `[longitude, latitude]`.
     *
     * @response array{data: list<array{id: string, name_ar: string, coordinates: array{float, float}}>}
     */
    public function getRouteStops(Request $request, $id): SymfonyResponse
    {
        $route = $this->transit->routeOrFail($id);

        $this->ensureTransitCityAccess($request, $route->city_id, [PermissionCatalogue::TRANSIT_REVIEW_DRAFTS]);

        $formatted = $route->stopPoints()->map(function ($s) {
            $coords = json_decode((string) $s->geojson, true)['coordinates'] ?? [0, 0];

            return [
                'id' => $s->id,
                'name_ar' => $s->name_ar,
                'coordinates' => $coords,
            ];
        });

        return Envelope::make($formatted->values());
    }

    /**
     * A route's line and its stops as a GeoJSON FeatureCollection.
     *
     * Answered as plain GeoJSON, not inside `data`: the admin map of the
     * previous release reads `type` and `features` at the top level, so the
     * envelope would have to carry the whole geometry twice for a release
     * (ADR-0003), and a route's line is the largest body this API sends.
     */
    public function getRouteGeoJson(Request $request, $id, TransitPresenter $presenter): SymfonyResponse
    {
        $route = $this->transit->routeOrFail($id);

        $this->ensureTransitCityAccess($request, $route->city_id, [PermissionCatalogue::TRANSIT_REVIEW_DRAFTS]);

        $geomJson = $this->transit->routeGeometryJson($route);

        $features = [];
        if ($geomJson) {
            $features[] = $presenter->routeFeature($route, json_decode($geomJson, true));
        }

        foreach ($route->stopPoints() as $s) {
            $stopGeomJson = $s->geojson;
            if ($stopGeomJson) {
                $features[] = $presenter->stopFeature($s, json_decode($stopGeomJson, true));
            }
        }

        return response()->json([
            'type' => 'FeatureCollection',
            'features' => $features,
        ]);
    }

    /**
     * A write's answer: the route it wrote is `data` and the confirmation is
     * `meta.message`.
     */
    private function routeWritten(Route $route, string $message): JsonResponse
    {
        return Envelope::make($this->stored($route), meta: ['message' => $message]);
    }

    /**
     * The route as stored, with every column: a route a write has just created
     * holds only the attributes that write set (no `user_id`, no
     * `withdrawn_for_draft_id`), and the answer must not depend on that.
     */
    private function stored(Route $route): Route
    {
        return $route->fresh() ?? $route;
    }

    /** A write with nothing to return but its confirmation, `meta.message`. */
    private function done(string $message): JsonResponse
    {
        return Envelope::make(null, meta: ['message' => $message]);
    }

    /**
     * Run a domain action, keeping the controller's two failure contracts.
     *
     * Refusals are domain answers: `bootstrap/app.php` renders them with the
     * status the exception carries, so they are rethrown untouched. An
     * unexpected failure keeps the legacy `{message, error}` envelope of
     * `failure()`, which legacy callers reading `<error>` depend on — and which
     * is why a plain catch around the whole call would swallow refusals into a
     * 500.
     *
     * @template TReturn
     *
     * @param  callable(): TReturn  $action
     * @param  callable(TReturn): SymfonyResponse  $success
     */
    private function respond(string $failureMessage, callable $action, callable $success): SymfonyResponse
    {
        try {
            $result = $action();
        } catch (DomainActionException $e) {
            throw $e;
        } catch (\Exception $e) {
            return $this->failure($failureMessage, $e);
        }

        return $success($result);
    }

    /**
     * The legacy `{message, error}` envelope for an unexpected failure.
     *
     * The shape is a released contract (mobile clients read `<message>` and
     * legacy callers read `<error>`), so it is produced in one place here. The
     * text is the Arabic sentence the caller passed, in both keys: the exception
     * message is for the log, not for a browser — a `QueryException` there
     * would publish SQL and table names.
     */
    private function failure(string $message, \Exception $e): JsonResponse
    {
        Log::error($message, ['exception' => $e]);

        return response()->json([
            'message' => $message,
            'error' => $message,
        ], 500);
    }
}
