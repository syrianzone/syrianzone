import OfficialAvatar from '@/Domain/govtcvs/OfficialAvatar';
import type { HouseMember } from './roster';

/** A member's seat, close enough to see who sits in it: the photo or the initials inside the seat's colour. */
export function MemberFace({ member, color, size }: { member: HouseMember; color: string; size: number }) {
    return (
        <span aria-hidden="true" className="inline-flex shrink-0 rounded-full p-0.5 transition-colors" style={{ backgroundColor: color }}>
            <OfficialAvatar name={member.name_ar} portraitUrl={member.portrait_url} size={size} className="border-2 border-card bg-card" />
        </span>
    );
}
