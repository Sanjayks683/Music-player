/** Every language the reader knows. "xx-latn" is the same language typed in Latin letters. */
import type { LangData } from '../lexicon';
import { normHi, normTa, normTe, romanise } from '../roman';
import { en } from './en';
import { hi } from './hi';
import { ta } from './ta';
import { te } from './te';
import { ml } from './ml';
import { kn } from './kn';
import { bn, gu, mr, pa, ur } from './indic';
import { de, es, fr, id, it, pt, ru, tr } from './europe';
import { ar, arLatn, ja, jaLatn, ko, koLatn, th, zh } from './asia';

/** A language spelled out only when a song needs it. */
const later = (f: () => LangData) => { let d: LangData | undefined; return () => (d ??= f()); };
const roman: Record<string, () => LangData> = {
  'hi-latn': later(() => romanise(hi, 'deva', {
    norm: normHi, nouns: /^(?:on|o|en|e|an|in|iyan|ya|yon|yan)$/,
    verbs: /^(?:n[aie]|nen|t[aie]|tin|[aieou]|en|in|un|on|an|unga|ungi|anga|angi|ega|egi|enge|engi|oge|ogi|ange|ya|yo|iye|ie|io|iya|iyan|ke|kar|ata|ati|ate|ana|ani|ane|ao|aun|aunga|aega|ava|aya|aye|d[aie]|diyan|iyo|van|vo|ein|ai)?$/,
    // Punjabi and Urdu spellings, and words that only look alike once written in Latin letters.
    words: `night~ rain
pain gham ghamon ghum ghamo
water jal-thal
x kamaal kamal full ful hari-bhari choori churi zehar zeher paavaan pavaan paige dekhi dekhe mitti patta pata sajana sajaana sajaane sajaaye bahana bahaana bahaane bahane tune tuney hate bole bane bare gale lane sang tale late sale fire phire teen pool god hari haree baji baje baja baazi pale gum hare kale male mane dare same shame jag jam pool ruth maya marzi aage age hara haara diya pila bahar baahar kali kala~ badal sone sona so sun sunn suna suno main mein mere saath sath baal pal chal chali chala chale chalo din rang rangon tan ban bana mann man are chod chor dam bat baat kam kar the to hum tum tham bas gali gaali sala saala mare maro dana mil mila mile kuch dekh dekha dekho rahe raha rahi rehna reh lag laga lagi lage bol bolo ja jaa jaana jane jaane jana jaan kal aaj chain sab dost tar mor yaad yaadein yaadon har haar haal
night raat raatein raaton raatan rataan raatein
burn jal
hit~ maar maaro maara
hold thaam baahon baahein bahon baahan
road raah raahein raahon rahon raahi
fear~ dar
cloud baadal baadalon
close band
eyes akh akhan akhiyan ankhiyan ankhiyaan akhiyaan ankhein nain naina
moon chann chand chaand
star taare taara tare tareyan taareyan sitare
dance nach nachna nachdi nachde nachle nachein nachan nachenge bhangra gidda thumka
fly udd uddna uddi uddeya udna ud
cry hanju hanjuan rovan rondi ronda ronde rona roya roye
sleep neendran neend neendein sauna
dream supna supne khwab khwaab khaab khaabon khwabon
drink daaru daru peg sharab sharaab
car gaddi gaadi gaddiyan
gun bandook asla goli
wait udeek udeekan intezaar intezar
love ishqe ishqa ishq pyaar pyar mohabbat muhabbat mahiya~ mahi~ dilbar
love~ dil dilan
away door dooriyan dooriyaan duriyan
god rabba rabb khuda allah maula ali! bismillah
pray sajda dua duaa duaayein ibadat
death maut
life~ zindagi zindagani jindagi saans saansein saanson
#black kaala kaale kaali
#white chitta chitti chitte
beauty sohneya sohniye sohniyo soniye soniya sohna sohni husn haseen khoobsurat khubsurat
crazy jhalla jhalli deewana deewani deewane diwana diwani pagal paagal junoon
beat dhol dhadkan dhadkane dhadkanein
slow~ dheere haule haule-haule
silence khamoshi khamosh chup
anger~ gussa
high~ ucha unchi uncha
@battle jatt sher gabru sardar munde
@road musafir safar
@temple mandir masjid madina kaaba dargah haram nabi`,
    phrases: `hold= gale lag*|laga* ; haath|hath thaam*|tham*|pakad*
near~= paas|pass aa*|aao|raho|reh ; aaja|aa paas|kareeb
leave= chhod|chod|chad ke|kar|gaya|gayi|jaa*|ja* ; chala|chali|chale gaya|gayi|gaye|jaa*|ja|jaana
heartbreak= dil toot*|tut*|tod*|tuteya|tuttda ; toota|tuta|toote dil
love= dil aa gaya
sleep= so ja|jaa|jao|gaya|gaye|jaaun
sing~= sa re ga ma?
lonely= tere bin|bina|baajon|bajon
like= +`.replace('\nlike= +', ''),
    no: 'f2 mat na naa bin bina bagair;e2 nahi nahin nahii naheen nehi', cut: 'aur magar lekin par toh to phir jab jo ki agar ya ke main tu tum te je',
    like: 'b tarah jaisa jaise jaisi sa si wargi warga vaang',
    fn: 'hai hain main mein aur ko se ka ki ke tha thi the hoon hun ho tu tum ye yeh wo woh kya kyun kyon kaise kab kahan bhi hi toh par pe jo jab ab hum sab ek kuch mera meri mere tera teri tere tujhe mujhe mujhko tujhko humein tumhe usse isse apna apni apne hamara tumhara uska uski jis kis yahan wahan kahin yun itna kitna koi kabhi gaya gayi gaye raha rahi rahe kar kare karoon karna karta kiya keh kahe kaha aa aaja aaye aaya aayi le lo jaa jaye jaaye aisa hota hoti hoga hua hui hue re oh haan bas phir liye wala wali saara saari saare nu da di de vich ch naal jaan tainu mainu sanu tenu menu kudi munda ni ve je si haye kinna ena hoya kade',
  })),
  'ta-latn': later(() => romanise(ta, 'taml', {
    norm: normTa, nouns: /^(?:il|ile|ilum|in|ai|e|um|al|odu|udan|uku|kul|ukul|kal|kalil|kale|kalai|kalum|la|le|a|o|oram|ula|yil|yile|ye|yum|ya|yai|n|tan|l|y|ku|ay|i)$/,
    verbs: /^(?:[iu]?|a|um|kum|uma|i?ren|kiren|kren|uren|i?ran|uran|i?ral|ural|kiral|kiran|i?rom|urom|kirom|i?rar|kirar|i?rinka|kiray|iray|uray|utu|kutu|kiratu|iratu|uratu|ura|ure|u?ven|u?vom|u?van|u?val|pen|pom|pan|pal|uvay|pay|inen|inom|inan|inal|inay|inar|inatu|ina|iya|tu|ti|ten|tom|tan|tal|tay|tatu|ta|te|tinka|tanka|tum|alam|ava|avum|anum|ala|ama|amal|ate|ata|atu|atinka|unka|unkal|anka|adi|ada|inka|itu|iten|itom|itan|itan|iru|iruku|irukum|isu|isa|sa|su|sen|sutu|vilai|vila|al|ka|kava|kanum|kalam|katu|katinka|kate|ama|po|pona|ponen)$/,
    loose: /^[a-z']{0,8}$/, not: /(?:ate|ata|atinka|atatu|amal|ama|amale|vilai|vila|venam|kutatu|matten|maten|matan)$/,
    words: `road~ vazhi vazhiye vazhiyil
pain vali valikkudhe
x oosi oosiyum raegai rekai vidhi solli pugazh uruku- uruki- uruka- ooru ooril adithalam naan nee en un enna da di pa ma maa va vaa po poda vaada mama maama machan oru adi adiye adadaa ada aadi maari kanna kannaa thala thalai padam paadam ini kaalai aaru mani maalai kaalam pol kattu thaan ponnu ponna sollu solla aasai illa illai kudi kadai nadu naadu nadigar mari
love kadhal kaadhal kathal kaathal kadhale kaadhale kaadhalan kaadhali kadhali
sea kadal kadalu alai alaigal alaiye
eyes kan kann kannu kannil kannula kangal kanne~ kannum vizhi vizhigal vizhiyil vizhiye
hand~ kai kaigal
moon nila nilaa nilavu nilave vennila vennilave
flower poo pookal poove malar malare roja
love~ manasu manasula nenju nenjam nenjil nenjukkul nenjukulle idhayam idayam ithayam idhayame anbe anbu
wind kaatru kaathu kaatre kaatril thendral
rain mazhai mazhaiye mazhaiyil mazha
life uyir uyire uyiril uyirae
water~ neer
death~ saavu
dance aattam aatam aadu aadum kuthu
hit~ adichu adichadhu
crazy paithiyam
battle_ +
@battle thalaiva thalaivar thalaivaru thalapathy singam puli mass gethu verithanam alappara tiger hukum rowdy boss annan marana maranam verithanam badass bloody sweet
@club kuthu whistle step
@heart kanmani kannamma chellam
* vaa vaada podu`.replace('\nbattle_ +', ''),
    phrases: `leave= vittu|vittutu poi*|po|pona*|pogu*|sel*
love= kaadhalil|kadhalil|kadhal vizhu*|vandh*
heartbreak= idhayam|manasu|nenjam|nenju udai*|udanj*|norung*`,
    no: 'b1 illai illa illaa illaadha illatha illaamal illama illaama vendam vendaam venam venaam koodathu kudathu maatten matten mudiyathu mudiyala alla',
    like: 'b pola pole poley pol maathiri mathiri', cut: 'aana aanaal endru',
    fn: 'yaar dhaanae dhaane indri mudiyadhu ivan yaaru ennamo pola enga unga engal pala sila kettu paathu poi vaya vandhaa irundha irukku naanum neeyum varen poren naan nee en un ennai unnai enna enakku unakku ennodu unnodu indha intha andha antha oru idhu ithu adhu athu yen enge eppadi epdi yaar thaan dhaan aana ini inge ange kooda vandhu vandha vaa po poga pogum pona solla sollu paarthu paarkka paaru namma avan aval ava ellam ellaam indru naalai aagum aachu irukku irundha irukkum vendum venum varum endru edho yedho endha kondu konjam romba mattum ondru onnu da di dee hey unna ennoda unnoda enna neeyum naanum nee',
  })),
  'te-latn': later(() => romanise(te, 'telu', {
    norm: normTe, nouns: /^(?:lu|lo|lona|loni|lone|ki|ke|ku|ni|nu|ne|to|la|le|a|e|ga|ye|ya|ve|va|n|ani|aniki|alu|alo|anta|m|mu|me|lanu|laku|lato)$/,
    verbs: /^(?:|[ui]|a|e|utu|utunna|utunav|utunadi|unta|inci|incina|ina|indi|ali|adu|anu|aru|ite|ipoya|ipoyi|ipo|ipotu|ipota|ta|te|tu|tava|tunna|tundi|taru|tanu|tadi|va|ku|kunda|ke|ani|ane|di|na|nu|ndi|po|poya|poyi|pota|potu|vu|stu|sta|ste|aka|ala|inanu|inadi|inde|inave|ave)$/,
    loose: /^[a-z']{0,8}$/, not: /(?:aku|vadu|vodu|akunda|ledu|lenu|akura|akumma|akandi)$/,
    words: `light minuku minuku-
x ekkuva ekkuvaga vidhi tala thala talapai asalu asale asal suttha maari velluva nenu nuvvu naa nee ee aa oka ani adi idi raa ra po padam maata mata pani para paru aada chala chaala ila ala ika mari mama maava bava kaani kani maa mana kuda thana
love prema premalo premaa premaku
love~ gunde gundello manasu manasuna manasaa hrudayam yedha
eyes kallu kallalo kannulu kannu kanulu kallatho
dream kala kalalu kalalo kalaga
moon vennela jabili jaabili chandamama
rain vaana vana varsham chinuku
wind gaali
fire nippu manta aggi
flower puvvu poolu puvvulu gulabi malle
night rathri raathiri reyi
laugh~ navvu navvulu navvula
life pranam praanam praanama
gold bangaram bangaru~ bangaaru~
hot vedi
cold chali challaga
dance naatu~ natu~ chindu stepu
gun thupaki
drink mandhu mandu
@battle mass boss simham puli veera
@heart chelia cheliya pilla~ priya`,
    no: 'b1 ledu leni leka kadu kaadu vaddu vadhu vaddhu lekunda levu lede', like: 'b laa laaga vale vala', cut: 'kani kaani aina ante',
    fn: 'chusi choosi evaro edho leka gaani idhi ninnila naalo neelo neekai nijam vente unnadi avuna emo rojuna baava mama nenu nuvvu neevu manam naa nee nannu ninnu naaku neeku naatho neetho ee aa adi idi emi enti ela ekkada evaru enduku kaani ani ayina inka ika ila ala oka okati rendu mana maa vaadu undi unna unte leda kada raa rave po ante anni antha edo chala kosam nuvve nene nuvu chudu cheppu ne nuvvena',
  })),
  'ml-latn': later(() => romanise(ml, 'mlym', {
    norm: normTe, nouns: /^(?:il|ile|ilum|in|inte|e|um|al|ayi|ay|kal|kalil|atil|inu|u|i|yil|ye|ya|yum|yil|nte|ute|yute|oram|ola)$/,
    verbs: /^(?:|[ui]|a|u?m|unu|uno|una|uka|uvan|uva|an|anu|am|e|al|ayi|ate|ala|ila|u?nilla|uka?yo|iya|iyo|atha|ane|aan|aam|aay|aro|oru|umo|unnu|unna)$/,
    loose: /^[a-z']{0,7}$/, not: /(?:ate|ala|ila|arut|ata|ilaye)$/,
    words: `echo~ veendum
x mele maari njan nee ente ninte oru ee aa ennil ninnil koode vaa po mone mole penne pennu katti kathi alle
rain mazha mazhayil mazhaye mazhayaay
love pranayam premam pranayame sneham anuragam
love~ hridayam manassu manasil nenjil nenjam karale karal
eyes kannu kannil mizhi mizhikal kannukal kannum
flower poove malare malar pookkal poo mulla
moon nilavu nilavil ambili chandran chandrika
wind kaattu kaatt kaattil thennal
dream swapnam kinavu kinavil kanavu
night raavu raavil rathri
star thaarakam nakshathram
sea kadal thira
river_ +
@battle simham puli mass annan rangan illuminati`.replace('\nriver_ +', ''),
    no: 'b1 illa illathe illaathe illaatha venda alla aruthu arute illaa', like: 'b pole poley', cut: 'pakshe ennu',
    fn: 'njan njaan nee nammal ente ninte enne ninne enikku ninakku ennil ninnil ee aa athu ithu oru enthu enthe evide aaru entho etho koode vaa vannu poyi parayan kandu kaanan ini innu enno ellam avan aval pokum varum varu nin en',
  })),
  'kn-latn': later(() => romanise(kn, 'knda', {
    norm: normTe, nouns: /^(?:galu|gala|galali|gale|da|dali|dinda|vu|ve|va|vanu|ya|yali|yanu|ge|na|nu|ne|li|ali|ina|inali|i|e|anu|u|a)$/,
    verbs: /^(?:|[ui]|a|e|ide|ida|idanu|idalu|idaru|utide|utaide|utiruve|uta|uva|udu|ali|alu|alare|ona|teve|tene|tini|tare|de|da|du|bedi|beda|i?so|ade|ayitu|aytu)$/,
    loose: /^[a-z']{0,7}$/, not: /(?:beda|bedi|adiru|ala|alare)$/,
    words: `x suttha maari naanu neenu nanna ninna ondu ee aa idu adu baa hogu mattu matte hesaru maathu matu
love preethi preeti prema olavu olave preetiya
love~ hrudaya manasu manase ede edeya
eyes kannu kannalli kangalu kannali kannige
rain male maleyali hani
moon chandira chandra beladingalu
flower hoovu huvu hoogalu mallige
dream kanasu kanasina kanasalli
star chukki thaare nakshatra
sky baanu baanali mugilu
wind gaali
life~ jeeva jeevana usiru
beauty chandada~ cheluve sundari
cry kanneeru
@battle simha huli veera rocky sultan`,
    no: 'b1 illa illada illade beda alla bedave', like: 'b haage thara tara', cut: 'aadare endu',
    fn: 'naanu neenu nee naa nanna ninna nanage ninage nannannu ninnannu ee aa idu adu enu yaake yaake elli yaaru hege ondu mattu matte baa hogu bandu banda innu indu ella namma avalu avanu ide iruva aadare kooda helu saalade yaava endu neene naane',
  })),
};

export const LANGS: Record<string, LangData> = { en, hi, ta, te, ml, kn, bn, gu, mr, pa, ur, es, pt, fr, it, de, tr, id, ru, ko, ja, zh, th, ar, 'ar-latn': arLatn, 'ko-latn': koLatn, 'ja-latn': jaLatn };
for (const k in roman) Object.defineProperty(LANGS, k, { enumerable: true, get: roman[k] });
