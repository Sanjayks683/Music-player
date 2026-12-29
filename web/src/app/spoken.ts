/**
 * Makes a sung line easier to read for the translator, which learned from written sentences. Tamil songs are sung the way
 * people speak, and the difference is large: "மனசு துடிக்குது" comes back as "Lawn", "மனம் துடிக்கிறது" as "The mind
 * beats". Tried out with the tablet's own translator; the person never sees these forms.
 */
const END = '(?![\\p{L}\\p{M}])', START = '(?<![\\p{L}\\p{M}])';
/** Nouns that end like a spoken verb: nectar, new, honey, award, time … */
const NOT = /^(?:அமுது|புது|மது|முது|விருது|எருது|மருது|கருது|.*ழுது)$/u;
const WORDS: Record<string, string> = { மெல்ல: 'மெதுவாக', உன்ன: 'உன்னை', இல்ல: 'இல்லை', நீங்க: 'நீங்கள்', நாங்க: 'நாங்கள்', எங்க: 'எங்கே', உன்னோட: 'உன்னோடு', என்னோட: 'என்னோடு', அவ: 'அவள்', ரொம்ப: 'மிகவும்', நல்லா: 'நன்றாக', மனசு: 'மனம்', மனசுல: 'மனதில்', கண்ணுல: 'கண்ணில்', நெஞ்சுல: 'நெஞ்சில்', நெஞ்சுக்குள்ள: 'நெஞ்சுக்குள்', பாத்தேன்: 'பார்த்தேன்', பாத்து: 'பார்த்து', நெனச்சு: 'நினைத்து', நினைச்சு: 'நினைத்து', நெனச்சேன்: 'நினைத்தேன்', நினைச்சேன்: 'நினைத்தேன்', வச்சு: 'வைத்து', வச்சேன்: 'வைத்தேன்', இருக்கு: 'இருக்கிறது' };
const WORD = new RegExp(`${START}[\\p{L}\\p{M}]+${END}`, 'gu');
function tamil(w: string): string {
  if (Object.hasOwn(WORDS, w)) return WORDS[w]; if (NOT.test(w)) return w;
  // பாடுது → பாடுகிறது, பார்க்குது → பார்க்கிறது, எரியுது → எரிகிறது; and the same for I, you, he, she, we.
  return w.replace(/(ய்)யுது$/u, '$1கிறது').replace(/([ிை])யுது$/u, '$1கிறது').replace(/குது$/u, 'கிறது').replace(/(?<=.)ுது$/u, 'ுகிறது').replace(/குற(ேன்|ாய்|ான்|ாள்|ோம்)$/u, 'கிற$1').replace(/ுற(ேன்|ாய்|ான்|ாள்|ோம்)$/u, 'ுகிற$1').replace(/^போற(ேன்|ாய்|ான்|ாள்|ோம்)$/u, 'போகிற$1');
}
/** The line as the translator gets it. Hindi reads better with a full stop at the end; Tamil and Telugu don't care. */
export function written(line: string, code: string): string {
  const s = line.replace(/[♪♫♬]/gu, ' ').replace(/\s+/gu, ' ').trim(); if (code === 'hi') return /[\p{L}\p{M}\p{N}]$/u.test(s) ? s + '।' : s;
  return code === 'ta' ? s.replace(/மெல்ல(?:\s+மெல்ல)+/gu, 'மெல்ல').replace(WORD, tamil) : s;
}
/** Takes that full stop away again. */
export const unstopped = (said: string, line: string) => (/[.।!?…]\s*$/u.test(line) ? said : said.replace(/\s*[.।]\s*$/u, ''));
