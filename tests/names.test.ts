import { describe, expect, it } from 'vitest';
import { cleanName, isRude } from '../src/net/names.ts';

const turn = (s: string): string => s.replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b); });

describe('nicknames', () => {
  it('keeps ordinary names as they are', () => {
    for (const n of ['Sam', 'Late Braker', 'J.R.', "O'Neil", 'Zoë', '山田', 'Влад', 'राहुल', 'kart_77', 'Yoshitaka', 'Wankel', 'Scunthorpe', 'Dickens', 'Cassie', 'Nazir', 'Therapist', 'Cockpit', 'Essex', 'Sussex Racer', 'Titan', 'Assassin']) expect([n, cleanName(n).name]).toEqual([n, n]);
  });
  it('tidies spaces, signs and odd letters', () => {
    expect(cleanName('  Late \n  Braker ').name).toBe('Late Braker'); expect(cleanName('<b>Sam</b>').name).toBe('bSamb'); expect(cleanName('S\u200ba\u202em').name).toBe('Sam'); expect(cleanName('\uff33\uff41\uff4d').name).toBe('Sam');
    expect(cleanName('a\u0301\u0301\u0301\u0301\u0301\u0301b').name!.length).toBeLessThan(6);
  });
  it('says what is wrong', () => {
    expect(cleanName('').fault).toBe('short'); expect(cleanName(' a ').fault).toBe('short'); expect(cleanName('x'.repeat(17)).fault).toBe('long'); expect(cleanName('x'.repeat(5000)).fault).toBe('long'); expect(cleanName('--').fault).toBe('letters'); expect(cleanName(7).fault).toBe('letters'); expect(cleanName(null).fault).toBe('letters'); expect(cleanName('Butter Loop').fault).toBe('taken'); expect(cleanName('Adm1n').fault).toBe('taken');
  });
  it('turns away rude ones, also dressed up', () => {
    for (const n of ['shpx', 'Shpxre', 's.h.p.x', 'S H P X', 'shhhpx', 'avttre', 'a1ttre', 'avtttttre', 'ovgpu', 'o1gpu', 'shit'].map((w) => (w === 'shit' ? w : turn(w)))) expect([n, cleanName(n).fault]).toEqual([n, 'rude']);
    for (const n of ['$h1t', 'f\u0443ck', 'fu\u0441k', 'fück', 'a$$', 'd1ck', 'big d1ck', 'sh!t', '\u0455hit', 'phat ass']) expect([n, isRude(n)]).toEqual([n, true]);
  });
});
