/* Word → icon number, for any script. Pure functions over the generated word lists, so tools/build-icons.mjs can run the
   very same matcher in Node and leave out every form that the rules below already reach. No imports, on purpose. */

/** Word lists by group ("en", "ta", "hi-latn" …): `iconIndex(base36) word word;…`. Index "-" means "never show an icon". */
export type Lists = Record<string, string>;
const NONE = -1, BLOCK = -2;

type Fam = 'latin' | 'cyrl' | 'grek' | 'arab' | 'hebr' | 'deva' | 'beng' | 'guru' | 'gujr' | 'orya' | 'taml' | 'telu' | 'knda' | 'mlym' | 'sinh' | 'thai' | 'laoo' | 'khmr' | 'mymr' | 'hang' | 'jpan' | 'hani' | 'other';
const FAM: Record<string, Fam> = {
  ru: 'cyrl', uk: 'cyrl', el: 'grek', ar: 'arab', fa: 'arab', ur: 'arab', he: 'hebr', hi: 'deva', mr: 'deva', ne: 'deva', bn: 'beng', pa: 'guru', gu: 'gujr', or: 'orya',
  ta: 'taml', te: 'telu', kn: 'knda', ml: 'mlym', si: 'sinh', th: 'thai', lo: 'laoo', km: 'khmr', my: 'mymr', ko: 'hang', ja: 'jpan', zh: 'hani', 'zh-Hant': 'hani',
};
/** Script family of a list. Anything not named above is written in Latin letters. */
export const familyOf = (group: string): Fam => FAM[group] ?? 'latin';

const BLOCKS: [number, number, Fam][] = [
  [0x370, 0x3ff, 'grek'], [0x1f00, 0x1fff, 'grek'], [0x400, 0x52f, 'cyrl'], [0x590, 0x5ff, 'hebr'], [0x600, 0x77f, 'arab'], [0x8a0, 0x8ff, 'arab'], [0xfb50, 0xfeff, 'arab'],
  [0x900, 0x97f, 'deva'], [0x980, 0x9ff, 'beng'], [0xa00, 0xa7f, 'guru'], [0xa80, 0xaff, 'gujr'], [0xb00, 0xb7f, 'orya'], [0xb80, 0xbff, 'taml'], [0xc00, 0xc7f, 'telu'],
  [0xc80, 0xcff, 'knda'], [0xd00, 0xd7f, 'mlym'], [0xd80, 0xdff, 'sinh'], [0xe00, 0xe7f, 'thai'], [0xe80, 0xeff, 'laoo'], [0x1000, 0x109f, 'mymr'], [0x1780, 0x17ff, 'khmr'],
  [0x1100, 0x11ff, 'hang'], [0xac00, 0xd7af, 'hang'], [0x3040, 0x30ff, 'jpan'], [0x3400, 0x9fff, 'hani'],
];
/** Script family of a word. One kana makes a Han word Japanese. */
export function family(s: string): Fam {
  let f: Fam = 'other';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i); let g: Fam = 'other';
    if (c < 0x250 || (c >= 0x1e00 && c < 0x1f00)) g = c > 0x40 ? 'latin' : 'other';
    else for (const b of BLOCKS) if (c >= b[0] && c <= b[1]) { g = b[2]; break; }
    if (g === 'jpan') return g;
    if (f === 'other' && g !== 'other') f = g;
  }
  return f;
}

/** Fold spellings that mean the same word. `s` is already lower case, NFC and without outer punctuation. */
export function fold(s: string, f: Fam): string {
  if (f === 'mlym') s = s.replace(/([നണരലള])്\u200D/g, (_, c: string) => 'ൻൺർൽൾ'['നണരലള'.indexOf(c)]).replace(/ൻറ/g, 'ന്റ');
  s = s.replace(/[\u200B-\u200F\u2060\uFE0F\u00AD]/g, '');
  switch (f) {
    case 'arab': return s.replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإٱ]/g, 'ا').replace(/[ىی]/g, 'ي').replace(/[ةۃہۀە]/g, 'ه').replace(/ک/g, 'ك').replace(/ں/g, 'ن').replace(/ؤ/g, 'و');
    case 'hebr': return s.replace(/[\u0591-\u05C7]/g, '');
    case 'deva': return s.replace(/\u093C/g, '').replace(/ँ/g, 'ं').replace(/[ङञणनम]्(?=[क-ह])/g, 'ं');
    case 'guru': return s.replace(/\u0A3C/g, '').replace(/ੰ/g, 'ਂ');
    case 'beng': return s.replace(/\u09BC/g, '');
    case 'gujr': return s.replace(/\u0ABC/g, '').replace(/[ઙઞણનમ]્(?=[ક-હ])/g, 'ં');
    case 'orya': return s.replace(/\u0B3C/g, '');
    case 'cyrl': return s.replace(/ё/g, 'е');
    case 'grek': return s.normalize('NFD').replace(/[\u0300-\u036F]/g, '').replace(/ς/g, 'σ');
    case 'thai': return s.replace(/ํา/g, 'ำ');
    case 'latin': return s.replace(/[’‘ʼ`´]/g, "'").replace(/ı̇/g, 'i').replace(/i̇/g, 'i');
    default: return s;
  }
}
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036F]/g, '').replace(/ı/g, 'i').replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ß/g, 'ss');

/** Endings a stem may carry: [endings, shortest stem in letters]. Kept to real grammar, so "கண்டேன்" (I saw) never reads as "கண்" (eye). */
const LATIN: Record<string, [RegExp, number]> = {
  tr: [/^(?:l[ae]r)?(?:[ıiuü]?m|[ıiuü]n|[ıiuü]m[ıiuü]z|s?[ıiuü]|l[ae]r[ıi])?(?:n?[ıiuü]n|[yn]?[ıiuü]|[yn]?[ae]|n?[dt][ae]n?|[yi]?l[ae]|s[ıiuü]z)?$/, 4],
  fi: [/^(?:n|t|[aä]|en|in|[aä]n|ss[aä]|st[aä]|ll[aä]|lt[aä]|lle|i[aä]|j[aä]|een|iin|n[aä]|ksi|(?:ss[aä]|st[aä]|ll[aä]|lt[aä]|lle)?(?:ni|si|mme|nne|ns[aä]))$/, 4],
  de: [/^(?:e|n|en|er|ern|s|es|chen)$/, 4], nl: [/^(?:en|s|je|jes|tje|tjes)$/, 4],
  sv: [/^(?:en|n|et|t|ar|er|or|r|na|arna|erna|orna|ens|ets|s)$/, 4], da: [/^(?:en|n|et|t|er|r|ne|erne|ene|ens|ets|s)$/, 4], nb: [/^(?:en|n|et|t|er|r|ne|erne|ene|ens|ets|s|a)$/, 4],
  pl: [/^(?:a|ą|e|ę|y|i|u|o|ie|em|om|ami|ach|ów|iem|owi)$/, 4], cs: [/^(?:a|e|ě|y|i|í|u|ů|o|em|ou|ům|ám|ami|ách|ech|ích|ím|mi)$/, 4],
  id: [/^(?:ku|mu|nya|kah|lah|pun|kan)$/, 4], fil: [/^(?:ng|g)$/, 4],
  'hi-latn': [/^(?:on|o|en|ein|e|aan|iyan|iyaan|ya|yon|yaan)$/, 4],
  'dra-latn': [/^(?:il|ile|ilae|illa|ilum|in|ai|ae|e|ey|um|aa|aal|odu|udan|ukku|kku|ukkul|kkul|ukkulle|gal|kal|galai|galil|galum|gale|lo|lona|ni|nu|ki|ku|la|le|lu|tho|alli|alle|inda|ige|ina|inte|nte|aayi|aai|aay|aaga|oram|ula|yil|yile|yai|ye|yum|yaai|vil|ve|vin|vai|vum)$/, 4],
  'ar-latn': [/^(?:i|y|ak|ek|ik|o|ou|ha|na)$/, 4], 'ko-latn': [/^(?:i|eul|reul|ga|eun|neun|e|ui|do|man|ni|wo|wa|no|mo|de)$/, 5],
};
/** Groups whose plural is just -s or -es. */
const PLURAL = new Set(['en', 'es', 'pt', 'fr']);
/** Languages people often type without accents (corazon, lagrimas). */
const FOLDS = new Set(['es', 'pt', 'fr', 'it']);

interface Rule {
  /** Stems left when a dictionary word drops its last letters before an ending. Position n goes with `cut[n]`. */
  soft?: (w: string) => (string | undefined)[];
  /** Ending allowed after a whole word / after each kind of shortened stem. */
  full?: RegExp; cut?: RegExp[];
  /** Whole words at least this long (UTF-16 units) accept any ending. */
  free?: number;
  /** Shortest stem in letters. */
  min?: number;
}
const drop = (w: string, re: RegExp, keep = 2) => { const s = w.replace(re, ''); return s !== w && s.length >= keep ? s : undefined; };
const cutLast = (re: RegExp, keep = 2) => (w: string) => [drop(w, re, keep)];
const TA_V = '(?:ி(?:ல்|லே|லும்|ன்|ல|லிருந்து|னில்|னிலே|லா)|ை(?:யும்|யே|த்|க்|ப்|ச்)?|ே|ா(?:ல்|ய்|க|லே|கவே|கி|ன|னது|லும்)?|ு(?:ம்|க்கு|க்குள்|க்குள்ளே|க்குள்ள|க்காக|க்கும்|டன்|ல|க்கே)|ோ(?:டு|டும்|ரம்)?)[கசதப]?்?';
const ML_V = '(?:ി(?:ൽ|ന്റെ|ൻ|ലെ|നെ|നു|ന്|ലൂടെ|ലും|നുള്ളിൽ|ലേ|ലാകെ)|ും|ു|ു(?:കൾ|കളിൽ|കളേ|കളും)|േ|െ|ാ(?:യ്|യി|ൽ|ണ്)|ോട്|ോരം|ോ)';
const RULES: Partial<Record<Fam, Rule>> = {
  taml: {
    // Final m: இதயம் → இதயத்தில், இதயங்கள். Final consonant or u: காதல் → காதலில், காற்று → காற்றில்.
    soft: w => [drop(w, /ம்$/), drop(w, w.length >= 6 ? /[்ு]$/ : /்$/)],
    full: new RegExp(`^(?:க்?கள்|[கசதப]்|(?:ய|வ|க்?கள|([னணல])்\\1)${TA_V})$`), cut: [new RegExp(`^(?:ங்கள்|(?:த்த|ங்கள)${TA_V})$`), new RegExp(`^${TA_V}$`)], free: 6,
  },
  telu: {
    soft: w => [drop(w, /ం$/), drop(w, /ు$/)],
    full: /^(?:లు|లో|లోన|లోని|లోనే|లోనా|కి|కే|కు|కై|ని|ను|నే|తో|తోనే|తోటి|పై|ల|లే|లా|లై|లను|లకు|లతో|లని|ల్లో|ల్లోన|లలో|గా|యే|యా|వే|వా|వై|నంటే|దాకా|లోకి|కోసం|లోకం|మీద|న|లన్నీ)$/,
    cut: [/^(?:ాన్ని|ాలు|ానికి|ానికే|ాల|ాలే|ాలో|ాల్లో|ాలని|ాన|మే|మా|మై|మైన|మైతే|మంతా|మంటే|ము|ములో|ాలతో)$/, /^(?:ే|ా|ై|ులు|ుల|ల్లో|ల్లోన|లు)$/], free: 9,
  },
  knda: {
    soft: cutLast(/ು$/),
    full: /^(?:ಗಳು|ಗಳ|ಗಳಲ್ಲಿ|ಗಳಲಿ|ಗಳೇ|ಗಳಿಗೆ|ದ|ದಲ್ಲಿ|ದಲಿ|ದೊಳಗೆ|ದಿ|ದಿಂದ|ದಾ|ದೇ|ವು|ವೇ|ವ|ವೂ|ವಾ|ವನ್ನು|ವಾಗಿ|ಯ|ಯಲ್ಲಿ|ಯಲಿ|ಯೇ|ಯೂ|ಯಾ|ಯನ್ನು|ಯಿಂದ|ಯಾಗಿ|ಯೊಳಗೆ|ಕ್ಕೆ|ಕೆ|ಗೆ|ನ|ನು|ನೇ|ನಿಗೆ|ನಂತೆ|ದಂತೆ|ಯಂತೆ|ಲಿ|ಲ್ಲಿ)$/,
    cut: [/^(?:ಿನ|ಿನಲ್ಲಿ|ಿನಲಿ|ಿನಂತೆ|ಲ್ಲಿ|ಲಿ|ೇ|ಿಗೆ|ಾಗಿ|ನ್ನು|ಿಂದ|ಾ|ೂ|ೊಳಗೆ)$/], free: 9,
  },
  mlym: {
    soft: w => [drop(w, /ം$/), /[ൻൽർൾൺ]$/.test(w) ? w.slice(0, -1) + 'നലരളണ'['ൻൽർൾൺ'.indexOf(w[w.length - 1])] : drop(w, /്$/)],
    full: /^(?:കൾ|കളിൽ|കളേ|കളും|കളെ|കളാൽ|യുടെ|യ്ക്ക്|(?:യ|വ)(?:ിൽ|ിലെ|ിലൂടെ|ിലും|ിന്റെ|ിൻ|േ|െ|ും|ായ്|ായി|ാണ്|ോ|ോട്|ാൽ|ോരം))$/,
    cut: [/^(?:ത്ത(?:ിൽ|ിന്റെ|ിൻ|െ|ിലെ|ാൽ|ോട്|ിന്|ിലും|ിനു)|ങ്ങൾ|ങ്ങള(?:ിൽ|േ|െ|ും)|മ(?:േ|ായ്|ായി|ാണ്|ായ|ോ|ാം)|വും)$/, new RegExp(`^${ML_V}$`)], free: 8,
  },
  deva: { soft: cutLast(/[ािीेो]$/, 3), full: /^(?:ों|ें|ो|े|ां|एं|ओं|ओ|यां|यों|यो|ात|ाने|ाला|ाच्या|ाचा|ाची|ाचे|ावर|ांना|ांनी|ांत|ांच्या|ाशी|को|मा|ले|लाई|का|की|के|हरू|बाट|से|में|वा|वाले|वाली|वाला|भर)$/, cut: [/^(?:ा|े|ों|ो|ें|ी|ियां|ियों|ि|्या|्यात|्यांत|्यांनी|या|यात)$/], min: 2 },
  beng: { full: /^(?:ের|র|ে|তে|য|যের|কে|টা|টি|টার|টাকে|গুলো|গুলি|রা|দের|ও|ই|যে|েই|েও|টুকু|েতে|েরই)$/, min: 2 },
  guru: { soft: cutLast(/[ਾੀੇ]$/, 3), full: /^(?:ਾਂ|ੇ|ੋ|ਆਂ|ਵਾਂ|ਨੂਂ|ਾ)$/, cut: [/^(?:ਾ|ੇ|ਿਆਂ|ੀਆਂ|ੀ|ੋ)$/], min: 2 },
  gujr: { soft: cutLast(/[ાોેીુું]$/, 3), full: /^(?:ો|ે|ને|ની|નો|નું|ના|નાં|માં|થી|ઓ|ોની|ોમાં|ોને|ઓની|ઓમાં|માંથી|ેથી|ભર)$/, cut: [/^(?:ા|ે|ો|ી|ું|ાં|ાની|ાનો|ાના|ીઓ|ાઓ)$/], min: 2 },
  orya: { full: /^(?:ର|ରେ|କୁ|ଟି|ଗୁଡିକ|ମାନେ|ରୁ|ଟା|ଟିଏ)$/, min: 2 },
  sinh: { soft: cutLast(/[්ය]$/), full: /^(?:ට|ගේ|ක්|ේ|න්|ින්|ෙන්|වල|ත්|ේදී|ම|ලා|වලට|ක)$/, cut: [/^(?:ේ|යේ|යට|ට|ෙන්|යක්|ක්|යෙන්|යි|ින්)$/], min: 2 },
  thai: { full: /^(?:เธอ|ฉัน|กัน|นี้|นั้น|ของ.*|ที่.*|ไป|มา|แล้ว|ไหม|เลย|ๆ|อยู่|ไว้|เรา|ใคร)$/, free: 6 },
  laoo: { free: 5 }, khmr: { free: 5 }, mymr: { full: /^(?:လေး|များ|မှာ|ကို|ရဲ့|တွေ|က|သည်|နဲ့|ထဲ|ပေါ်|တယ်|ရယ်|မို့)+$/, free: 7, min: 1 },
  hang: { full: /^(?:이|가|을|를|은|는|에|의|도|로|으로|과|와|만|처럼|에서|에선|까지|부터|들|들이|들을|들은|들도|들아|이랑|하고|보다|같은|같이|마다|조차|에게|이여|야|이야|이라|이라도|에도|에는|엔|이면|속에|아래|위로|위에)$/, free: 2, min: 1 },
  cyrl: { soft: cutLast(/[аяоеыиьйуюії]$/, 4), full: /^(?:а|я|у|ю|ы|и|е|ом|ем|ам|ям|ами|ями|ах|ях|ов|ев|ей|ові|еві|і|ів|очка|очки|очек)$/, cut: [/^(?:а|я|у|ю|ы|и|е|о|ь|й|ом|ем|ой|ей|ою|ею|єю|ью|ам|ям|ами|ями|ах|ях|ов|ев|ие|ии|ию|ий|ій|і|ї|є|ого|ему|ому|ая|ое|ые|ый|ых|ым|ую|ими|ыми|их|им)$/], min: 4 },
  grek: { soft: cutLast(/(?:οσ|ου|ο|ον|οι|ων|ουσ|α|ασ|εσ|η|ησ|ι|ια|ω|αω|αμαι)$/, 4), full: /^(?:σ|α|ν|ου|ων|ια|μου)$/, cut: [/^(?:οσ|ου|ο|ον|οι|ων|ουσ|α|ασ|εσ|η|ησ|ι|ια|ιου|ιων|ιασ|ω|ε|εισ|ει|αω|αει|αμε|ουμε|ιεσ|ακι|ακια)$/], min: 4 },
};
/** Arabic script: which list a stem comes from decides what may be joined to it. */
const ARAB: Record<string, [pre: string[], suf: string[]]> = {
  ar: [['', 'وال', 'فال', 'بال', 'كال', 'عال', 'هال', 'ولل', 'ال', 'لل', 'يا', 'و', 'ف', 'ب', 'ل', 'ك', 'ع'], ['', 'ي', 'ك', 'ه', 'ها', 'نا', 'هم', 'كم', 'و', 'كي', 'ين', 'ان', 'ات', 'اتي', 'اتك']],
  fa: [['', 'و'], ['', 'م', 'ت', 'ش', 'ي', 'ام', 'ات', 'اش', 'ا', 'اي', 'مو', 'تو', 'شو', 'ها', 'هاي', 'هام', 'هات', 'هاش', 'هايت', 'هايم', 'هايش', 'مون', 'تون', 'شون', 'ان']],
  ur: [[''], ['', 'ون', 'ين', 'ات', 'و']],
};
/** What follows a noun that lost its final ة/ه: حياة → حياتي. */
const AR_T = ['تي', 'تك', 'ته', 'تها', 'تنا', 'تهم', 'تين', 'ات', 'تو'];
const HE_PRE = ['', 'כשה', 'וה', 'שה', 'מה', 'בה', 'לה', 'ול', 'וב', 'ומ', 'ה', 'ו', 'ב', 'ל', 'מ', 'ש', 'כ'], HE_SUF = ['', 'ים', 'ות', 'י', 'ך', 'ו', 'ה', 'נו', 'ייך', 'יך', 'יו', 'יה', 'כם', 'ת', 'יי'];
const HAN_TAIL = /^[的里裡中上下在是了着著过過你我他她们們啊呀吧儿兒]$/, HIRA = /^[ぁ-ゖー]/, KANJI = /[\u3400-\u9FFF々]/;

/** One script's words. */
class Table {
  exact = new Map<string, number>();
  /** Latin and Arabic script: which lists hold a word, as bits over `groups`. */
  bits = new Map<string, number>();
  groups: string[] = [];
  /** Kind of cut, then the stem. A stem two icons share holds NONE. */
  soft = new Map<string, number>();
  plain = new Map<string, number>();
  max = 0;
  fam: Fam;
  constructor(fam: Fam) { this.fam = fam; }
  add(word: string, icon: number, group: string) {
    if (!this.exact.has(word)) this.exact.set(word, icon);
    if (word.length > this.max) this.max = word.length;
    if (icon < 0) return;
    if (this.fam === 'latin' || this.fam === 'arab') {
      let g = this.groups.indexOf(group); if (g < 0) g = this.groups.push(group) - 1;
      if (this.exact.get(word) === icon) this.bits.set(word, (this.bits.get(word) ?? 0) | (1 << g));
      if (this.fam === 'arab') return;
      if (FOLDS.has(group) && word.length >= 5) { const p = plain(word); if (p !== word && !this.plain.has(p)) this.plain.set(p, icon); }
      if ((group === 'pl' || group === 'cs') && word.length >= 5 && /[aeiouyąęěíůá]$/.test(word)) this.softly('0' + word.slice(0, -1), icon);
      return;
    }
    RULES[this.fam]?.soft?.(word).forEach((s, n) => { if (s) this.softly(n + s, icon); });
  }
  private softly(s: string, icon: number) { const o = this.soft.get(s); if (o === undefined) this.soft.set(s, icon); else if (o !== icon) this.soft.set(s, NONE); }

  find(k: string): number {
    const hit = this.exact.get(k); if (hit !== undefined) return hit;
    switch (this.fam) { case 'latin': return this.latin(k); case 'arab': for (const g in ARAB) { const h = this.affix(k, ARAB[g][0], ARAB[g][1], g); if (h !== NONE) return h; } return NONE; case 'hebr': return this.affix(k, HE_PRE, HE_SUF); case 'jpan': return this.japanese(k); case 'hani': return this.han(k); case 'other': return NONE; default: return this.stems(k); }
  }

  private latin(k: string): number {
    const { exact } = this, get = (s: string) => exact.get(s);
    let h: number | undefined, m: RegExpMatchArray | null;
    // Loooove, skyyyy
    if (/(.)\1\1/.test(k)) { for (const s of [k.replace(/(.)\1{2,}/g, '$1'), k.replace(/(.)\1{2,}/g, '$1$1')]) if ((h = this.find(s)) !== NONE) return h; return NONE; }
    if ((m = k.match(/^(.+)'(?:s|ll|d|re|ve|ın|in|un|ün|da|de|a|e|ı|i|u|ü|dan|den|nın|nin)$/)) && (h = get(m[1])) !== undefined) return h;
    if ((m = k.match(/^(?:l|d|j|m|t|s|n|c|qu|un|dell|all|nell|sull|dall|quell|bell)'(.+)$/))) return this.find(m[1]);
    if (k.length >= 6 && k.endsWith('in') && (h = get(k + 'g')) !== undefined) return h;
    if ((h = this.plain.get(k)) !== undefined) return h;
    for (let i = k.length - 1; i >= 3 && k.length - i <= 9; i--) {
      const s = k.slice(0, i), b = this.bits.get(s), rest = k.slice(i);
      if (b) for (let g = 0; g < this.groups.length; g++) {
        if (!(b & (1 << g))) continue;
        const r = LATIN[this.groups[g]];
        if (PLURAL.has(this.groups[g]) && (rest === 's' || (rest === 'es' && (this.groups[g] === 'en' || this.groups[g] === 'fr' ? /(?:[sxz]|ch|sh)$/ : /[lrnzdjs]$/).test(s)))) return exact.get(s)!;
        if (r && i >= r[1] && r[0].test(rest)) return exact.get(s)!;
      }
      if (i >= 4 && (h = this.soft.get('0' + s)) !== undefined && h !== NONE && LATIN.pl[0].test(rest)) return h;
    }
    return NONE;
  }

  /** Arabic and Hebrew: joined "and/the/with" in front, "my/your/their" and plurals behind. */
  private affix(k: string, pre: string[], suf: string[], group = ''): number {
    const bit = group ? 1 << this.groups.indexOf(group) : 0;
    const get = (s: string) => { const h = this.exact.get(s); return h === undefined || h === BLOCK || !bit || this.bits.get(s)! & bit ? h : undefined; };
    for (const p of pre) if (p && k.startsWith(p) && k.length - p.length >= 3) { const h = get(k.slice(p.length)); if (h !== undefined) return h; }
    for (const p of pre) {
      if (!k.startsWith(p)) continue; const r = k.slice(p.length); if (r.length < 4) continue;
      for (const s of suf) if (s && r.length - s.length >= 3 && r.endsWith(s)) { const h = get(r.slice(0, -s.length)); if (h !== undefined && h !== BLOCK) return h; }
      if (group === 'ar') for (const s of AR_T) if (r.length - s.length >= 2 && r.endsWith(s)) { const h = get(r.slice(0, -s.length) + 'ه'); if (h !== undefined && h !== BLOCK) return h; }
    }
    return NONE;
  }

  /** Longest dictionary stem whose remainder is a real ending. */
  private stems(k: string): number {
    const r = RULES[this.fam]; if (!r) return NONE;
    for (let i = Math.min(k.length - 1, this.max); i >= (r.min ?? 2); i--) {
      const s = k.slice(0, i), rest = k.slice(i), h = this.exact.get(s);
      if (h !== undefined && (h === BLOCK || (r.free && i >= r.free) || r.full?.test(rest))) return h;
      if (r.cut) for (let n = 0; n < r.cut.length; n++) { const c = this.soft.get(n + s); if (c !== undefined && c !== NONE && r.cut[n].test(rest)) return c; }
    }
    // Greek and Cyrillic: the bare stem is itself a form (глаза → глаз).
    if (this.fam === 'cyrl' || this.fam === 'grek') { const c = this.soft.get('0' + k); if (c !== undefined) return c; }
    return NONE;
  }

  private japanese(k: string): number {
    for (let i = Math.min(k.length - 1, this.max); i >= 1; i--) {
      const s = k.slice(0, i), h = this.exact.get(s); if (h === undefined) continue;
      if (h === BLOCK) return h;
      const kanji = KANJI.test(s), kata = /^[ァ-ヺー]+$/.test(s);
      if (HIRA.test(k.slice(i)) ? kanji || kata ? true : i >= 3 : i >= 2 && kanji) return h;
    }
    return NONE;
  }

  private han(k: string): number {
    if (k.length === 2) { const h = this.exact.get(k[0]); return h !== undefined && HAN_TAIL.test(k[1]) ? h : NONE; }
    for (let n = Math.min(k.length - 1, this.max); n >= 2; n--) {
      const a = this.exact.get(k.slice(0, n)); if (a !== undefined) return a;
      const b = this.exact.get(k.slice(-n)); if (b !== undefined) return b;
    }
    return NONE;
  }
}

/** Builds the lookup. Each script's words are unpacked the first time that script is met. */
export class Matcher {
  private tables = new Map<Fam, Table>();
  private lists: Lists;
  constructor(lists: Lists) { this.lists = lists; }
  private table(f: Fam): Table {
    let t = this.tables.get(f); if (t) return t;
    this.tables.set(f, (t = new Table(f)));
    for (const g in this.lists) if (familyOf(g) === f) for (const row of this.lists[g].split(';')) {
      const w = row.split(' '), icon = w[0] === '-' ? BLOCK : parseInt(w[0], 36);
      for (let i = 1; i < w.length; i++) t.add(w[i], icon, g);
    }
    return t;
  }
  /** For the build tool: teach one more word. */
  add(word: string, icon: number, group: string) { this.table(familyOf(group)).add(word, icon, group); }
  /** Icon number for a word that went through `bare()`, or -1. */
  find(k: string): number {
    const f = family(k); if (f === 'other' || k.length > 40) return NONE;
    const s = fold(k, f), t = this.table(f); let h = t.find(s);
    if (h === NONE && f === 'hani') { const j = this.table('jpan'); h = j.exact.get(s) ?? (s.length === 1 ? NONE : j.find(s)); }
    if (h === NONE && /[\s\-–—/~…・,.·]/.test(s)) for (const part of s.split(/[\s\-–—/~…・,.·]+/u)) if (part && part !== s) { const g = this.find(part); if (g >= 0) return g; }
    return h < 0 ? NONE : h;
  }
}
