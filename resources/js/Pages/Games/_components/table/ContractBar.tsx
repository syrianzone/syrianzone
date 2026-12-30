import React from 'react';
import { cn } from '@/Lib/utils';
import { CONTRACT_INFO, type Contract } from '../../_lib/trix';
import { ScorePortal } from '../HeaderPortal';
import BarScore from './BarScore';
import ContractMark from './ContractMark';
import { Crowned } from './Kingdom';

interface ContractBarProps {
  start: { label: string; value: React.ReactNode };
  end: { label: string; value: React.ReactNode };
  /** The face of whoever has the kingdom. */
  king?: React.ReactNode;
  /** All the contracts of a kingdom. */
  contracts: readonly Contract[];
  /** Contracts this kingdom has not finished. */
  remaining: readonly Contract[];
  current: Contract | null;
  /** The whole band as one sentence, for a screen reader. */
  summary: string;
}

/** The kingdom above the table: its king and its contracts, the one being played lit and named, the played ones spent. */
export default function ContractBar({ start, end, king, contracts, remaining, current, summary }: ContractBarProps): React.ReactElement {
  return (
    <>
      <p className="sr-only">{summary}</p>
      <ScorePortal>
        <div className="sz-bar">
          <BarScore lamp label={start.label} value={start.value} />
          <div className={cn('sz-bar__contracts', contracts.length < 3 && 'sz-bar__contracts--few')} aria-hidden="true">
            {king && <Crowned>{king}</Crowned>}
            {contracts.map((contract) => (
              <span
                key={contract}
                title={CONTRACT_INFO[contract].name}
                className={cn(
                  'sz-bar__contract',
                  contract === current ? 'sz-bar__contract--now' : !remaining.includes(contract) && 'sz-bar__contract--spent',
                )}
              >
                <ContractMark contract={contract} />
                {contract === current && <span className="sz-bar__contract-name">{CONTRACT_INFO[contract].name}</span>}
              </span>
            ))}
          </div>
          <BarScore label={end.label} value={end.value} />
        </div>
      </ScorePortal>
    </>
  );
}
