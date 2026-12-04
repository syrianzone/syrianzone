import React from 'react';

export function SectDetail({ sect, id }: { sect?: string | null; id?: string }) {
    const value = sect?.trim();
    if (!value) return null;

    return (
        <p id={id} className="mt-1 text-xs leading-snug text-muted-foreground">
            الطائفة: {value}
        </p>
    );
}
