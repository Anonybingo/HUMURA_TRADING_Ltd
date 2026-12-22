import { Thermometer } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { AppLocale } from '@/i18n/routing';
import { formatTempRange } from '@/lib/format';

export function TemperatureBadge({
  minC,
  maxC,
  locale,
}: {
  minC: number;
  maxC: number;
  locale: AppLocale;
}) {
  return (
    <Badge variant="chill" className="font-mono">
      <Thermometer aria-hidden="true" />
      {formatTempRange(minC, maxC, locale)}
    </Badge>
  );
}
