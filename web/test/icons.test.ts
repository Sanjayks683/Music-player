import { expect, it } from 'vitest';
import { iconFor } from '../src/core/icons';
import { FIXTURES } from '../src/dev/fixtures';
/** lang: icon=word,word … Several ids separated by | are all fine. */
const YES: Record<string, string> = {
  en: 'heart=heart,hearts,Heart!,love moon=moon,moonlight|moon-stars fire|campfire=fire,flames,burning star=star,stars hourglass=wait,waiting clock|timer|alarm|watch=minute,clock,time car=car,drive,drivin’ airplane-tilt=plane,airplane,fly|bird waves|drop=water,ocean cloud-rain=rain,raining crown=crown,king,queen house=home,house phone|phone-call|device-mobile=phone,call money|coins=money,cash eye=eyes crying|smiley-sad|drop=tears,crying road-horizon=road person-simple-run=run,running,runnin key=key,keys knife|sword=knife microphone-stage=sing,singing bed|moon-stars=sleep',
  hi: 'heart=दिल,प्यार,इश्क़,मोहब्बत moon|moon-stars=चाँद,चांद star=सितारे,तारे cloud-rain=बारिश fire=आग drop|waves=पानी eye=आँखें,आंखों,नैना house=घर road-horizon=रास्ता,राह sun=सूरज flower|flower-tulip|flower-lotus=फूल wind=हवा moon-stars|moon=रात',
  'hi-latn': 'heart=dil,pyaar,pyar,ishq,mohabbat moon|moon-stars=chaand,chand,raat star=sitare,taare cloud-rain=baarish fire=aag drop|waves=paani eye=aankhen,nain',
  ta: 'heart=காதல்,காதலில்,இதயம்,இதயத்தில் moon|moon-stars=நிலா,நிலவு,நிலவே cloud-rain=மழை,மழையில் eye=கண்கள்,கண்ணே,கண்களில் fire=நெருப்பு,தீயே star=நட்சத்திரம்,நட்சத்திரங்கள் flower|flower-tulip|flower-lotus=பூக்கள் wind=காற்றில்,காற்று house=வீடு sun=சூரியன்',
  'ta-latn': 'heart=kaadhal,kadhal,idhayam moon|moon-stars=nila,nilavu cloud-rain=mazhai eye=kangal,kannu|x fire=neruppu',
  te: 'heart=ప్రేమ,గుండె,హృదయం,ప్రేమలో moon|moon-stars=వెన్నెల,చందమామ cloud-rain=వాన eye=కళ్ళు,కళ్ళలో star=నక్షత్రాలు fire=నిప్పు',
  ml: 'heart=പ്രണയം,ഹൃദയം,ഹൃദയത്തിൽ moon|moon-stars=നിലാവ്,നിലാവിൽ cloud-rain=മഴ,മഴയിൽ star=നക്ഷത്രങ്ങൾ', kn: 'heart=ಪ್ರೀತಿ,ಹೃದಯ moon|moon-stars=ಬೆಳದಿಂಗಳು,ಚಂದಿರ cloud-rain=ಮಳೆ',
  bn: 'heart=হৃদয়,ভালোবাসা moon|moon-stars=চাঁদ,চাঁদের cloud-rain=বৃষ্টি', pa: 'heart=ਦਿਲ,ਪਿਆਰ moon|moon-stars=ਚੰਨ star=ਤਾਰੇ',
  ar: 'heart=قلبي,قلب,حبيبي,الحب moon|moon-stars=قمر,القمر,الليل star=نجوم cloud-rain=المطر eye=عيونك fire=النار', he: 'heart=לב,הלב moon|moon-stars=ירח cloud-rain=גשם star=כוכבים',
  es: 'heart=corazón,corazon,amor moon|moon-stars=luna,noche star=estrellas fire=fuego waves=mar', pt: 'heart=coração,amor moon|moon-stars=lua', fr: "heart=cœur,l'amour,amour moon|moon-stars=lune star=étoiles", de: 'heart=Herz,Liebe moon|moon-stars=Mond star=Sterne',
  ko: 'heart=사랑,사랑을,마음이 moon|moon-stars=달빛,밤 star=별을 cloud|cloud-sun=하늘을 cloud-rain|umbrella=비', ja: 'heart=心,愛,恋 moon|moon-stars=月,月明かり,夜 star|moon-stars|sparkle=星,星空 cloud-rain=雨 fire|confetti=炎', zh: 'heart=心,爱,我的心 moon|moon-stars=月亮,月光 star=星星 cloud-rain=下雨 fire=火', th: 'heart=หัวใจ,รัก star=ดวงดาว cloud-rain=ฝน', ru: 'heart=сердце,любовь,любви moon|moon-stars=луна star=звёзды,звезды cloud-rain=дождь', tr: 'heart=kalbim,aşk,aşkım', id: 'heart=cinta,hati',
};
const NO = `the and you was is are been of to in on it that this my me your with for but or so if then they we he she him her what when where who how can could will would should may like just not no yes oh ooh yeah la na saw left bow
है में और को से का की के था हूँ मैं तू तुम ये वो क्या नहीं भी ही तो पर जो हम सब एक ना कुछ hai mein aur ko tum kya nahi bhi toh hum
என்ற இந்த அந்த நான் நீ என் உன் ஒரு கண்டேன் இல்லை என்ன எங்கே naan nee enna oru illa intha
అని నేను నువ్వు ఈ ఆ నా నీ లేదు ഞാൻ നീ ഒരു ഈ ಆ ನಾನು ನೀನು ಒಂದು আমি তুমি এই তারা ਤੂੰ ਮੈਂ ਦੀ
من في على ما لا يا أنا أنت هذا عن של את אני לא זה
de la que el en y no se me te lo un una por con para je tu il le les des et est pas ich du und der die das nicht
나 너 우리 그 이 은 는 이렇게 내 の は が を に と も 君 僕 この その 的 了 是 我 你 他 在 不 就 都 ฉัน เธอ ที่ และ ไม่ и в не я ты мы на что ve bir bu ben sen`.split(/\s+/);
const flat = Object.entries(YES).flatMap(([lang, s]) => s.split(' ').flatMap(g => { const [ids, ws] = g.split('='); return (ws ?? '').split(',').map(w => ({ lang, w: w.split('|')[0], ids: [...ids.split('|'), ...w.split('|').slice(1)] })); })).filter(x => x.w);
it(`shows the right picture (${flat.length} words)`, () => { const bad = flat.filter(x => { const id = iconFor(x.w)?.id ?? 'x'; return !x.ids.includes(id); }).map(x => `${x.lang} ${x.w} → ${iconFor(x.w)?.id} (want ${x.ids})`); expect(bad).toEqual([]); });
it(`leaves everyday words alone (${NO.length} words)`, () => { expect(NO.filter(w => iconFor(w)).map(w => `${w} → ${iconFor(w)!.id}`)).toEqual([]); });
it('is fast', () => { const ws = Object.values(FIXTURES).flatMap(f => f().words.map(w => w.text)); iconFor('x'); const t = performance.now(); for (let i = 0; i < 50; i++) for (const w of ws) iconFor(w); expect((performance.now() - t) / (50 * ws.length)).toBeLessThan(0.05); });
it('prints a sample', () => { for (const s of ['Hold my heart like a paper plane', 'मेरा दिल ये चाँद सितारे', 'மழை பெய்யும் இரவில் உன் கண்கள்', '달빛 아래 너를 기다려', 'قلبي يا قمر الليل', 'Wait another minute']) console.log(s.split(' ').map(w => { const i = iconFor(w); return i ? `${w}[${i.id}]` : w; }).join(' ')); });
import { ICONS } from '../src/core/icons/data';
it('every outline is a well-formed path that fills its box', () => {
  const need: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  for (const [id, d] of ICONS) {
    let x = 0, y = 0, sx = 0, sy = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [, c, args] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
      const k = need[c.toLowerCase()], rel = c !== c.toUpperCase(), n: number[] = []; let i = 0;
      // Arc flags may be glued to the next number ("0,01.5"), so read them one digit at a time.
      while (i < args.length) { const rest = args.slice(i).replace(/^[\s,]+/, ''); i = args.length - rest.length; if (!rest) break; const m = (k === 7 && (n.length % 7 === 3 || n.length % 7 === 4) ? /^[01]/ : /^[-+]?(?:\d+\.?\d*|\.\d+)/).exec(rest); expect(m, `${id}: ${rest.slice(0, 20)}`).toBeTruthy(); n.push(+m![0]); i += m![0].length; }
      expect(k === undefined ? -1 : k ? n.length % k : n.length, `${id}: ${c}${args}`).toBe(0);
      if (!k) { x = sx; y = sy; continue; }
      for (let j = 0; j < n.length; j += k) { const u = c.toLowerCase(), a = n.slice(j, j + k), ox = rel ? x : 0, oy = rel ? y : 0; if (u === 'h') x = ox + a[0]; else if (u === 'v') y = oy + a[0]; else { x = ox + a[k - 2]; y = oy + a[k - 1]; } if (u === 'm' && !j) { sx = x; sy = y; } x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
    expect(x0 >= -4 && y0 >= -4 && x1 <= 260 && y1 <= 260 && Math.max(x1 - x0, y1 - y0) > 110, `${id} spans ${[x0, y0, x1, y1].map(Math.round)}`).toBe(true);
  }
});
