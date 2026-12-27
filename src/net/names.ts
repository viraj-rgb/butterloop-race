/** Nicknames: what may be one, checked the same way on the device and on the server. */

export const NAME_MIN = 2, NAME_MAX = 16;
export type NameFault = 'short' | 'long' | 'letters' | 'rude' | 'taken';

/** Turned by 13 letters so that nobody has to read them. `anywhere` also catches spaced-out letters. */
const ANYWHERE = turn('shpx zbgures avttre avttn snttbg ovgpu chffl nffubyr uvgyre puhgvln puhgln znqnepubq ourapubq orurapubq oubfq xxx fvrturvy oybjwbo qvpxurnq tnatonat puvyqcbea crqbcuvy cnrqbcuvy');
const AT_START = turn('fuvg phag juber fyhg wvmm gjng snt obyybpx sbgmr fpurvff zvreqn craqrw tnaqh tnnaq ergneq genaal');
const WHOLE = new Set(turn('nff nefr qvpx pbpx phz gvg gvgf encr encvfg encrq encrf xvxr puvax fcvp pbba cnxv tbbx anmv anmvf qlxr cbea chgn chgb pnoeba uher ahggr chgr fnybcr zreqr xhejn plxn oylng fhxn cvmqn enaqv yhaq ynhqn unenzv xhggn nany nahf cravf intvan vfvf urvy frk frkl jnaxre ubzb arteb'));
/** Names that would look like they speak for the game. */
const OFFICIAL = new Set(['admin', 'administrator', 'moderator', 'mod', 'butterloop', 'dragonpass', 'official', 'system', 'server', 'support', 'you']);

function turn(words: string): string[] {
  return words.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97)).split(' ');
}

/** Letters and signs that pass for others. */
const LOOKS: Readonly<Record<string, string>> = {
  0: 'o', 1: 'i', 2: 'z', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '|': 'l', '+': 't', '(': 'c', '\u20ac': 'e', '\u00a3': 'l',
  \u0430: 'a', \u0432: 'b', \u0435: 'e', \u0451: 'e', \u043a: 'k', \u043c: 'm', \u043d: 'h', \u043e: 'o', \u0440: 'p', \u0441: 'c', \u0442: 't', \u0443: 'u', \u0445: 'x', \u0456: 'i', \u0458: 'j', \u0455: 's', \u0501: 'd', \u051b: 'q', \u0261: 'g',
  \u03b1: 'a', \u03b2: 'b', \u03b5: 'e', \u03b7: 'n', \u03b9: 'i', \u03ba: 'k', \u03bd: 'v', \u03bf: 'o', \u03c1: 'p', \u03c4: 't', \u03c5: 'u', \u03c7: 'x', \u0131: 'i', \u0142: 'l', \u00f8: 'o', \u00df: 'ss', \u00e6: 'ae', \u0111: 'd',
};

/** Plain lower-case letters, with accents and look-alikes undone. Everything else becomes a space. */
function plain(name: string): string {
  return [...name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()].map((c) => LOOKS[c] ?? (/[a-z]/.test(c) ? c : ' ')).join('').trim();
}
const squeeze = (s: string, to: string): string => s.replace(/([a-z])\1+/g, to);

export function isRude(name: string): boolean {
  // Letters held down count once, but words with a real double letter need the double.
  for (const text of [plain(name), squeeze(plain(name), '$1$1'), squeeze(plain(name), '$1')]) {
    const words = text.split(/ +/), joined = words.join('');
    if (ANYWHERE.some((w) => joined.includes(w)) || AT_START.some((w) => joined.startsWith(w) || words.some((x) => x.startsWith(w))) || WHOLE.has(joined) || words.some((w) => WHOLE.has(w))) return true;
  }
  return false;
}

/** The name as it will be shown, or why it cannot be one. */
export function cleanName(raw: unknown): { name: string; fault: null } | { name: null; fault: NameFault } {
  const no = (fault: NameFault): { name: null; fault: NameFault } => ({ name: null, fault });
  if (typeof raw !== 'string') return no('letters');
  if (raw.length > 200) return no('long');
  const text = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  // Checked before anything is taken out, so that signs standing in for letters are seen.
  if (isRude(text)) return no('rude');
  const name = text.replace(/[^\p{L}\p{N}\p{Mn}\p{Mc} ._'-]/gu, '').replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/ +/g, ' ').trim(), size = [...name].length;
  if (!/[\p{L}\p{N}]/u.test(name)) return no(size ? 'letters' : 'short');
  if (size < NAME_MIN) return no('short'); if (size > NAME_MAX || name.length > NAME_MAX * 2) return no('long');
  if (isRude(name)) return no('rude');
  return OFFICIAL.has(plain(name).replace(/ /g, '')) ? no('taken') : { name, fault: null };
}

export const NAME_FAULTS: Readonly<Record<NameFault, string>> = {
  short: 'At least two letters, please.', long: 'Sixteen letters at most.', letters: 'Use letters or numbers.', rude: 'Pick a friendlier name.', taken: 'That name is reserved. Try another.',
};
