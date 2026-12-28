import React from 'react';
import { CONTRACTS, CONTRACT_INFO, type Contract } from '../../_lib/trix';
import { signedPoints } from '../../_lib/points';
import ContractMark from './ContractMark';

interface ContractPickerProps {
  available: readonly Contract[];
  disabled?: boolean;
  onPick: (contract: Contract) => void;
}

/** The king's choice: each contract with its picture and what it is worth. */
export default function ContractPicker({ available, disabled, onPick }: ContractPickerProps): React.ReactElement {
  return (
    <div className="sz-pick">
      {CONTRACTS.map((contract) => (
        <button
          key={contract}
          type="button"
          disabled={disabled || !available.includes(contract)}
          onClick={() => onPick(contract)}
          className="sz-pick__key"
        >
          <ContractMark contract={contract} className="sz-pick__mark" />
          <span>{CONTRACT_INFO[contract].name}</span>
          <bdi dir="ltr" className="sz-pick__worth">
            {signedPoints(CONTRACT_INFO[contract].worth)}
          </bdi>
        </button>
      ))}
    </div>
  );
}
