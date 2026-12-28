/** Original demo lyrics (written for this app) and generated covers, used by the gallery previews and tests. */
import { buildSong, titleSong } from '../core/timing';
import type { Song } from '../core/types';
const mk = (id: string, title: string, artist: string, lang: string, lines: string[], every = 3.2, lead = 1) => buildSong({ id, title, artist, lang, album: 'Demo', duration: lead + lines.length * every + 6, sync: 'line', lines: lines.map((text, i) => ({ text, start: lead + i * every + (i >= 6 ? 4 : 0), end: lead + i * every + (i >= 6 ? 4 : 0) + every * 0.86 })) });
export const FIXTURES: Record<string, () => Song> = {
  en: () => mk('en', 'Paper Lanterns', 'Night Ferry', 'en', ['Paper lanterns over the river', 'You hold the moon inside your hand', 'Every window in the city glows', 'I can hear the rain begin to dance', 'Drive the car until the morning', 'Fire and water, heart and stone', 'Call me when the stars are falling', 'We will run all night to find our home', 'Sing it loud and wake the ocean', 'Every road is made of gold']),
  ta: () => mk('ta', 'நிலவின் பாடல்', 'இரவு படகு', 'ta', ['நிலவு தூங்கும் நேரம் வந்தது', 'என் இதயம் மெல்ல பாடுது', 'மழை பெய்யும் இரவில் நடந்தோம்', 'உன் கண்கள் பேசும் மொழி அழகு', 'காற்றில் கலந்த காதல் கீதம்', 'நட்சத்திரங்கள் நம்மை பார்க்குது', 'நெருப்பும் நீரும் நடனம் ஆடுது', 'விடியும் வரை ஓடிப்போகலாம்']),
  hi: () => mk('hi', 'चाँद की नाव', 'रात की कश्ती', 'hi', ['चाँद की रोशनी में तेरा चेहरा देखा', 'दिल ने धीरे से तेरा नाम पुकारा', 'बारिश की बूँदें रात भर गाती रहीं', 'क्षण भर में सारी दुनिया बदल गई', 'आग और पानी साथ नाचते रहे', 'सितारे हमारी राह देखते रहे', 'प्यार के रास्ते पर हम चलते गए', 'सुबह तक हम घर नहीं जाएंगे']),
  te: () => mk('te', 'వెన్నెల పాట', 'రాత్రి పడవ', 'te', ['వెన్నెల రాత్రి నీతో నడిచాను', 'గుండె చప్పుడు పాటగా మారింది', 'వాన చినుకులు నవ్వుతున్నాయి', 'నీ కళ్ళలో నక్షత్రాలు మెరిశాయి', 'నిప్పు నీరు కలిసి ఆడుతున్నాయి', 'ప్రేమ అంటే ఇదేనేమో']),
  ml: () => mk('ml', 'നിലാവിന്റെ പാട്ട്', 'രാത്രി തോണി', 'ml', ['നിലാവിൽ നിന്നെ ഞാൻ കണ്ടു', 'ഹൃദയം മെല്ലെ പാടുന്നു', 'മഴ പെയ്യുന്ന രാത്രിയിൽ നടന്നു', 'നക്ഷത്രങ്ങൾ കണ്ണുചിമ്മി ചിരിച്ചു', 'തീയും വെള്ളവും നൃത്തം ചെയ്തു']),
  kn: () => mk('kn', 'ಬೆಳದಿಂಗಳ ಹಾಡು', 'ರಾತ್ರಿ ದೋಣಿ', 'kn', ['ಬೆಳದಿಂಗಳ ರಾತ್ರಿ ನಿನ್ನ ಜೊತೆ ನಡೆದೆ', 'ಹೃದಯ ಹಾಡುತಿದೆ ಮೆಲ್ಲಗೆ', 'ಮಳೆ ಹನಿಗಳು ನಗುತಿವೆ', 'ಪ್ರೀತಿ ಎಂದರೆ ಇದೇನಾ']),
  bn: () => mk('bn', 'চাঁদের গান', 'রাতের নৌকা', 'bn', ['চাঁদের আলোয় তোমায় দেখি', 'হৃদয় আমার গান গায়', 'বৃষ্টি ভেজা রাতের শহর', 'তারারা জেগে থাকে সারারাত']),
  pa: () => mk('pa', 'ਚੰਨ ਦਾ ਗੀਤ', 'ਰਾਤ ਦੀ ਬੇੜੀ', 'pa', ['ਚੰਨ ਦੀ ਚਾਨਣੀ ਵਿੱਚ ਤੂੰ ਮਿਲੀ', 'ਦਿਲ ਮੇਰਾ ਗਾਉਂਦਾ ਰਿਹਾ', 'ਤਾਰੇ ਸਾਰੀ ਰਾਤ ਜਾਗਦੇ ਰਹੇ']),
  ar: () => mk('ar', 'أغنية القمر', 'قارب الليل', 'ar', ['يا قمر الليل الجميل', 'قلبي يغني لك وحدك', 'المطر يكتب اسمك على الزجاج', 'نجوم السماء تسمعنا الليلة', 'النار والماء يرقصان معا', 'تعال نمشي حتى الصباح']),
  he: () => mk('he', 'שיר הירח', 'סירת הלילה', 'he', ['ירח מעל העיר הישנה', 'הלב שלי שר לך הלילה', 'גשם יורד על החלון שלך', 'כוכבים מחכים לנו בים']),
  ja: () => mk('ja', '月の舟', '夜の渡し', 'ja', ['月明かりの下で君を待つ', '心が静かに歌いだす', '雨の街に光が落ちて', '星空まで走っていこう', '夢の続きを見せてほしい', '夜明けの海で会えるなら']),
  ko: () => mk('ko', '달빛 나루', '밤의 배', 'ko', ['달빛 아래 너를 기다려', '내 마음이 노래를 불러', '비 내리는 밤의 도시', '별을 따라 걸어가자', '불꽃처럼 춤을 추는 우리']),
  zh: () => mk('zh', '月光渡口', '夜船', 'zh', ['月光落在你的窗前', '我的心轻轻在唱歌', '下雨的夜晚我想起你', '星星陪我们走到天亮', '火和水一起跳舞']),
  th: () => mk('th', 'เพลงแสงจันทร์', 'เรือกลางคืน', 'th', ['แสงจันทร์ส่องลงมาที่เธอ', 'หัวใจของฉันร้องเพลงเบาๆ', 'คืนที่ฝนตกฉันคิดถึงเธอ', 'ดวงดาวยังคงส่องแสง']),
  es: () => mk('es', 'Canción de la luna', 'Barca de noche', 'es', ['La luna baja a bailar contigo', 'Mi corazón canta bajito', 'Llueve en la ciudad dormida', '¿Dónde están las estrellas, amor?', 'Corre conmigo hasta el mar']),
  ru: () => mk('ru', 'Лунная песня', 'Ночная лодка', 'ru', ['Луна плывёт над старым городом', 'Моё сердце тихо поёт', 'Дождь стучится в наши окна', 'Звёзды ждут нас у моря']),
  mix: () => mk('mix', 'Late Night Signal', 'Chennai Ferry', 'ta', ['Nee pesum pothu time nikkuthu', 'காதல் feeling இது naan sollava', 'Heart-u beat-u fast aaguthu', 'दिल says yes, दिमाग says no', '너와 나 under the same moon', 'قلبي is on fire tonight']),
  rap: () => mk('rap', 'Quick Hands', 'Night Ferry', 'en', ['Got the city on a string and the engine on a loop so I never lose the thread', 'Every second is a match and I strike it on the wall till the ceiling turns to red', "Runnin' through the rain with a pocket full of light and a rhythm in my head", 'Tell the morning I am busy, I was never good at sleeping, put the moon on instead'], 2.6),
  long: () => mk('long', 'Lange Wörter', 'Nachtfähre', 'de', ['Donaudampfschifffahrtsgesellschaft träumt vom Meer', 'Geschwindigkeitsbegrenzung kennt mein Herz nicht', 'I', 'Oh!', 'Supercalifragilistic nights and unbelievableunstoppable days']),
  // With an instrumental opening, for the titles.
  intro: () => mk('intro', 'Paper Lanterns Over the River', 'Night Ferry, The Harbour Choir', 'en', ['Paper lanterns over the river', 'You hold the moon inside your hand', 'Every window in the city glows', 'I can hear the rain begin to dance'], 3.2, 8.5),
  'intro-ta': () => mk('intro-ta', 'நிலவின் பாடல்', 'இரவு படகு', 'ta', ['நிலவு தூங்கும் நேரம் வந்தது', 'என் இதயம் மெல்ல பாடுது', 'மழை பெய்யும் இரவில் நடந்தோம்'], 3.2, 8.5),
  // Lyrics packed with things to act out, for the Story style, scenery and the meaning engine.
  sense: () => mk('sense', 'Every Word a Weather', 'Night Ferry', 'en', ['Fall down like the rain tonight', 'Break my heart and set it on fire', 'We rise up higher than the sun', 'Whisper slow, then scream it loud', 'Spin around until we fly', "Don't cry, the storm is gone", 'Fall down like the rain tonight', 'Break my heart and set it on fire', 'Time stops when you close your eyes', 'I fell in love in the middle of a war', 'Gold dust on a frozen road', 'Run away from the ghost of you', 'Fall down like the rain tonight', 'Break my heart and set it on fire'], 3.4),
  'sense-ta': () => mk('sense-ta', 'வானிலை வார்த்தைகள்', 'இரவு படகு', 'ta', ['மழை போல விழுந்தேன் இரவில்', 'என் இதயம் உடைந்து தீயில் எரியுது', 'சூரியனை விட உயரே பறப்போம்', 'மெல்ல பேசு பின் சத்தமாய் கத்து', 'அழாதே புயல் ஓய்ந்தது', 'நேரம் நின்றது உன் கண்கள் மூட', 'மழை போல விழுந்தேன் இரவில்', 'காற்றில் மிதக்கும் பட்டாம்பூச்சி', 'கனவில் ஓடி வந்தாய் நீ'], 3.4),
  'sense-hi': () => mk('sense-hi', 'हर लफ़्ज़ एक मौसम', 'रात की कश्ती', 'hi', ['बारिश की तरह गिर गया मैं', 'दिल टूटा और आग में जल गया', 'सूरज से ऊपर उड़ेंगे हम', 'धीरे बोलो फिर ज़ोर से चिल्लाओ', 'मत रो तूफ़ान चला गया', 'वक़्त रुक गया जब आँखें बंद हुईं', 'बारिश की तरह गिर गया मैं', 'हवा में तितली नाचती रही', 'सपनों में तुम भागते आए'], 3.4),
  title: () => titleSong('Paper Lanterns', 'Night Ferry', 60, 'Harbour Lights'),
};
/** Generated square covers with different characters: colourful, dark, monochrome, flat pastel. */
export const DEMO_COVERS = ['sunset', 'neon', 'mono', 'pastel'] as const;
export async function demoCover(kind: string): Promise<ImageBitmap> {
  const S = 640, c = new OffscreenCanvas(S, S), x = c.getContext('2d')!, g = (a: string[], r = false) => { const q = r ? x.createRadialGradient(S * 0.5, S * 0.42, 10, S * 0.5, S * 0.42, S * 0.7) : x.createLinearGradient(0, 0, 0, S); a.forEach((k, i) => q.addColorStop(i / (a.length - 1), k)); return q; };
  const disc = (a: number, b: number, r: number, f: string | CanvasGradient) => { x.fillStyle = f; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };
  if (kind === 'neon') { x.fillStyle = '#05030c'; x.fillRect(0, 0, S, S); x.lineWidth = 18; [['#ff2d6f', 210], ['#ffb12d', 160], ['#33e0ff', 110], ['#7a3cff', 60]].forEach(([k, r]) => { x.strokeStyle = k as string; x.shadowColor = k as string; x.shadowBlur = 40; x.beginPath(); x.arc(320, 300, r as number, 0.4, 5.6); x.stroke(); }); }
  else if (kind === 'mono') { x.fillStyle = g(['#e8e8e8', '#6b6b6b', '#101010']); x.fillRect(0, 0, S, S); disc(320, 260, 120, '#f8f8f8'); x.fillStyle = '#0b0b0b'; x.beginPath(); x.moveTo(0, 640); x.lineTo(220, 330); x.lineTo(360, 480); x.lineTo(470, 380); x.lineTo(640, 640); x.fill(); }
  else if (kind === 'pastel') { x.fillStyle = '#f3e3d3'; x.fillRect(0, 0, S, S); disc(200, 220, 140, '#f29ca3'); disc(430, 300, 170, '#9cc7e8'); disc(280, 460, 120, '#f6d58a'); }
  else { x.fillStyle = g(['#1b1140', '#7a2560', '#f0653e', '#ffd17a']); x.fillRect(0, 0, S, S); disc(320, 330, 110, '#ffe9b0'); x.fillStyle = '#0d1a3a'; x.fillRect(0, 430, S, 210); for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(255,${150 + i * 3},90,${0.75 - i * 0.026})`; x.fillRect(320 - 110 + Math.sin(i * 1.7) * 40, 438 + i * 8, 220 - i * 5, 4); } x.fillStyle = '#070b1c'; x.fillRect(90, 300, 34, 140); x.fillRect(140, 250, 46, 190); x.fillRect(500, 270, 40, 170); }
  return createImageBitmap(c);
}
