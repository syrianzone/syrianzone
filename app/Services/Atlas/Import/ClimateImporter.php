<?php

namespace App\Services\Atlas\Import;

use App\Models\Atlas\AtlasUnit;
use App\Services\Atlas\AtlasIndicators;
use App\Support\Facts;

/**
 * The last 12 months at each governorate capital against the 1991–2020 normal,
 * from the committed `climate/<month>/climate.csv` (monthly ERA5 means and
 * sums from the Open-Meteo Historical Weather API,
 * scripts/atlas/fetch-climate.mjs). Governorates only: one capital each.
 *
 * Every calendar month weighs the same in the 12-month figures and in the
 * normal, so the two compare like with like.
 */
class ClimateImporter extends DatasetImporter
{
    public const COLUMNS = ['governorate_id', 'month', 'temperature_mean_c', 'precipitation_mm', 'days'];

    public const NORMAL_FROM = 1991;

    public const NORMAL_TO = 2020;

    public function source(): string
    {
        return AtlasIndicators::CLIMATE;
    }

    protected function folder(): string
    {
        return 'climate';
    }

    protected function reportedIndicator(): string
    {
        return 'temperature_anomaly_c';
    }

    protected function citation(array $provenance): array
    {
        return [
            'publisher_ar' => 'Open-Meteo، اعتماداً على إعادة تحليل ERA5 من خدمة كوبرنيكوس لتغير المناخ',
            'title_ar' => 'بيانات الطقس التاريخية (ERA5) لمراكز المحافظات',
            'method_ar' => 'متوسط الحرارة ومجموع الهطول في آخر 12 شهراً عند مركز كل محافظة، مقارنةً بمعدل الفترة 1991–2020.',
            'caveat_ar' => 'إعادة تحليل نموذجية على شبكة بدقة 25 كم تقريباً وليست قياساً من محطة، وتمثّل مركز المحافظة لا المحافظة كلها. تتضمن معلومات معدّلة من خدمة كوبرنيكوس لتغير المناخ.',
        ];
    }

    protected function values(string $snapshot, array $provenance): array
    {
        $last = $this->string($provenance, 'version');
        if (! preg_match('/^\d{4}-\d{2}$/', $last)) {
            throw new AtlasImportException("Climate version {$last} is not a month");
        }

        $months = [];
        foreach ($this->readCsv("{$snapshot}/climate.csv", self::COLUMNS) as $index => $row) {
            $where = 'climate.csv line '.($index + 2);
            $months[$row['governorate_id']][$row['month']] = [
                $this->number($row['temperature_mean_c'], "{$where} temperature_mean_c"),
                $this->number($row['precipitation_mm'], "{$where} precipitation_mm"),
            ];
        }

        $expected = $this->monthsBetween(self::NORMAL_FROM.'-01', $last);
        $recent = array_slice($expected, -12);
        $values = [];
        foreach (Facts::governorates() as $governorate) {
            $series = $months[$governorate['id']] ?? [];
            if ($missing = array_diff($expected, array_keys($series))) {
                throw new AtlasImportException("{$governorate['id']}: ".count($missing).' months missing, first '.reset($missing));
            }

            // The normal: each calendar month's 1991–2020 mean, then the year from those twelve.
            $normal = array_fill(1, 12, [0.0, 0.0]);
            foreach ($series as $month => [$temperature, $precipitation]) {
                $year = (int) substr($month, 0, 4);
                if ($year >= self::NORMAL_FROM && $year <= self::NORMAL_TO) {
                    $calendar = (int) substr($month, 5, 2);
                    $normal[$calendar][0] += $temperature;
                    $normal[$calendar][1] += $precipitation;
                }
            }
            $years = self::NORMAL_TO - self::NORMAL_FROM + 1;
            $normalTemperature = array_sum(array_column($normal, 0)) / $years / 12;
            $normalPrecipitation = array_sum(array_column($normal, 1)) / $years;

            $temperature = array_sum(array_map(fn (string $month) => $series[$month][0], $recent)) / 12;
            $precipitation = array_sum(array_map(fn (string $month) => $series[$month][1], $recent));

            $unit = AtlasUnit::governorateId($governorate['id']);
            $values[] = ['indicator' => 'temperature_12m_c', 'unit' => $unit, 'value' => $temperature];
            $values[] = ['indicator' => 'temperature_anomaly_c', 'unit' => $unit, 'value' => $temperature - $normalTemperature];
            $values[] = ['indicator' => 'precipitation_12m_mm', 'unit' => $unit, 'value' => $precipitation];
            if ($normalPrecipitation > 0) {
                $values[] = ['indicator' => 'precipitation_12m_pct_normal', 'unit' => $unit, 'value' => $precipitation / $normalPrecipitation * 100];
            }
        }

        return $values;
    }

    /** @return list<string> `YYYY-MM` from `$from` to `$to`, inclusive. */
    private function monthsBetween(string $from, string $to): array
    {
        $months = [];
        [$year, $month] = array_map('intval', explode('-', $from));
        while (($current = sprintf('%04d-%02d', $year, $month)) <= $to) {
            $months[] = $current;
            if (++$month > 12) {
                $month = 1;
                $year++;
            }
        }

        return $months;
    }
}
