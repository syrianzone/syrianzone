import React from 'react';
import SuitMark, { CourtMark } from '@/Domain/games/SuitMark';
import { signedPoints } from '../../_lib/points';
import { CONTRACTS, CONTRACT_INFO, contractsOf, type Contract } from '../../_lib/trix';
import type { GuideStep } from '../start/GuideSteps';
import ContractMark from './ContractMark';
import { Chip, Lying, PlayIt } from './guideArt';
import './doubling.css';
import './trix.css';

/** The crown, and what its king chooses from. */
const Kingdom = ({ contracts }: { contracts: readonly Contract[] }): React.ReactElement => (
  <span className="sz-how__stack">
    <CourtMark rank={13} className="sz-how__crown" />
    <span className="sz-how__chips">
      {contracts.map((contract) => (
        <Chip key={contract} lit={contracts.length < 3 && contract === 'complex'}>
          <ContractMark contract={contract} />
        </Chip>
      ))}
    </span>
  </span>
);

const Price = ({ of, children }: { of: Contract; children: React.ReactNode }): React.ReactElement => (
  <span>
    {children}
    {signedPoints(CONTRACT_INFO[of].worth)}
  </span>
);

const DOUBLE: GuideStep = {
  title: 'دبل؟',
  words: 'معكن بنت أو شيخ الكبة؟ يلي بياكل المدبّلة بيخسر الضعف، وقيمتها إلكن',
  picture: <Lying ids={['S12', 'H13']} doubled />,
};

const LANES: GuideStep = {
  title: 'التركس',
  words: 'منبدا من الشاب ومنركّب لفوق ولتحت. يلي بيخلّص أول إلو 200',
  picture: (
    <>
      <Lying ids={['H10', 'H11']} />
      <PlayIt id="H12" />
    </>
  ),
};

export const TRIX_STEPS: readonly GuideStep[] = [
  { title: 'لكل ملك خمس طلبات', words: 'بيشوف ورقو وبيختار. وبأربعة منهن الأكل خسارة', picture: <Kingdom contracts={CONTRACTS} /> },
  {
    title: 'انزلوا تحتها',
    words: 'لازم نفس اللون، والورقة الأعلى بتاكل',
    picture: (
      <>
        <Lying ids={['S13', 'S9']} />
        <PlayIt id="S5" />
      </>
    ),
  },
  {
    title: 'ما معكن من اللون؟',
    words: 'فرصة تزتّوا يلي بتخسّر على غيركن',
    picture: (
      <>
        <Lying ids={['C10', 'C1']} />
        <PlayIt id="D12" />
      </>
    ),
  },
  DOUBLE,
  LANES,
];

/** What is different in الكومبلكس. */
export const COMPLEX_OWN_STEPS: readonly GuideStep[] = [
  { title: 'لكل ملك طلبين', words: 'الكومبلكس والتركس، وبيختار مين أول', picture: <Kingdom contracts={contractsOf({ teams: false, complex: true })} /> },
  {
    title: 'كلو بيخسّر سوا',
    words: 'كل أكلة، وكل ديناري، وكل بنت، وشيخ الكبة',
    picture: (
      <span className="sz-how__prices">
        <Price of="tricks">
          <ContractMark contract="tricks" />
        </Price>
        <Price of="diamonds">
          <SuitMark suit="D" />
        </Price>
        <Price of="queens">
          <CourtMark rank={12} />
        </Price>
        <Price of="kingOfHearts">
          <CourtMark rank={13} />
        </Price>
      </span>
    ),
  },
  {
    title: 'الرقم بالنص',
    words: 'هاد تمن الأكلة هلّق. كل ما كبر، انزلوا تحتها',
    picture: (
      <>
        <Lying ids={['H13', 'S12']} />
        <span className="sz-how__cost">{signedPoints(-115)}</span>
      </>
    ),
  },
];

export const COMPLEX_STEPS: readonly GuideStep[] = [...COMPLEX_OWN_STEPS, DOUBLE, LANES];
