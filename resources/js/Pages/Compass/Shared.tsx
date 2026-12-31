import React from 'react';

import CompassResult from './CompassResult';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import type { AnswerMap, Figure, QuizVersion, Spectrum } from '@/Domain/compass/types';

interface Props {
    version: QuizVersion;
    answers: AnswerMap;
    shareId: string;
    figures?: Figure[];
    personas?: Spectrum[];
}

/** Public shared-result page: anyone with the link sees the same card. */
export default function Shared({ version, answers, figures = [], personas = [] }: Props) {
    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    width="narrow"
                    breadcrumbs={[
                        { label: 'بوصلة سوريا', href: '/compass' },
                        { label: 'نتيجة مشتركة' },
                    ]}
                    title="بوصلة سوريا"
                    description="نتيجة مشتركة"
                    divider
                />
                <PageBody width="narrow" className="pt-6">
                    <CompassResult
                        answers={answers}
                        version={version}
                        isLoggedIn={false}
                        onRestart={() => {
                            window.location.href = '/compass';
                        }}
                        figures={figures}
                        personas={personas}
                        readOnly
                    />
                </PageBody>
            </div>
        </MainLayout>
    );
}
