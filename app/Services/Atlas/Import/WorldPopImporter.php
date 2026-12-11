<?php

namespace App\Services\Atlas\Import;

use App\Models\Atlas\AtlasUnit;
use App\Services\Atlas\AtlasIndicators;

/**
 * WorldPop's modelled population (Global2 R2025A, constrained, 100 m) summed
 * per official district and governorate, from the committed
 * `worldpop/<year>/units.csv` (scripts/atlas/fetch-worldpop.mjs). An
 * independent check on DTM's key-informant estimates: a model, not a count.
 *
 * Two measures: the population and the density over the unit's area. The
 * file must cover every unit, and the districts of each governorate must add
 * up to it.
 */
class WorldPopImporter extends DatasetImporter
{
    public const COLUMNS = ['unit_id', 'population'];

    /** Each district is rounded to a whole person on its own, so a governorate may differ from its districts' sum by up to one person per district. */
    private const ROUNDING_SLACK = 71;

    public function source(): string
    {
        return AtlasIndicators::WORLDPOP;
    }

    protected function folder(): string
    {
        return 'worldpop';
    }

    protected function reportedIndicator(): string
    {
        return 'population_modelled';
    }

    protected function citation(array $provenance): array
    {
        $year = $this->string($provenance, 'version');

        return [
            'publisher_ar' => 'WorldPop، جامعة ساوثهامبتون',
            'title_ar' => "التوزيع المكاني للسكان في سوريا، تقدير عام {$year} (الإصدار R2025A)",
            'method_ar' => 'نموذج يوزّع مجاميع السكان على خلايا بدقة 100 متر اعتماداً على المباني المرصودة بالأقمار الصناعية ومتغيرات أخرى، ثم تُجمع الخلايا ضمن حدود كل منطقة رسمية.',
            'caveat_ar' => 'تقدير نموذجي مستقل عن تقديرات المنظمة الدولية للهجرة، ولا يرصد حركة النزوح والعودة الأخيرة. يُعرض للمقارنة.',
        ];
    }

    protected function values(string $snapshot, array $provenance): array
    {
        $units = AtlasUnit::query()->get(['id', 'level', 'governorate_id', 'area_km2'])->keyBy('id');
        $people = [];
        foreach ($this->readCsv("{$snapshot}/units.csv", self::COLUMNS) as $row) {
            $where = "units.csv {$row['unit_id']}";
            if (! isset($units[$row['unit_id']])) {
                throw new AtlasImportException("{$where}: unknown unit");
            }
            $people[$row['unit_id']] = $this->count($row['population'], "{$where} population");
        }
        if ($missing = array_diff($units->keys()->all(), array_keys($people))) {
            throw new AtlasImportException('units.csv has no population for '.implode(', ', $missing));
        }

        $byGovernorate = [];
        foreach ($units as $unit) {
            if ($unit->level === AtlasUnit::LEVEL_DISTRICT) {
                $byGovernorate[$unit->governorate_id] = ($byGovernorate[$unit->governorate_id] ?? 0) + $people[$unit->id];
            }
        }
        foreach ($units as $unit) {
            $districts = $byGovernorate[$unit->governorate_id] ?? null;
            if ($unit->level === AtlasUnit::LEVEL_GOVERNORATE && $districts !== null && abs($districts - $people[$unit->id]) > self::ROUNDING_SLACK) {
                throw new AtlasImportException("{$unit->id}: its districts add up to {$districts}, the governorate to {$people[$unit->id]}");
            }
        }

        $values = [];
        foreach ($people as $unitId => $population) {
            $values[] = ['indicator' => 'population_modelled', 'unit' => $unitId, 'value' => (float) $population];
            $area = $units[$unitId]->area_km2;
            if ($area !== null && $area > 0) {
                $values[] = ['indicator' => 'density_modelled', 'unit' => $unitId, 'value' => $population / $area];
            }
        }

        return $values;
    }
}
