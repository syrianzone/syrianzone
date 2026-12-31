import { Link } from '@inertiajs/react';
import { Bell } from 'lucide-react';
import { Button } from '@/Components/ui/button';

/** From a section to the page where a visitor picks its notifications. */
export default function NotifyLink() {
    return (
        <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link href="/notifications">
                <Bell aria-hidden="true" />
                <span>أشعرني بالجديد</span>
            </Link>
        </Button>
    );
}
