import React from 'react';
import { SEALED, soapStyle } from '../../_lib/palette2048';
import Wreath from './Laurel';

interface SoapFaceProps {
  value: number;
  /** What it does now, as the end of its class name. */
  does?: 'poured' | 'met' | 'made';
}

/** A bar of laurel soap with its number stamped in. */
export default function SoapFace({ value, does }: SoapFaceProps): React.ReactElement {
  return (
    <span className={`sz-soap__face ${does ? `sz-soap__face--${does}` : ''}`} style={soapStyle(value)} data-value={value}>
      {value >= SEALED ? <Wreath className="sz-soap__wreath" /> : <span className="sz-soap__stamp" />}
      <b>{value}</b>
    </span>
  );
}
