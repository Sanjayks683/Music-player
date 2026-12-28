import { expect, it } from 'vitest';
import { romanize } from '../src/core/romanize';
import { scriptOf } from '../src/core/text';
const T: Record<string, string> = {
  ta: 'காதல்=kaadhal நிலவு=nilavu மழை=mazhai இதயம்=idhayam கண்கள்=kangal நெஞ்சம்=nenjam பூக்கள்=pookkal வானம்=vaanam அம்மா=amma தங்கம்=thangam என்ற=endra காற்று=kaatru பாடுது=paadudhu தமிழ்=thamizh அன்பே=anbe உயிரே=uyire',
  hi: 'दिल=dil प्यार=pyaar चाँद=chaand मेरा=mera तेरा=tera धड़कन=dhadkan ज़िंदगी=zindagi मोहब्बत=mohabbat बारिश=baarish रात=raat आँखें=aankhen सपना=sapna इश्क़=ishq जान=jaan हम=ham',
  te: 'ప్రేమ=prema మనసు=manasu వెన్నెల=vennela గుండె=gunde నీతో=neetho వాన=vaana', kn: 'ಪ್ರೀತಿ=preethi ಮಳೆ=male ಹೃದಯ=hridaya', ml: 'പ്രണയം=pranayam മഴ=mazha നിലാവ്=nilaav', pa: 'ਦਿਲ=dil ਪਿਆਰ=piaar ਚੰਨ=chann', bn: 'চাঁদ=chaand', gu: 'દિલ=dil પ્રેમ=prem',
  ko: '사랑=sarang 마음이=maeumi 달빛=dalbit 너를=neoreul 노래=norae 한국말=hangungmal 별을=byeoreul 오늘=oneul', ja: 'きみ=kimi ずっと=zutto さよなら=sayonara きょう=kyou ラーメン=raamen マッチ=matchi', ru: 'любовь=lyubov сердце=serdtse ночь=noch', el: 'αγάπη=agapi', en: 'love=love',
};
it('spells words the way people type them', () => { const bad: string[] = []; for (const [l, s] of Object.entries(T)) for (const p of s.split(' ')) { const [w, want] = p.split('='), got = romanize(w, scriptOf(w)); if (got !== want) bad.push(`${l} ${w}: ${got} (want ${want})`); } expect(bad).toEqual([]); });
it('says nothing where it cannot know', () => { for (const w of ['月光', '夜に', 'หัวใจ', 'قلبي']) expect(romanize(w, scriptOf(w))).toBeNull(); });
