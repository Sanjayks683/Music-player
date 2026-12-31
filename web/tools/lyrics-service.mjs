// Keep live checks available. Use AFTERGLOW_FIXTURES=1 for reproducible bridge and offline runs.
const hindi = ['चाँद की रोशनी में तेरा चेहरा देखा', 'दिल ने धीरे से तेरा नाम पुकारा', 'बारिश की बूँदें रात भर गाती रहीं', 'प्यार के रास्ते पर हम चलते गए'];
const latin = ['Chaand ki roshni mein tera chehra dekha', 'Dil ne dheere se tera naam pukara', 'Baarish ki boondein raat bhar gaati rahin', 'Pyaar ke raaste par hum chalte gaye'];
const fixtures = [
  ['Tum Hi Ho', 'Arijit Singh', 262, hindi],
  ['Vaathi Coming', 'Anirudh Ravichander', 229, ['காற்றில் இலைகள் ஆடுகின்றன']],
  ['Naatu Naatu', 'Rahul Sipligunj', 215],
  ['Hello', 'Adele', 295],
  ['Spring Day', 'BTS', 275],
  ['Blinding Lights', 'The Weeknd', 200],
  ['Munbe Vaa', 'A.R. Rahman', 358],
  ['夜に駆ける', 'YOASOBI', 261, ['夜の川に光が揺れる']],
  ['Tera Ban Jaunga', 'Akhil Sachdeva', 236, latin],
  ['Tera Ban Jaunga', 'Akhil Sachdeva', 236, hindi],
  ['Darshana', 'Hesham Abdul Wahab', 279, ['മഴയുടെ ശബ്ദം കേൾക്കുന്നു']],
].map(([trackName, artistName, duration, lines = ['Across the water the lights turn blue']], id) => {
  const syncedLyrics = Array.from({ length: 36 }, (_, i) => {
    const t = 5 * (i + 1);
    return `[0${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}.00] ${lines[i % lines.length]}`;
  }).join('\n');
  return { id: id + 1, trackName, artistName, duration, albumName: '', instrumental: false, plainLyrics: null, syncedLyrics };
});

export async function answerLyrics(route) {
  const url = new URL(route.request().url());
  const headers = { 'access-control-allow-origin': '*' };
  if (process.env.AFTERGLOW_FIXTURES !== '1') {
    const res = await fetch(url);
    const retry = res.headers.get('retry-after');
    if (retry) {
      headers['retry-after'] = retry;
      headers['access-control-expose-headers'] = 'retry-after';
    }
    return route.fulfill({ status: res.status, contentType: 'application/json', headers, body: await res.text() });
  }
  const query = (url.searchParams.get('track_name') || url.searchParams.get('q') || '').toLowerCase();
  const hits = fixtures.filter(hit => query.includes(hit.trackName.toLowerCase()));
  if (url.pathname.endsWith('/get')) {
    return route.fulfill({ headers, status: hits.length ? 200 : 404, json: hits[0] ?? {} });
  }
  return route.fulfill({ headers, json: hits });
}
