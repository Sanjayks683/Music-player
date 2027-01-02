import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Gloss, keyOf, nameOf, plan, scriptFor, speaks, supplied, tidy } from '../src/app/gloss';
import type { Player } from '../src/app/player';
import { store } from '../src/app/settings';
import { unstopped, written } from '../src/app/spoken';
import { align, alignByTime, alike, fits, scriptIn, sound, soundOf } from '../src/app/twin';
import { buildSong } from '../src/core/timing';
import type { Song } from '../src/core/types';
import { FIXTURES } from '../src/dev/fixtures';
import { inOrder, lineNow } from '../src/ui/gloss';

const kept = new Map<string, unknown>(), hits: unknown[] = []; let looked = 0;
vi.mock('../src/core/lyrics', async old => ({ ...(await old<object>()), load: async (k: string) => structuredClone(kept.get(k)), save: async (k: string, v: unknown) => { kept.set(k, structuredClone(v)); }, findLyrics: async () => { looked++; return hits.map(hit => ({ hit, score: 90 })); } }));

const song = (lines: string[], id = 's', every = 3, at = 1): Song => buildSong({ id, title: id, artist: 'x', duration: at + lines.length * every + 4, sync: 'line', lines: lines.flatMap((l, i) => l.split(' | ').map(text => ({ text, start: at + i * every, end: at + i * every + 2.5 }))) });
const bare = (s: Song): Song => ({ ...s, lines: s.lines.map(({ tr, trs, ...l }) => { void tr; void trs; return l; }) });
// Written for this test, in the spelling people use.
const TA = ['நிலவு தூங்கும் நேரம் வந்தது', 'என் இதயம் மெல்ல பாடுது', 'மழை பெய்யும் இரவில் நடந்தோம்', 'உன் கண்கள் பேசும் மொழி அழகு', 'காற்றில் கலந்த காதல் கீதம்', 'நட்சத்திரங்கள் நம்மை பார்க்குது', 'என் இதயம் மெல்ல பாடுது'];
const TANGLISH = ['Nilavu thoongum neram vandhadhu', 'En idhayam mella paaduthu', 'Mazhai peyyum iravil nadandhom', 'Un kangal pesum mozhi azhagu', 'Kaatril kalantha kaadhal geetham', 'Natchathirangal nammai paarkkuthu', 'En idhayam mella paaduthu'];
const HINGLISH = ['Chaand ki roshni mein tera chehra dekha', 'Dil ne dheere se tera naam pukara', 'Baarish ki boondein raat bhar gaati rahin', 'Pyaar ke raaste par hum chalte gaye'], HI = ['चाँद की रोशनी में तेरा चेहरा देखा', 'दिल ने धीरे से तेरा नाम पुकारा', 'बारिश की बूँदें रात भर गाती रहीं', 'प्यार के रास्ते पर हम चलते गए'];

/** A stand-in translation, different for every line. */
const ALL = [...TA, ...HI], en = (l: string) => `Meaning number ${ALL.findIndex(x => x === l || written(x, 'ta') === l || written(x, 'hi') === l)}`, sentTa = (l: string[]) => l.map(x => written(x, 'ta'));

describe('what needs translating', () => {
  const p = (s: Song, to = 'en') => { const x = plan(bare(s), to); return x.spelled.length ? `${x.letters}*${x.spelled.length}` : x.groups.map(g => `${g.from || '?' + g.guess}${g.at.length}`).join(' '); };
  it('knows the language from the whole song', () => { expect([p(FIXTURES.ta()), p(FIXTURES.te()), p(FIXTURES.ko()), p(FIXTURES.ja()), p(FIXTURES.zh()), p(FIXTURES.th()), p(FIXTURES.hi()), p(FIXTURES.ar()), p(FIXTURES.ru()), p(FIXTURES.es())]).toEqual(['ta8', 'te6', 'ko5', 'ja6', 'zh5', 'th4', '?hi8', '?ar6', '?ru4', '?es5']); });
  it('leaves lines alone that are already in the language', () => { expect(p(FIXTURES.en())).toBe(''); expect(p(FIXTURES.rap())).toBe(''); expect(p(FIXTURES.ta(), 'ta')).toBe(''); expect(p(FIXTURES.en(), 'ta')).toBe('en10'); const mixed = song([...TA, 'I will love you till the end', 'You are the one for me']); expect(p(mixed)).toBe('ta7'); expect(p(mixed, 'ta')).toBe('en2'); expect(p(mixed, 'hi')).toBe('ta7 en2'); });
  it('one foreign line is not worth a download', () => { const s = song([...Array(20).fill(0).map((_, i) => `And I know that you are my number ${i}`), 'يا قمر الليل الجميل']); expect(p(s)).toBe(''); expect(plan(s, 'en', ['ar']).groups.map(g => g.guess)).toEqual(['ar']); });
  it('sees through Latin letters', () => { expect(p(song(TANGLISH))).toMatch(/^(?:ta)?\*7$/); expect(p(song(HINGLISH))).toBe('hi*4'); expect(p(song(TANGLISH.map(l => l + ' unakku enakku')), 'ta')).toBe(''); });
  it('keeps to what the word lists can prove', () => { expect(speaks('en', 'I know that you are the one'.split(' '))).toBeGreaterThan(0.6); expect(speaks('en', TANGLISH.join(' ').split(' '))).toBeLessThan(0.1); expect(speaks('en', ['la', 'la', 'oh'])).toBe(0); });
});

describe('translations inside the lyrics', () => {
  it('takes them if they are in the wanted language', () => { const s = FIXTURES.ta(); expect(supplied(s, 'en')?.[0]).toBe('The hour has come for the moon to sleep'); expect(supplied(s, 'hi')).toBeNull(); expect(supplied(s, 'es')).toBeNull(); });
  it('Japanese, romaji, English: not the romaji', () => { const s = song(['月明かりの下で君を待つ | Tsukiakari no shita de kimi o matsu | I wait for you in the light of the moon', '心が静かに歌いだす | Kokoro ga shizuka ni utaidasu | And my heart begins to sing']); expect(s.lines).toHaveLength(2); expect(supplied(s, 'en')).toEqual(['I wait for you in the light of the moon', 'And my heart begins to sing']); const only = song(['月明かりの下で君を待つ | Tsukiakari no shita de kimi o matsu', '心が静かに歌いだす | Kokoro ga shizuka ni utaidasu']); expect(supplied(only, 'en')).toBeNull(); });
});

describe('the same song in its own script', () => {
  it('hears past the spelling', () => { expect(sound('Kaadhal')).toBe(sound('kadhal')); expect(sound('azhagu')).toBe(sound('alagu')); const l = song(TA).lines, r = song(TANGLISH).lines; for (let i = 0; i < l.length; i++) expect(alike(soundOf(l[i])!, soundOf(r[i])!), TANGLISH[i]).toBeGreaterThan(0.7); expect(soundOf(song(['月光落在你的窗前']).lines[0])).toBeNull(); });
  it('pairs the lines, also when the recordings differ', () => { for (const [at, every] of [[1, 3], [14, 3], [1, 4.5]]) { const a = align(song(TANGLISH), song(TA, 'o', every, at)); expect(a.text).toEqual(TA); expect(fits(a)).toBe(true); } });
  it('one line beside two, a missing line, a chorus typed once', () => {
    const split = align(song(TANGLISH), song(['நிலவு தூங்கும்', 'நேரம் வந்தது', ...TA.slice(1)], 'o', 2.6)); expect(split.text[0]).toBe('நிலவு தூங்கும் நேரம் வந்தது'); expect(split.text.slice(1)).toEqual(TA.slice(1));
    const joined = align(song(TANGLISH), song([`${TA[0]} ${TA[1]}`, ...TA.slice(2)], 'o')); expect(joined.text.slice(0, 2)).toEqual([`${TA[0]} ${TA[1]}`, `${TA[0]} ${TA[1]}`]); expect(joined.text.slice(2)).toEqual(TA.slice(2));
    const once = align(song(TANGLISH), song(TA.slice(0, 6), 'o')); expect(once.text[6]).toBe(TA[6]); const gap = align(song(TANGLISH), song([...TA.slice(0, 2), ...TA.slice(3)], 'o')); expect(gap.text[2]).toBeNull(); expect(gap.text[3]).toBe(TA[3]);
  });
  it('refuses the same tune with other words', () => { const te = song(['వెన్నెల రాత్రి నీతో నడిచాను', 'గుండె చప్పుడు పాటగా మారింది', 'వాన చినుకులు నవ్వుతున్నాయి', 'నీ కళ్ళలో నక్షత్రాలు మెరిశాయి', 'నిప్పు నీరు కలిసి ఆడుతున్నాయి', 'ప్రేమ అంటే ఇదేనేమో', 'గుండె చప్పుడు పాటగా మారింది'], 'o'); expect(fits(align(song(TANGLISH), te))).toBe(false); expect(fits(align(song(HINGLISH), song(HI, 'o')))).toBe(true); });
  it('goes by the clock where nothing can be spelled out', () => { const a = song(['tsuki no hikari', 'yoru no umi', 'kimi no koe', 'hoshi no uta', 'kaze no machi']), b = song(['月光', '夜海', '君声', '星歌', '風街'], 'o', 3, 1.6); expect(alignByTime(a, b)).toMatchObject({ share: 1, sure: 1, text: ['月光', '夜海', '君声', '星歌', '風街'] }); expect(alignByTime(a, song(['月光', '夜海', '君声', '星歌', '風街'], 'o', 4.1)).share).toBeLessThan(0.7); });
  it('reads the script of an entry past stray English', () => { const h = (t: string) => ({ plainLyrics: t, syncedLyrics: null }); expect(scriptIn(h(TA.join('\n') + '\nbaby come on and dance with me tonight'))).toBe('tamil'); expect(scriptIn(h(TANGLISH.join('\n')))).toBeNull(); });
});

it('drops what says nothing', () => { expect(tidy(' My  heart ', 'என் இதயம்')).toBe('My heart'); expect(tidy('Baby come back', 'Baby, come back!')).toBe(''); expect(tidy('the the the the the the the the', 'என்')).toBe(''); });
it('writes spoken Tamil out, and leaves nouns alone', () => {
  expect(written('என் இதயம் மெல்ல பாடுது', 'ta')).toBe('என் இதயம் மெதுவாக பாடுகிறது'); expect(written('மழை பெய்யுது நெருப்பு எரியுது', 'ta')).toBe('மழை பெய்கிறது நெருப்பு எரிகிறது'); expect(written('நட்சத்திரம் பார்க்குது போகுது வருது', 'ta')).toBe('நட்சத்திரம் பார்க்கிறது போகிறது வருகிறது'); expect(written('உன்ன தேடுறேன், போறேன்', 'ta')).toBe('உன்னை தேடுகிறேன், போகிறேன்');
  for (const w of ['புது', 'அமுது', 'பொழுது', 'வந்தது', 'மெல்லிசை', 'இது']) expect(written(w, 'ta')).toBe(w); expect(written('दिल गाता है', 'hi')).toBe('दिल गाता है।'); expect(written('रुको!', 'hi')).toBe('रुको!'); expect(written('月光 ♪', 'zh')).toBe('月光');
  expect(unstopped('My heart sings.', 'என் இதயம்')).toBe('My heart sings'); expect(unstopped('Stay.', 'நில்!')).toBe('Stay.'); expect(tidy('My heart is cock.', 'என் இதயம்')).toBe('');
});
it('names languages', () => { expect([nameOf('ta'), nameOf('hi-Latn'), nameOf('zh'), nameOf('tl')]).toEqual(['Tamil', 'Hindi', 'Chinese', 'Filipino']); expect(scriptFor('ur')).toBe('arabic'); expect(scriptFor('fr')).toBe('latin'); expect(inOrder(['de', 'en', 'fr', 'hi', 'ta', 'te'], ['de-DE', 'en-US'])).toEqual({ likely: ['en', 'de', 'ta', 'hi', 'te'], rest: ['fr'] }); });
it('comes a touch early, stays through a breath, leaves in a solo', () => { const L = [{ start: 10, end: 12 }, { start: 14, end: 16 }, { start: 40, end: 42 }], at = (t: number) => { const line = L.filter(l => l.start <= t).length - 1; return lineNow({ t, cur: { line } as never }, L); }; expect([at(5), at(9.9), at(11), at(13.5), at(13.9), at(17), at(19), at(39.9), at(43), at(44)]).toEqual([-1, 0, 0, 0, 1, 1, -1, 2, 2, -1]); });

describe('with the tablet', () => {
  type Msg = { name: string; data: { id: number; from: string; guess: string; to: string; lines: string[]; anyNetwork: boolean } };
  let sent: Msg[], g: Gloss, p: { source: { native: boolean }; song?: Song }; const now = { t: 0 }; const asks = () => sent.filter(m => m.name === 'translate' && m.data.lines.length), last = () => asks()[asks().length - 1].data, wait = () => new Promise(r => setTimeout(r, 5));
  const tongues = (o: object = {}) => g.tongues({ all: ['en', 'ta', 'hi'], have: ['en', 'ta', 'hi'], busy: [], waiting: [], sizes: { ta: [33, 45] }, errors: {}, ...o });
  const reply = (o: object = {}) => { const d = last(); g.answer({ id: d.id, from: d.from || d.guess, to: d.to, lines: d.lines.map(en), done: true, ...o }); return wait(); };
  beforeEach(() => { kept.clear(); hits.length = 0; now.t = 0; sent = []; store.s = { ...store.s, gloss: true, glossTo: 'en', glossCell: false }; p = { source: { native: true }, media: {}, status: 'found', track: { title: 's', artist: 'x', duration: 60 }, send: (name: string, data: Msg['data']) => sent.push({ name, data }), stage: { clock: { get: () => now.t }, offset: 0 } } as never; g = new Gloss(p as unknown as Player); tongues(); });

  it('asks once for a line that comes back, beginning where the song is', async () => {
    now.t = 11; g.follow(song(TA)); expect(g.note()).toBe('Translating Tamil to English'); await wait(); expect(last().lines).toEqual(sentTa([TA[3], TA[4], TA[5], TA[1], TA[0], TA[2]]));
    let fired = 0; g.addEventListener('change', () => fired++); g.answer({ id: last().id, from: 'ta', to: 'en', lines: ['a', null, null, null, null, null], done: false }); expect(g.lines[3]).toBe('a'); expect(fired).toBe(1); await reply(); expect(g.lines).toEqual(TA.map(en)); expect(g.state).toEqual({ kind: 'ready', code: 'ta' });
  });
  it('remembers, and asks only for what was edited', async () => { g.follow(song(TA)); await wait(); await reply(); g.follow(null); g.follow(song(TA)); await wait(); expect(asks()).toHaveLength(1); expect(g.lines[0]).toBe(en(TA[0])); g.follow(song([...TA.slice(0, 6), 'விடியும் வரை ஓடிப்போகலாம்'])); await wait(); expect(asks()).toHaveLength(2); expect(last().lines).toEqual(['விடியும் வரை ஓடிப்போகலாம்']); expect(keyOf(song(TA, 'local'), 'en')).not.toBe(keyOf(song(HI, 'local'), 'en')); });
  it('a new song ends the old one, and late answers go nowhere', async () => { g.follow(song(TA)); await wait(); const old = last(); g.follow(song(HI, 'b')); expect(sent[sent.length - 1].data.lines).toEqual([]); await wait(); expect(last().from).toBe(''); expect(last().guess).toBe('hi'); g.answer({ id: old.id, from: 'ta', to: 'en', lines: old.lines.map(() => 'late'), done: true }); await wait(); expect(g.lines).toEqual([null, null, null, null]); });
  it('says what it waits for and goes on when the language is there', async () => {
    tongues({ have: ['en'] }); g.follow(song(TA)); await wait(); tongues({ have: ['en'], busy: ['ta'] }); expect(g.note()).toBe('Downloading Tamil, 33 MB'); tongues({ have: ['en'], busy: ['ta'], waiting: ['ta'] }); expect(g.note()).toBe('Tamil waits for Wi-Fi');
    tongues({ have: ['en'], errors: { ta: 'space' } }); await reply({ lines: last().lines.map(() => null), error: 'download' }); expect(g.state.kind).toBe('space'); tongues(); await wait(); expect(asks()).toHaveLength(2); await reply(); expect(g.state.kind).toBe('ready');
  });
  it('is plain about what it can’t do', async () => { g.follow(bare(FIXTURES.ml())); await wait(); expect(asks()).toHaveLength(0); expect(g.note()).toBe('Malayalam can’t be translated yet'); g.follow(FIXTURES.en()); expect(g.note()).toBe('Already in English'); g.follow(null); expect(g.note()).toBe('No lyrics to translate'); });
  it('reads Latin letters through the original', async () => {
    const lrc = (l: string[]) => l.map((x, i) => `[00:${String(1 + i * 3).padStart(2, '0')}.00]${x}`).join('\n'); hits.push({ id: 7, trackName: 's', artistName: 'x', albumName: '', duration: 26, instrumental: false, plainLyrics: TA.join('\n'), syncedLyrics: lrc(TA) });
    g.follow(song(TANGLISH)); expect(g.state.kind).toBe('look'); await wait(); await wait(); expect(last().from).toBe('ta'); expect(last().lines).toEqual(sentTa(TA.slice(0, 6))); await reply(); expect(g.lines[6]).toBe(en(TA[6])); expect(g.state).toEqual({ kind: 'ready', code: 'ta' });
    g.follow(null); hits.length = 0; g.follow(song(TANGLISH)); await wait(); expect(asks()).toHaveLength(1); expect(g.lines[2]).toBe(en(TA[2]));
  });
  const original = (l: string[]) => ({ id: 7, trackName: 's', artistName: 'x', albumName: '', duration: 26, instrumental: false, plainLyrics: l.join('\n'), syncedLyrics: l.map((x, i) => `[00:${String(1 + i * 3).padStart(2, '0')}.00]${x}`).join('\n') }), settle = async () => { for (let i = 0; i < 6; i++) await wait(); }, again = async (l: string[]) => { g.follow(null); g.follow(song(l)); await settle(); };
  it('looks for an original once, also if it lacks a line or is in a language nobody knows', async () => {
    looked = 0; hits.push(original([...TA.slice(0, 2), ...TA.slice(3)])); await again(TANGLISH); await reply(); await settle(); expect(g.lines.map(Boolean)).toEqual([true, true, false, true, true, true, true]); await again(TANGLISH); await again(TANGLISH); expect([looked, asks().length]).toEqual([1, 1]); expect(g.state).toEqual({ kind: 'ready', code: 'ta' });
    kept.clear(); looked = 0; hits[0] = original(['നിലാവ് തൂങ്ങും നേരം വന്നത്', 'എൻ ഹൃദയം മെല്ലെ പാടുന്നു', 'മഴ പെയ്യും രാവിൽ നടന്നു', 'നിൻ കണ്ണുകൾ പറയും മൊഴി']); const ml = ['Nilavu thoongum neram vannathu', 'En hridayam melle paadunnu', 'Mazha peyyum raavil nadannu', 'Nin kannukal parayum mozhi']; for (let i = 0; i < 3; i++) await again(ml); expect(looked).toBe(1); expect(g.state).toEqual({ kind: 'unable', code: 'ml' });
  });
  it('what the tablet makes of Latin letters is a last try, and not kept', async () => {
    const odd = ['Vaadi pulla vaadi en kannamma', 'Thaka thimi thaka jonu thaalam', 'Kutty chellam sirikkaathe', 'Machan sketch pota gaana']; await again(odd); await reply({ from: 'en', lines: odd.map(() => null) }); await settle(); expect(g.lines.some(Boolean)).toBe(false); expect((kept.get(keyOf(song(odd), 'en')) as { lines: object }).lines).toEqual({});
    const mix = ['Party all night with me baby', 'Tu meri jaan hai', 'We gonna dance on the floor', 'Gaadi chalti rahe', 'Bottle in my hand tonight', 'Nachle nachle soniye']; await again(mix); expect(plan(song(mix), 'en')).toMatchObject({ letters: 'hi', sure: false }); expect(last().guess).toBe('hi-Latn');
  });
  it('fetches no language for a guess in the dark', async () => { const odd = ['Vaadi pulla vaadi en kannamma', 'Thaka thimi thaka jonu thaalam', 'Kutty chellam sirikkaathe', 'Machan sketch pota gaana']; await again(odd); expect(last()).toMatchObject({ installedOnly: true }); await reply({ from: 'id', error: 'unsupported', lines: odd.map(() => null) }); await settle(); expect(g.state.kind).toBe('letters'); expect(g.lines.some(Boolean)).toBe(false); });
  it('keeps what is done when a song is skipped, and what the other page has done', async () => { await again(TA); const other = new Gloss(p as unknown as Player); g.answer({ id: last().id, from: 'ta', to: 'en', lines: last().lines.map((l, i) => (i < 2 ? en(l) : null)), done: false }); const mine = g, n = () => Object.keys((kept.get(keyOf(song(TA), 'en')) as { lines: object } | undefined)?.lines ?? {}).length; mine.follow(null); await settle(); expect(n()).toBe(2); mine.follow(song(TA)); await settle(); g = other; tongues(); other.follow(song(TA)); await settle(); await reply(); await settle(); expect(n()).toBe(6); mine.follow(null); await settle(); expect(n()).toBe(6); });
  it('a verse in a language nobody knows does not stop the rest', async () => { g.follow(song([...HI, 'ਦਿਲ ਮੇਰਾ ਗਾਉਂਦਾ ਰਿਹਾ', 'ਤਾਰੇ ਸਾਰੀ ਰਾਤ ਜਾਗਦੇ ਰਹੇ'])); await wait(); await reply({ lines: last().lines.map(l => en(l) + '.') }); expect(asks()).toHaveLength(1); expect(g.lines.slice(0, 4)).toEqual(HI.map(en)); expect(g.state).toEqual({ kind: 'ready', code: 'hi' }); });
  it('and says so when there is no original', async () => { g.follow(song(TANGLISH)); await wait(); await wait(); await reply({ from: 'ta-latn', lines: TANGLISH.slice(0, 6).map(() => null), error: 'unsupported' }); expect(g.state.kind).toBe('letters'); expect(g.more()).toContain('These lyrics are in Latin letters'); expect(g.lines.every(l => l === null)).toBe(true); });
  it('needs no tablet for lyrics that bring their own, and does nothing when off', async () => { p.source.native = false; g.follow(FIXTURES.ta()); expect(g.lines[1]).toBe('Softly, my heart is singing'); expect(g.state.kind).toBe('supplied'); g.follow({ ...bare(FIXTURES.ta()), id: 'other' }); await wait(); expect(g.note()).toBe('Works in the tablet app'); store.s = { ...store.s, gloss: false }; g.changed(); expect(g.lines.some(Boolean)).toBe(false); expect(asks()).toHaveLength(0); });
  it('translates to and from Punjabi (Gurmukhi) and Malayalam', async () => {
    expect(scriptFor('pa')).toBe('gurmukhi'); expect(scriptFor('ml')).toBe('malayalam');
    expect(inOrder(['de', 'en', 'ml', 'pa', 'ta'], ['en-US']).likely).toEqual(['en', 'pa', 'ta', 'ml']);
    tongues({ all: ['en', 'hi', 'ml', 'pa', 'ta'], have: ['en', 'ml', 'pa'] });
    store.s = { ...store.s, glossTo: 'pa' }; g.follow(song(['My heart sings', 'Under the moon'])); await wait();
    expect(last()).toMatchObject({ from: 'en', to: 'pa' });
    g.answer({ id: last().id, from: 'en', to: 'pa', lines: ['ਮੇਰਾ ਦਿਲ ਗਾਉਂਦਾ ਹੈ', 'ਚੰਨ ਹੇਠਾਂ'], done: true }); await wait();
    expect(g.lines).toEqual(['ਮੇਰਾ ਦਿਲ ਗਾਉਂਦਾ ਹੈ', 'ਚੰਨ ਹੇਠਾਂ']); expect(g.state).toEqual({ kind: 'ready', code: 'en' });
    store.s = { ...store.s, glossTo: 'en' }; g.follow(song(['ਦਿਲ ਮੇਰਾ ਗਾਉਂਦਾ ਰਿਹਾ', 'ਤਾਰੇ ਸਾਰੀ ਰਾਤ ਜਾਗਦੇ ਰਹੇ'], 'pa1')); await wait();
    expect(last()).toMatchObject({ from: 'pa', to: 'en' });
    g.follow(bare(FIXTURES.ml())); await wait();
    expect(last()).toMatchObject({ from: 'ml', to: 'en' });
  });
  it('detects romanized Punjabi and falls back to pa-Latn when no Gurmukhi twin exists', async () => {
    const paRom = ['Tainu kinna chaun da haan main kudiye', 'Dil da ni mada tera yaar bolda', 'Tere naal saade supne ne saare', 'Vich pind munde nachde ne'];
    expect(plan(song(paRom), 'en')).toMatchObject({ letters: 'pa', sure: true });
    expect(plan(song(paRom), 'pa')).toMatchObject({ letters: 'pa', spelled: [0, 1, 2, 3] });
    tongues({ all: ['en', 'hi', 'ml', 'pa', 'ta'], have: ['en', 'ml', 'pa'] });
    store.s = { ...store.s, glossTo: 'pa' };
    await again(paRom);
    expect(last()).toMatchObject({ from: 'pa-Latn', to: 'pa' });
    g.answer({ id: last().id, from: 'pa-Latn', to: 'pa', lines: ['ਤੈਨੂੰ ਕਿੰਨਾ ਚਾਹੁੰਦਾ ਹਾਂ ਮੈਂ ਕੁੜੀਏ', 'ਦਿਲ ਦਾ ਨੀ ਮਾੜਾ ਤੇਰਾ ਯਾਰ ਬੋਲਦਾ', 'ਤੇਰੇ ਨਾਲ ਸਾਡੇ ਸੁਪਨੇ ਨੇ ਸਾਰੇ', 'ਵਿੱਚ ਪਿੰਡ ਮੁੰਡੇ ਨੱਚਦੇ ਨੇ'], done: true });
    await settle();
    expect(g.lines[0]).toBe('ਤੈਨੂੰ ਕਿੰਨਾ ਚਾਹੁੰਦਾ ਹਾਂ ਮੈਂ ਕੁੜੀਏ');
    expect(g.state).toEqual({ kind: 'ready', code: 'pa-Latn' });
  });
});
