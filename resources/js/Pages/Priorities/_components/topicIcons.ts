import { Briefcase, Globe, Home, Landmark, Scale, Shield, type LucideIcon } from 'lucide-react';

export const TOPIC_ICONS: Record<string, LucideIcon> = {
  economy: Briefcase,
  justice: Scale,
  housing: Home,
  security: Shield,
  politics: Landmark,
  digital: Globe,
};
