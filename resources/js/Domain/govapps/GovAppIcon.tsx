import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import { Smartphone } from 'lucide-react';
import { cn } from '@/Lib/utils';
import { govAppIconSrc } from './media';

interface Props extends Pick<ImgHTMLAttributes<HTMLImageElement>, 'width' | 'height' | 'loading' | 'decoding'> {
    icon: string | null | undefined;
    /** Empty (decorative) unless the icon is the only thing naming the app. */
    alt?: string;
    className?: string;
    placeholderClassName?: string;
}

/**
 * A government app's icon: its own image, then the default icon, then a
 * phone glyph once both fail.
 */
export default function GovAppIcon(props: Props) {
    // A new icon starts over from its own image.
    return <GovAppIconImage key={props.icon ?? ''} {...props} />;
}

function GovAppIconImage({ icon, alt = '', className, placeholderClassName, ...imgProps }: Props) {
    const [failures, setFailures] = useState(0);
    const imgRef = useRef<HTMLImageElement>(null);
    const src = govAppIconSrc(icon, failures);
    // Count each address's failure once, however many times it is reported.
    const fail = (failed: string) => setFailures((n) => (govAppIconSrc(icon, n) === failed ? n + 1 : n));

    // A server-rendered image can fail before hydration attaches onError.
    useEffect(() => {
        const img = imgRef.current;
        if (src && img && img.complete && img.naturalWidth === 0) fail(src);
    }, [src]);

    if (src === null) {
        return (
            <div
                className={cn('flex items-center justify-center', className)}
                {...(alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true })}
            >
                <Smartphone className={placeholderClassName ?? 'h-1/3 w-1/3 text-muted-foreground/40'} aria-hidden="true" />
            </div>
        );
    }

    return (
        <img
            ref={imgRef}
            src={src}
            alt={alt}
            className={className}
            {...imgProps}
            onError={() => fail(src)}
        />
    );
}
