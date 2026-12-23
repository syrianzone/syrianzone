<?php

namespace App\Http\Controllers;

use App\Services\Governorates\EmergencyContacts;
use App\Services\Governorates\GovernorateDataService;
use App\Support\VCard;
use Illuminate\Database\QueryException;
use Illuminate\Http\Response as HttpResponse;
use Inertia\Inertia;
use Inertia\Response;

class GovernorateController extends Controller
{
    public function __construct(
        private readonly GovernorateDataService $data,
    ) {}

    public function index(): Response
    {
        return Inertia::render('Governorates/Index', $this->data->forHub());
    }

    public function show(string $id): Response
    {
        $payload = $this->data->forGovernorate($id);
        abort_if($payload === null, 404);

        return Inertia::render('Governorates/Show', $payload);
    }

    /** The governorate's emergency numbers as phone contacts; `inline` lets an iPhone preview them. */
    public function emergencyContacts(string $id, EmergencyContacts $emergency): HttpResponse
    {
        try {
            $contacts = $emergency->forGovernorate($id);
        } catch (QueryException $e) {
            report($e);
            abort(503);
        }
        abort_if($contacts === null, 404);

        return response(VCard::file($contacts), 200, [
            'Content-Type' => 'text/vcard; charset=utf-8',
            'Content-Disposition' => "inline; filename=emergency-{$id}.vcf",
        ]);
    }
}
