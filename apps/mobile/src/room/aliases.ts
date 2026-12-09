import type { SeatMeta } from '@atout/engine';
import { aliasOf } from '@atout/engine';
import type { T, TKey } from '@/i18n';

/**
 * What a human is called in a room that is or was public: their avatar's
 * animal and colour ("Renard corail"), numbered when two look alike. The
 * server never sends their nickname there.
 */
export function aliasName(seat: SeatMeta, seats: readonly SeatMeta[], t: T): string {
  const a = aliasOf(seat, seats);
  const name = t('alias.format', { animal: t(`alias.a${a.animal}` as TKey), color: t(`alias.c${a.color}` as TKey) });
  return a.n ? `${name} ${a.n}` : name;
}
