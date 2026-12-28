/** Manual check of the song reader against real lyrics: prints, stores nothing.
 *    NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt npx vite-node tools/live-meaning.ts [-- word…]
 *  Without arguments: one summary per song. With arguments: only songs whose title or artist contains one of them, line by line,
 *  each cue as [words]act, "-" before a denied one and "~" after a faint one. */
import { ACCEPT, findLyrics, songFromHit, type TrackInfo } from '../src/core/lyrics';
import { read } from '../src/core/meaning';
const LIST = `Blinding Lights/The Weeknd/200 Set Fire to the Rain/Adele/242 Umbrella/Rihanna/275 Here Comes the Sun/The Beatles/185 Lose Yourself/Eminem/326 Life Is a Highway/Rascal Flatts/276 Dancing Queen/ABBA/230 Let It Go/Idina Menzel/224 Eye of the Tiger/Survivor/244
Tum Hi Ho/Arijit Singh/262 Kun Faya Kun/A.R. Rahman, Javed Ali, Mohit Chauhan/471 Kesariya/Arijit Singh/268 Barso Re/Shreya Ghoshal/330 Excuses/AP Dhillon/176 Hukum/Anirudh Ravichander/207 Munbe Vaa/Shreya Ghoshal/358 Marana Mass/Anirudh Ravichander/209 Naatu Naatu/Rahul Sipligunj/215 Malare/Vijay Yesudas/316
Despacito/Luis Fonsi/229 La vie en rose/Édith Piaf/187 99 Luftballons/Nena/233 Volare/Domenico Modugno/214 Tamally Maak/Amr Diab/270 Spring Day/BTS/274 夜に駆ける/YOASOBI/261 晴天/周杰倫/269 月亮代表我的心/鄧麗君/207 Кукушка/Полина Гагарина/250 Komang/Raim Laode/222`;
const T: TrackInfo[] = [...LIST.matchAll(/(\S[^/\n]*)\/([^/]+)\/(\d+)/g)].map(m => ({ title: m[1].trim(), artist: m[2], duration: +m[3] }));
const only = process.argv.slice(2).filter(a => a !== '--').map(a => a.toLowerCase()), pick = only.length ? T.filter(t => only.some(o => `${t.title} ${t.artist}`.toLowerCase().includes(o))) : T;
async function one(t: TrackInfo): Promise<string> {
  try {
    const b = (await findLyrics(t))[0], s = b && b.score >= ACCEPT ? songFromHit(b.hit, t) : null; if (!s) return `– ${t.title}: no lyrics`;
    const at = performance.now(), r = read(s), ms = performance.now() - at, hit = s.lines.filter(l => l.words.some(w => r.cues[w.gi])).length;
    const head = `${t.title} · ${t.artist}\n   ${r.world}  mood ${r.valence.toFixed(2)}  energy ${r.energy.toFixed(2)}  pace ${r.pace.toFixed(1)}  ${s.words.length} words in ${ms.toFixed(0)} ms  cues on ${Math.round((100 * hit) / s.lines.length)}% of lines\n   ${r.motifs.join(' ')}\n   ${r.sections.map(x => `${x.kind} ${x.from}-${x.to}`).join(', ')}`;
    if (!only.length) return head;
    return head + '\n' + s.lines.map(l => '     ' + l.words.map(w => { const c = r.cues[w.gi]; return !c ? w.text : (c.from === w.gi ? '[' : '') + w.text + (c.to === w.gi ? `]${c.negated ? '-' : ''}${c.act}${c.strength < 0.5 ? '~' : ''}` : ''); }).join(' ')).join('\n');
  } catch (e) { return `! ${t.title}: ${e}`; }
}
for (let i = 0; i < pick.length; i += 4) console.log((await Promise.all(pick.slice(i, i + 4).map(one))).join('\n'));
