<?php

use App\Models\Candidate;
use App\Models\Poll;
use App\Models\TierlistSocialState;
use App\Services\TierlistLeaderboard;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    // Verified on 2026-12-17: Decree 245 of 2026 (sana.sy/presidency/2661133,
    // 2026-12-10) appointed ندى مصطفى كمال أسود Minister of Social Affairs and
    // Labour in place of هند قبوات. The foreign minister named Kabawat special
    // envoy for mediation and women's affairs the same day (Enab Baladi, The
    // New Arab). The portrait is the official SANA photo (sana.sy/government/
    // 2661206), cropped square. tierlist:migrate-to-r2 uploads it on boot and
    // rewrites image_url to the R2 copy.
    //
    // The change follows the archive + successor model (as نضال الشعار ->
    // أحمد رواد رمضان in November): Kabawat keeps her votes up to her last day
    // under "former"; Aswad starts with no votes.
    private const OUTGOING = 'هند قبوات';

    private const TERM_DATE = '2026-12-10';

    private const SUCCESSOR = [
        'name' => 'ندى أسود',
        'title' => 'وزيرة الشؤون الاجتماعية والعمل',
        'image_url' => '/assets/tierlist/nada-aswad.webp',
    ];

    private const ARCHIVE_REASON = 'عُيّنت مبعوثة خاصة للوساطة وشؤون المرأة في وزارة الخارجية';

    public function up(): void
    {
        $poll = Poll::query()->where('slug', 'best-ministers')->first();
        if ($poll === null) {
            return;
        }

        DB::transaction(function () use ($poll) {
            $outgoing = Candidate::query()
                ->where('poll_id', $poll->id)
                ->where('name', self::OUTGOING)
                ->where('status', 'active')
                ->first();

            if ($outgoing === null) {
                return;
            }

            $successor = Candidate::query()
                ->where('poll_id', $poll->id)
                ->where('name', self::SUCCESSOR['name'])
                ->first()
                ?? Candidate::create([
                    ...self::SUCCESSOR,
                    'poll_id' => $poll->id,
                    'candidate_group_id' => $outgoing->candidate_group_id,
                    'category' => $outgoing->category,
                    'sort' => $outgoing->sort,
                    'status' => 'active',
                    'term_started_at' => self::TERM_DATE,
                ]);

            $outgoing->update([
                'status' => 'archived',
                'term_ended_at' => self::TERM_DATE,
                'archive_reason' => self::ARCHIVE_REASON,
                'successor_id' => $successor->id,
            ]);

            $this->adoptRankingSilently($poll);
        });

        app(TierlistLeaderboard::class)->forgetCache($poll);
    }

    public function down(): void
    {
        // Restoring would need the previous term data; use the admin panel.
    }

    /**
     * An appointment is not a vote movement. Without this, removing Kabawat
     * moves every minister below her up one rank, and the X detector would
     * announce that shift as news. Record the new order as already published.
     */
    private function adoptRankingSilently(Poll $poll): void
    {
        $leaderboard = app(TierlistLeaderboard::class);
        $leaderboard->forgetCache($poll);

        foreach ($leaderboard->snapshot($poll)['groups'] as $group) {
            if ($group['key'] !== 'ministers') {
                continue;
            }

            TierlistSocialState::query()
                ->where('poll_id', $poll->id)
                ->where('group_key', $group['key'])
                ->update([
                    'observed_hash' => $group['hash'],
                    'observed_snapshot' => json_encode($group['candidates'], JSON_UNESCAPED_UNICODE),
                    'observed_at' => now(),
                    'published_hash' => $group['hash'],
                    'published_snapshot' => json_encode($group['candidates'], JSON_UNESCAPED_UNICODE),
                    'published_at' => now(),
                ]);
        }
    }
};
