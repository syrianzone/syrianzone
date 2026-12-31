import { Link } from '@inertiajs/react';
import OfficialAvatar from './OfficialAvatar';
import type { GovtMovementItem } from './types';

interface Props {
    movement: GovtMovementItem;
    /** Portraits by official slug: the neighbours' payload carries only slug and name. */
    portraits: ReadonlyMap<string, string | null>;
}

const AVATAR_SIZE = 28;
const RAIL = 'h-2 w-px bg-muted-foreground/40 sm:h-px sm:w-6';

/**
 * Who held the post before and after this movement's official.
 * When both are known the official stands between them, so the line never reads
 * as the predecessor handing over straight to the successor.
 */
export default function HandoverStrip({ movement, portraits }: Props) {
    const { predecessor, successor } = movement;
    if (!predecessor && !successor) return null;

    return (
        <div className="flex flex-col rounded-lg bg-muted/40 px-3 py-2 text-xs sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-2">
            {predecessor && <Neighbour label="السلف" person={predecessor} portraits={portraits} />}
            {predecessor && successor && (
                <div className="flex w-7 flex-col items-center sm:w-auto sm:flex-row" aria-hidden="true">
                    <span className={RAIL} />
                    <OfficialAvatar
                        name={movement.official_name_ar}
                        portraitUrl={movement.official_portrait_url}
                        size={AVATAR_SIZE}
                        className="border-2 border-primary"
                    />
                    <span className={RAIL} />
                </div>
            )}
            {successor && <Neighbour label="الخلف" person={successor} portraits={portraits} />}
        </div>
    );
}

function Neighbour({
    label,
    person,
    portraits,
}: {
    label: string;
    person: NonNullable<GovtMovementItem['predecessor']>;
    portraits: Props['portraits'];
}) {
    return (
        <div className="flex items-center gap-2">
            <OfficialAvatar
                name={person.official_name_ar}
                portraitUrl={portraits.get(person.official_slug)}
                size={AVATAR_SIZE}
            />
            <span className="text-muted-foreground">{label}:</span>
            <Link
                href={`/govtcvs/${person.official_slug}`}
                className="inline-flex min-h-6 items-center font-semibold text-primary hover:underline"
            >
                {person.official_name_ar}
            </Link>
        </div>
    );
}
