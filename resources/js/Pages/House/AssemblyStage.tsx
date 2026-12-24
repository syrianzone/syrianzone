import { useMemo, useRef, useState, type MouseEvent } from 'react';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { cn } from '@/Lib/utils';
import { groupOf, OTHER_COLOR, seatGroups, type Dim } from './dimensions';
import { byRank, governorateIdOf, isOfficer, memberKey, type HouseMember } from './roster';
import { closeUpSeats, clusterCentre, hallSeats, mapSeats, nearestSeat, rostrumSeats, VIEW, zoomTo, type Seat } from './seats';
import { CloseUp, GovernorateNames, HallCount, MemberCard, type PlacedSeat } from './StageLabels';
import { Country, SeatDot, type SeatState } from './StageParts';
import { useLanding, useStageMotion } from './useStageMotion';

export type StageView = 'map' | 'hall';

/** How far from a seat a pointer still means that seat, in stage units. */
const HOVER_REACH = 3;
const PRESS_REACH = 14;

interface Props {
    /** Every sitting member. */
    members: readonly HouseMember[];
    dim: Dim;
    view: StageView;
    /** The members the filters leave, by key. */
    matching: ReadonlySet<string>;
    governorate: string | null;
    onGovernorate: (name: string | null) => void;
    /** The member under the pointer on the stage, and the one it was pressed on. */
    hovered: HouseMember | null;
    selected: HouseMember | null;
    /** The member the list points at. */
    listed: HouseMember | null;
    onHover: (member: HouseMember | null) => void;
    onSelect: (member: HouseMember | null) => void;
}

export function AssemblyStage({ members, dim, view, matching, governorate, onGovernorate, hovered, selected, listed, onHover, onSelect }: Props) {
    const onMap = useLanding() && view === 'map';
    const closeId = onMap ? governorateIdOf(governorate) : null;
    const { motion, seatDim } = useStageMotion(onMap ? closeId ?? 'map' : 'hall', dim);
    const [pointed, setPointed] = useState<string | null>(null);

    const groups = useMemo(() => seatGroups(members, seatDim), [members, seatDim]);
    const seated = useMemo(() => seatingOrder(members, seatDim, groups.map(({ key }) => key)), [members, seatDim, groups]);
    const placed = useMemo(() => placeSeats(seated, onMap, closeId), [seated, onMap, closeId]);
    const placeOfMember = useMemo(() => new Map(placed.map((place) => [memberKey(place.member), place])), [placed]);
    const zoom = useMemo(() => (closeId ? zoomTo(closeId) : null), [closeId]);
    const counts = useMemo(() => countByGovernorate(members), [members]);
    const matchingCounts = useMemo(() => countByGovernorate(members.filter((member) => matching.has(memberKey(member)))), [members, matching]);
    const colors = useMemo(() => new Map(groups.map((group) => [group.key, group.color])), [groups]);
    const colorOf = (member: HouseMember): string => colors.get(groupOf(member, seatDim)) ?? OTHER_COLOR;

    const active = hovered ?? listed ?? selected;
    const stateOf = ({ member, shown }: PlacedSeat): SeatState => {
        if (!shown) return 'away';
        if (!matching.has(memberKey(member))) return 'faded';
        return active && memberKey(active) === memberKey(member) ? 'active' : 'on';
    };
    const told = hovered ?? selected;
    const toldPlace = told && placeOfMember.get(memberKey(told));

    const stage = useRef<HTMLDivElement>(null);
    const seatAt = (event: MouseEvent, reach: number): HouseMember | null => {
        const box = stage.current?.getBoundingClientRect();
        if (!box) return null;
        const units = VIEW.width / box.width;
        const seats = placed.filter(({ member, shown }) => shown && matching.has(memberKey(member)));
        const index = nearestSeat(seats.map(({ seat }) => seat), (event.clientX - box.left) * units, (event.clientY - box.top) * units, reach);
        return index === null ? null : seats[index].member;
    };
    /** The governorate a pointer means on the whole map: that of the seat under it, or the land itself. */
    const governorateAt = (event: MouseEvent): string | null => seatAt(event, HOVER_REACH)?.governorate_ar
        ?? (event.target as Element).closest('[data-governorate]')?.getAttribute('data-governorate')
        ?? null;
    const wholeMap = onMap && !zoom;
    const press = (event: MouseEvent) => {
        if (wholeMap) onGovernorate(governorateAt(event));
        else onSelect(seatAt(event, PRESS_REACH));
    };
    const point = (event: MouseEvent) => {
        onHover(motion === 'still' ? seatAt(event, HOVER_REACH) : null);
        setPointed(wholeMap ? governorateIdOf(governorateAt(event)) : null);
    };

    return (
        <div className="relative">
            <div
                ref={stage}
                dir="ltr"
                className={cn('@container relative w-full select-none overflow-hidden', wholeMap && pointed && 'cursor-pointer')}
                style={{ aspectRatio: `${VIEW.width} / ${VIEW.height}` }}
                onClick={press}
                onPointerMove={(event) => { if (event.pointerType === 'mouse') point(event); }}
                onPointerLeave={() => { onHover(null); setPointed(null); }}
            >
                <Country visible={onMap} selected={closeId} pointed={pointed} zoom={zoom} counts={counts} />
                <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                    {/* In the roster's order, whatever the picture: a node that moves in the document loses its flight. */}
                    {members.map((member) => {
                        const place = placeOfMember.get(memberKey(member));
                        return place && (
                            <SeatDot
                                key={memberKey(member)}
                                name={member.name_ar}
                                portrait={member.portrait_url}
                                color={colorOf(member)}
                                x={place.seat.x}
                                y={place.seat.y}
                                r={place.seat.r}
                                state={stateOf(place)}
                                motion={motion}
                                face={zoom !== null && place.shown}
                            />
                        );
                    })}
                </div>
                {!onMap && <HallCount count={matching.size} />}
                {wholeMap && <GovernorateNames counts={counts} matching={matchingCounts} pointed={pointed} onPoint={setPointed} onOpen={onGovernorate} />}
                {closeId && (
                    <CloseUp
                        key={closeId}
                        name={GOVERNORATES_BY_ID[closeId].nameAr}
                        placed={placed.filter(({ shown }) => shown)}
                        matching={matching}
                        onBack={() => onGovernorate(null)}
                    />
                )}
            </div>
            {told && toldPlace?.shown && <MemberCard member={told} seat={toldPlace.seat} color={colorOf(told)} pinned={hovered === null} />}
        </div>
    );
}

function countByGovernorate(members: readonly HouseMember[]): Map<string | null, number> {
    const ids = members.map((member) => governorateIdOf(member.governorate_ar));
    return new Map([...new Set(ids)].map((id) => [id, ids.filter((other) => other === id).length]));
}

/** By colour, then from the east to the west as the map lies, so that seats fly beside each other and not across. */
function seatingOrder(members: readonly HouseMember[], dim: Dim, groupKeys: readonly string[]): HouseMember[] {
    const east = (member: HouseMember): number => clusterCentre(governorateIdOf(member.governorate_ar) ?? '')?.x ?? 0;
    return [...members].sort((a, b) => groupKeys.indexOf(groupOf(a, dim)) - groupKeys.indexOf(groupOf(b, dim)) || east(b) - east(a));
}

/** Where every member sits in the picture on show. Members outside a close-up leave with the map. */
function placeSeats(members: readonly HouseMember[], onMap: boolean, closeId: string | null): PlacedSeat[] {
    if (!onMap) {
        const officers = members.filter(isOfficer);
        const rostrum = rostrumSeats(officers.length);
        const chamber = members.filter((member) => !isOfficer(member));
        const seats = hallSeats(chamber.length);
        return [
            ...chamber.map((member, index) => ({ member, seat: seats[index], shown: true })),
            ...byRank(officers).map((member, index) => ({ member, seat: rostrum[index], shown: true })),
        ];
    }
    const zoom = closeId ? zoomTo(closeId) : null;
    const ids = [...new Set(members.map((member) => governorateIdOf(member.governorate_ar)))];
    return ids.flatMap((id) => {
        const group = members.filter((member) => governorateIdOf(member.governorate_ar) === id);
        const onLand = mapSeats(id ?? '', group.length);
        const seats: Seat[] = id === closeId && closeId
            ? closeUpSeats(group.length)
            : onLand.map((seat) => (zoom ? { ...seat, x: seat.x * zoom.scale + zoom.x, y: seat.y * zoom.scale + zoom.y } : seat));
        return seats.map((seat, index) => ({ member: group[index], seat, shown: !closeId || id === closeId }));
    });
}
