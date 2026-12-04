import React from 'react';
import MainLayout from '@/Layouts/MainLayout';
import GovAppsClient from './GovAppsClient';
import type { GovApp, GovAppFaq } from '@/Domain/govapps/types';

interface GovAppsPageProps {
    initialData: GovApp[];
    faqs?: (GovAppFaq & { id?: string })[];
}

export default function GovAppsPage({ initialData, faqs = [] }: GovAppsPageProps) {
    return (
        <MainLayout>
            <GovAppsClient initialData={initialData} faqs={faqs} />
        </MainLayout>
    );
}
