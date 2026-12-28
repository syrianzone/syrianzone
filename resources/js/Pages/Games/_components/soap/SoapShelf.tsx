import React from 'react';
import { shelf } from '../../_lib/use2048';
import SoapFace from './SoapFace';

/** The five highest bars there are to make, kept on a shelf as they are made. */
export default function SoapShelf({ highest }: { highest: number }): React.ReactElement {
  return (
    <div className="sz-soap__shelf">
      {highest > 0 && <span className="sr-only">أعلى قطعة عندك: {highest}</span>}
      {shelf(highest).map((value) => (
        <span key={value} aria-hidden="true" className="sz-soap__kept">
          {value <= highest ? <SoapFace value={value} does="poured" /> : <b>{value}</b>}
        </span>
      ))}
    </div>
  );
}
