import React from 'react';
import { cn } from '@/Lib/utils';
import type { Want } from '../../_lib/siniyeh/orders';
import type { Seat } from '../../_lib/siniyeh/useSiniyeh';
import { asksText, customerOf, lineOf, type CustomerId } from '../../_lib/siniyeh/words';
import { Person } from '../tawla/People';
import { Box } from './Box';
import { CUSTOMER_LOOKS } from './looks';
import { Sweet } from './sweets';

/** An order in pictures: so many of one, so many different ones, or two boxes. */
export function Wanted({ want, kinds }: { want: Want; kinds: readonly number[] }): React.ReactElement {
  if (want.of === 'boxes')
    return (
      <span className="sz-sin__want">
        <Box />
        <Box />
      </span>
    );
  if (want.of === 'mixed')
    return (
      <span className="sz-sin__want sz-sin__want--mixed">
        {kinds.slice(0, 3).map((kind) => (
          <Sweet key={kind} kind={kind} />
        ))}
        <b>{want.count} أنواع</b>
      </span>
    );
  return (
    <span className="sz-sin__want">
      <Sweet kind={want.kind} />
      <b dir="ltr">×{want.count}</b>
    </span>
  );
}

interface CounterProps {
  seats: readonly Seat[];
  kinds: readonly number[];
  /** What does this customer say? */
  onAsk: (who: CustomerId, from: HTMLElement) => void;
}

/** Whoever stands at the counter, and what box they wait for: a tap opens their words. */
export function Counter({ seats, kinds, onAsk }: CounterProps): React.ReactElement {
  return (
    <ul className="sz-sin__counter">
      {seats.map(({ order, glad }) => {
        const customer = customerOf(order.who);
        return (
          <li key={order.id} data-order={order.id} className={cn('sz-sin__seat', glad && 'sz-sin__seat--glad')}>
            <span className="sr-only">{asksText(order.who, order.want)}</span>
            <span className="sz-sin__person" aria-hidden="true">
              <Person look={CUSTOMER_LOOKS[customer.id]} mood={glad ? 'happy' : 'calm'} />
              {glad && (
                <span className="sz-sin__given">
                  <Box />
                </span>
              )}
            </span>
            <span className="sz-sin__order" aria-hidden="true">
              <Wanted want={order.want} kinds={kinds} />
            </span>
            <span key={String(glad)} className="sz-sin__said" aria-hidden="true">
              {lineOf(glad ? customer.thanks : customer.asks, order.who)}
            </span>
            {!glad && <button type="button" className="sz-sin__ask" aria-label={`شو يعني كلام ${customer.who}؟`} onClick={(event) => onAsk(customer.id, event.currentTarget)} />}
          </li>
        );
      })}
    </ul>
  );
}
