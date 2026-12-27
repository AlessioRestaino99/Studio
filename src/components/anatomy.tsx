import { useId } from 'react';
import { upper } from '../../shared/domain.js';
import type { Condition } from '../api';

// Buccal view, drawn with the distal side on the left. Schematic, not patient-specific.
const crowns = {
  central: ['M16 52 C18 39 40 38 44 51 C47 61 48 73 47 80 Q46 83 43 83 L21 83 Q13 83 13 76 Q13 61 16 52Z',
    'M22 52 Q18 66 21 79 M37 52 Q40 66 39 80 M16 78 Q29 81 45 79'],
  lateral: ['M19 54 C21 43 39 42 42 53 Q46 67 44 79 Q43 83 38 83 L26 83 C16 83 14 74 19 54Z',
    'M24 55 Q20 70 24 78 M36 54 Q39 68 37 79 M21 77 Q29 81 42 79'],
  canine: ['M16 56 C19 39 40 38 44 55 Q48 66 44 73 L34 84 Q31 87 28 84 L15 74 Q11 70 16 56Z',
    'M30 48 Q18 63 18 73 M32 48 Q41 61 41 73 M19 74 Q28 75 31 82 Q34 75 42 72'],
  firstPremolar: ['M15 56 Q17 47 30 48 Q44 47 46 58 L48 69 Q48 74 41 77 L33 84 Q30 86 26 82 Q21 78 15 76 Q9 73 15 56Z',
    'M18 57 Q16 65 19 74 M42 56 Q45 65 41 74 M15 71 Q21 69 30 80 Q38 69 45 71'],
  secondPremolar: ['M14 58 Q17 48 30 49 Q44 48 47 60 Q51 74 44 78 L35 83 Q30 86 24 82 L15 78 Q8 73 14 58Z',
    'M17 61 Q20 72 24 74 M41 57 Q44 66 40 74 M14 72 Q24 72 30 79 Q37 73 46 73'],
  firstMolar: ['M8 62 C9 51 18 50 28 52 C37 51 49 48 52 59 Q58 72 53 79 Q47 87 36 81 Q27 88 18 81 Q8 84 6 76 Q4 70 8 62Z',
    'M17 59 Q22 69 18 81 M37 58 Q33 68 36 81 M8 74 Q12 70 19 77 Q26 69 36 77 Q45 69 53 73'],
  secondMolar: ['M10 60 Q13 50 29 54 Q46 49 50 60 Q58 77 48 82 Q40 86 30 80 Q19 87 11 80 Q5 74 10 60Z',
    'M30 60 Q28 70 30 80 M11 73 Q21 69 30 77 Q40 69 51 73'],
  thirdMolar: ['M13 64 Q16 52 28 55 Q42 51 47 61 Q56 76 46 81 Q39 85 32 81 Q24 86 17 81 Q7 78 13 64Z',
    'M31 62 Q28 70 32 81 M14 75 Q22 70 31 78 Q38 71 47 74'],
};
const roots = {
  straight: ['M17 55 C21 39 21 25 25 12 Q28 4 32 13 C39 28 39 40 43 55Z', 'M28 14 Q32 33 30 57'],
  curved: ['M19 56 C23 32 23 25 19 15 Q18 9 24 13 C36 21 37 35 41 56Z', 'M23 17 Q31 28 30 58'],
  long: ['M16 57 C22 38 24 15 21 7 Q20 0 26 5 C38 16 39 38 44 57Z', 'M25 9 Q32 28 30 57'],
  split: ['M15 60 C18 38 17 29 13 17 Q12 10 18 15 Q26 23 29 36 Q34 19 39 14 Q44 9 43 18 Q40 38 45 60Z', 'M17 18 Q23 35 26 58 M40 17 Q36 35 34 58'],
  upper: ['M9 65 C14 46 10 33 6 22 Q4 14 11 19 Q19 24 23 40 Q23 20 29 12 Q34 6 35 16 L37 39 Q42 26 47 21 Q53 16 51 26 Q46 41 51 64Z', 'M10 23 Q19 40 19 58 H42 Q42 37 48 25 M31 16 Q29 32 30 58'],
  lower: ['M9 66 C15 45 9 31 5 21 Q3 13 11 18 C24 26 23 47 29 46 C35 45 34 24 45 15 Q51 10 50 21 Q46 43 51 65Z', 'M9 21 Q18 33 20 59 H41 Q40 35 47 19'],
  fused: ['M14 63 C18 45 14 36 10 27 Q8 21 15 24 Q23 28 26 36 Q29 25 36 21 Q42 18 42 28 L46 64Z', 'M15 28 Q24 43 24 60 H36 Q37 44 37 26'],
};
const types = ['central', 'lateral', 'canine', 'firstPremolar', 'secondPremolar', 'firstMolar', 'secondMolar', 'thirdMolar'] as const;

export function Anatomy({ fdi, conditions }: { fdi: number; conditions: Condition[] }) {
  const id = useId().replace(/:/g, '');
  const index = fdi % 10;
  const primary = fdi >= 50;
  const top = upper(fdi);
  const mirror = [2, 3, 6, 7].includes(Math.floor(fdi / 10));
  const kind = types[index - 1 + (primary && index >= 4 ? 2 : 0)];
  const molar = primary ? index >= 4 : index >= 6;
  const root = molar ? index === 8 ? 'fused' : top ? 'upper' : 'lower'
    : index === 3 ? 'long' : index === 4 && top ? 'split' : index === 2 || index === 5 ? 'curved' : 'straight';
  const [outline, ridges] = crowns[kind];
  const [base, canals] = roots[root];
  const width = (primary ? .88 : 1) * (!top && index <= 3 ? [1,.62,.82,.87][index] : 1);
  const height = primary ? .81 : !top && index <= 2 ? .93 : 1;
  const has = (key: string) => conditions.some(item => item.condition === key && item.phase !== 'planned');
  const absent = ['missing','extracted','impacted','unerupted'].some(has);
  const url = (key: string) => 'url(#' + id + key + ')';
  return <svg viewBox="0 0 60 88" className="tooth-anatomy" aria-hidden="true" data-kind={kind}>
    <defs>
      <linearGradient id={id+'root'}>
        <stop stopColor="#b49778"/><stop offset=".24" stopColor="#e7d2b5"/><stop offset=".48" stopColor="#fff5df"/>
        <stop offset=".8" stopColor="#e4cbaa"/><stop offset="1" stopColor="#b9a489"/>
      </linearGradient>
      <radialGradient id={id+'enamel'} cx="43%" cy="44%" r="65%">
        <stop stopColor="#fff"/><stop offset=".5" stopColor="#fffdf4"/><stop offset=".78" stopColor="#e7e8e4"/><stop offset="1" stopColor="#adbcca"/>
      </radialGradient>
      <linearGradient id={id+'edge'} x2="0" y2="1">
        <stop stopColor="#c39b61" stopOpacity=".4"/><stop offset=".35" stopColor="#fff" stopOpacity="0"/>
        <stop offset=".8" stopColor="#fff" stopOpacity=".15"/><stop offset="1" stopColor="#88a5bc" stopOpacity=".5"/>
      </linearGradient>
    </defs>
    <g transform={`translate(${mirror ? 60 : 0} ${top ? 0 : 88}) scale(${mirror ? -1 : 1} ${top ? 1 : -1}) translate(30 84) scale(${width} ${height}) translate(-30 -84)`}
      strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" fill="none">
      {has('implant') ? <g stroke="#536477" fill="#cbd5e1">
        <path d="M22 55 L26 13 Q30 8 34 13 L38 55Z"/><path d="M24 21L36 18 M23 28L37 25 M22 35L38 32 M21 42L39 39 M20 49L40 46" strokeWidth="2.5"/>
      </g> : <>
        <path d={base} fill={absent ? 'none' : has('root') ? '#fbbf24' : url('root')} stroke={absent ? '#8896aa' : '#997f64'} strokeDasharray={absent ? '4 4' : undefined}/>
        {!absent && <path d={canals} stroke="#b48b69" opacity=".38" strokeWidth="2"/>}
      </>}
      <path data-crown d={outline} fill={absent ? 'none' : has('crown') ? '#c4b5fd' : url('enamel')} stroke={has('crown') ? '#7c3aed' : '#748498'} strokeDasharray={absent ? '4 4' : undefined}/>
      {!absent && <>
        <path d={outline} fill={url('edge')}/>
        <path d={outline} fill="var(--tooth-tone,transparent)" opacity=".32"/>
        <path d={ridges} stroke="#708396" opacity=".44"/>
        <path d={molar ? 'M15 66 Q16 56 24 58 M36 58 Q44 55 46 63' : 'M22 64 Q22 54 28 52'} stroke="white" opacity=".9" strokeWidth="3.2"/>
        {has('rootCanal') && <path d={canals} stroke="#be185d" strokeWidth="2.6"/>}
        {has('fracture') && <path d="M26 51L33 59L26 66L35 73L30 82" stroke="#b45309" strokeWidth="2.4"/>}
      </>}
      {conditions.some(item => item.condition === 'extraction') && <path d="M9 25L51 80M51 25L9 80" stroke="#dc2626" strokeWidth="3" strokeDasharray="5 2"/>}
    </g>
  </svg>;
}
