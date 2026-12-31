// A front elevation of the courtyard facade. Depth is compressed so the
// three minarets are legible at the scale of a header illustration.
function Finial({ x, y }: { x: number; y: number }) {
    return (
        <g transform={`translate(${x} ${y})`}>
            <path d="M0 0v-7m-1.6-2a1.65 1.65 0 1 0 3.2 0" fill="none" />
            <circle cy="-3.5" r="1.6" stroke="none" fill="var(--gold)" />
        </g>
    );
}

function PairedWindows({ y }: { y: number }) {
    return (
        <path transform={`translate(0 ${y})`} stroke="none" fill="currentColor"
            d="M-5 0v-6a2 2 0 0 1 4 0v6Zm6 0v-6a2 2 0 0 1 4 0v6Z" />
    );
}

function MinaretOfIsa() {
    return (
        <g transform="translate(97 0)">
            <path d="M-8 157V64H8V157Z" />
            <path d="M3 65H8V157H3Z" fill="url(#szd-stone)" stroke="none" />
            <path d="M-3.5 63V42H3.5V63ZM-3 42V26H3V42Z" />
            <path d="M-10 61H10V65H-10ZM-6 44H6V48L3 51H-3L-6 48ZM-5 31H5V34L3 36H-3L-5 34Z" />
            <path d="M-6 47H6M-5 34H5M0 37V42M0 54V59M-8 96H8M0 101v3m0 5v3" />
            <PairedWindows y={79} /><PairedWindows y={92} />
            <path d="M-3.3 26L0 11L3.3 26ZM-4 27H4M-3 29H3" fill="currentColor" />
            <Finial x={0} y={12} />
        </g>
    );
}

function MinaretOfQaytbay() {
    return (
        <g transform="translate(331 0)">
            <path d="M-9 157V125H9V157ZM-8 125L-6.5 121V88H6.5V121L8 125Z" />
            <path d="M-6.5 120H6.5M-6.5 117H6.5M-6.5 102H6.5M-6.5 98H6.5M-6.5 94H6.5M-3 117V102M3 117V102" />
            <path d="M-1 114V108Q0 104 1 108V114ZM-5.8 114V108Q-5 104-4 108V114ZM4 114V108Q5 104 6 108V114Z" fill="currentColor" />
            <path d="M-4.5 88V68H4.5V88ZM-3.5 68V55H3.5V68Z" />
            <path d="M-1 81V76Q0 72 1 76V81M-3 62H3M-3 64H3M0 48V56M-2.5 48V56M2.5 48V56" />
            <path d="M-9 86H9L7 91H-7ZM-7 67H7L4 72H-4ZM-5 56H5L3 59H-3Z" />
            <path d="M-10 86L-5 83H5L10 86ZM-7 89H7M-6 68V66H6V68M-4 56V54H4V56" />
            <path d="M-3 48C-1 46-6 43 0 39C6 43 1 46 3 48Z" />
            <Finial x={0} y={39} />
        </g>
    );
}

function MinaretOfTheBride() {
    return (
        <g transform="translate(162 0)">
            <path d="M-7 141V94H7V141Z" />
            <path d="M2 96H7V141H2Z" fill="url(#szd-stone)" stroke="none" />
            <PairedWindows y={111} />
            <path d="M-9 94H9V98H-9ZM-8 94V87H8V94M-4 94V87M0 94V87M4 94V87" />
            <path d="M-4 87V78H4V87M0 81V85" />
            <path d="M-11 88L-4 85H4L11 88ZM-4 78L0 70L4 78Z" fill="currentColor" />
            <Finial x={0} y={70} />
        </g>
    );
}

function DomeOfTheEagle() {
    return (
        <g transform="translate(216 0)">
            <path d="M-21 124V98H21V124ZM-23 96H23V100H-23Z" />
            <path d="M-20 96A20 18 0 0 1 20 96Z" fill="var(--hill)" />
            <path d="M-14 96Q-14 78 0 78Q14 78 14 96M-6 96Q-6 78 0 78Q6 78 6 96" fill="none" strokeWidth=".95" />
            <Finial x={0} y={78} />
            {[-16, -9, -3, 3, 9, 16].map(x =>
                <path key={x} className="home-drum" transform={`translate(${x} 0)`}
                    d="M-1.8 111V105Q0 101 1.8 105V111Z" stroke="none" fill="currentColor" />
            )}
        </g>
    );
}

function Arcade({ x }: { x: number }) {
    return (
        <g transform={`translate(${x} 133)`}>
            {Array.from({ length: 11 }, (_, i) =>
                <g key={i} transform={`translate(${i * 8} 0)`}>
                    <path d="M.6 27V14A3.4 4 0 0 1 7.4 14V27" fill="var(--hill)" />
                    {i % 3 === 0 && <path d="M0 25V14M-1.6 14H1.6" strokeWidth="1.65" />}
                    <path d="M1 7V3a1.1 1.5 0 0 1 2.2 0V7ZM4.8 7V3a1.1 1.5 0 0 1 2.2 0V7Z" stroke="none" fill="currentColor" />
                </g>
            )}
        </g>
    );
}

export default function UmayyadMosque() {
    return (
        <g fill="var(--paper)" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
            <MinaretOfIsa />
            <MinaretOfQaytbay />
            <MinaretOfTheBride />
            <DomeOfTheEagle />
            <path d="M100 132L118 117H314L331 132Z" fill="var(--hill)" />
            <path d="M107 131L118 121H314L325 131Z" fill="url(#szd-stone)" strokeWidth=".7" />
            <path d="M99 130H333V162H99ZM99 133H333M99 141H333" />
            <Arcade x={105} /><Arcade x={239} />
            {/* The gabled portal carries a large mosaic arch over three doors. */}
            <path d="M193 160V121L216 110L239 121V160ZM191 121H241M193 124H239" />
            <g fill="var(--gold)" stroke="none">
                <circle cx="210" cy="117.6" r="1.45" />
                <circle cx="222" cy="117.6" r="1.45" />
            </g>
            <path d="M199 141A17 14 0 0 1 233 141Z" fill="var(--gold)" fillOpacity=".24" />
            <path d="M207 141V135a2.1 2.3 0 0 1 4.2 0V141ZM213 141V134a3 3 0 0 1 6 0V141ZM221 141V135a2.1 2.3 0 0 1 4.2 0V141Z" />
            <path d="M194 143H238M198 159V149a4.5 5 0 0 1 9 0V159ZM210 159V149a6 5.5 0 0 1 12 0V159ZM225 159V149a4.5 5 0 0 1 9 0V159Z" />
            <path d="M202.5 149V158M229.5 149V158M198 150H207M225 150H234" strokeWidth=".8" />
            <path d="M211 158V149a5 4.5 0 0 1 10 0V158Z" fill="currentColor" opacity=".23" stroke="none" />
        </g>
    );
}
