import React from "react";
import { Link } from "@inertiajs/react";
import MainLayout from "@/Layouts/MainLayout";
import { PageBody, PageHeader } from "@/Components/layout";
import TierBoard, { type Candidate, type CandidateGroup } from "@/Domain/polls/TierBoard";
import { Button } from "@/Components/ui/button";
import type { Poll } from "@/Domain/polls/types";

interface PollShowProps {
  poll: Poll;
  candidates: Candidate[];
  groups: CandidateGroup[];
  voteDay: string;
}

export default function PollShow({ poll, candidates, groups, voteDay }: PollShowProps) {
  return (
    <MainLayout>
      <div dir="rtl">
        <PageHeader
          breadcrumbs={[
            { label: 'الاستطلاعات', href: '/polls' },
            { label: poll.title },
          ]}
          title={poll.title}
          description="اسحب البطاقات لترتيبها ضمن المستويات (من S إلى F)، أو اضغط على البطاقة لاختيار المستوى مباشرة، ثم شارك تقييمك!"
          actions={
            <Button asChild variant="outline" size="sm">
              <Link href={`/polls/${poll.slug}/leaderboard`}>
                عرض النتائج العامة
              </Link>
            </Button>
          }
          divider
        />

        <PageBody className="pt-6">
          <TierBoard
            initialCandidates={candidates}
            groups={groups}
            pollId={poll.id}
            voteDay={voteDay}
            pollSlug={poll.slug}
          />
        </PageBody>
      </div>
    </MainLayout>
  );
}
