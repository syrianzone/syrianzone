import React from 'react';

interface BiddingProps {
  high: number | null;
  /** What the player may bid; null while somebody else speaks. */
  options: readonly number[] | null;
  /** Whose turn it is, when it is not the player's. */
  waiting: React.ReactNode;
  disabled?: boolean;
  /** Online: the time left, after the keys. */
  clock?: React.ReactNode;
  onBid: (value: number) => void;
  onPass: () => void;
}

/** The auction: the standing bid as large as it matters, and the player's keys under it. */
export default function Bidding({ high, options, waiting, disabled, clock, onBid, onPass }: BiddingProps): React.ReactElement {
  return (
    <>
      {high !== null && (
        <b key={high} className="sz-bid__high">
          <span className="sr-only">أعلى طلب </span>
          {high}
        </b>
      )}
      {options ? (
        <div className="sz-bid__keys">
          {options.map((value) => (
            <button key={value} type="button" disabled={disabled} onClick={() => onBid(value)} className="sz-tbl__bid">
              {value}
            </button>
          ))}
          <button type="button" disabled={disabled} onClick={onPass} className="sz-tbl__bid sz-tbl__bid--quiet">
            باس
          </button>
          {clock}
        </div>
      ) : (
        <p>{waiting}</p>
      )}
    </>
  );
}
