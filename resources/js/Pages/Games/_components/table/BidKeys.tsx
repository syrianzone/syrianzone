import React from 'react';
import { DOUBLE_FROM } from '../../_lib/tarneeb41';

interface BidKeysProps {
  options: readonly number[];
  onBid: (value: number) => void;
}

/** The reader's one bid in طرنيب 41. The numbers that count twice stand together under «×2». */
export default function BidKeys({ options, onBid }: BidKeysProps): React.ReactElement {
  const keys = (values: readonly number[]) =>
    values.map((value) => (
      <button key={value} type="button" onClick={() => onBid(value)} className="sz-tbl__bid">
        {value}
      </button>
    ));
  return (
    <div className="sz-keys">
      <p className="sz-keys__title">كم أكلة إلك؟</p>
      <div className="sz-keys__row">{keys(options.filter((value) => value < DOUBLE_FROM))}</div>
      <div className="sz-keys__row sz-keys__row--double" role="group" aria-label="تُحسب مرتين">
        <span className="sz-keys__double" aria-hidden="true">
          ×2
        </span>
        {keys(options.filter((value) => value >= DOUBLE_FROM))}
      </div>
    </div>
  );
}
