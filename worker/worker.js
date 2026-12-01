// Cloudflare Worker: välittää GraphQL- ja geokoodauspyynnöt Digitransitiin ja
// lisää API-avaimen palvelinpäässä, jotta sivun käyttäjät eivät tarvitse omaa avainta.
// Lisäksi: taustapush-ilmoitukset suosikkilinjojen häiriöistä (D1 + cron + VAPID).
// Avain asetetaan salaisuutena: npx wrangler secret put DIGITRANSIT_KEY

import { sendPush } from "./webpush.js";
import { ADMIN_HTML } from "./admin-page.js";
import { IDENTITEETTI_OTSAKE, varmennaIdentiteetti } from "./savikurki-identiteetti.js";

// Reititysrajapinnat: waltti (oletus, Waltti-kaupungit) ja finland (valtakunnallinen: ELY-,
// Matkahuolto- ja VR-data, ei-Waltti-kunnat kuten Inkoo). Client valitsee `?router=` -parametrilla;
// vain tämän listan avaimet kelpaavat, muut putoavat oletukseen (ei avointa välityspalvelinta).
const ROUTING_UPSTREAMS = {
  waltti: "https://api.digitransit.fi/routing/v2/waltti/gtfs/v1",
  finland: "https://api.digitransit.fi/routing/v2/finland/gtfs/v1",
};
const ROUTING_UPSTREAM = ROUTING_UPSTREAMS.waltti;
export function routingUpstream(router) {
  return ROUTING_UPSTREAMS[String(router || "").toLowerCase()] || ROUTING_UPSTREAM;
}
const GEOCODING_UPSTREAM = "https://api.digitransit.fi/geocoding/v1";

const ALLOWED_ORIGINS = new Set([
  "https://veikkoville.github.io",
  "https://demo.reittari.fi",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  // Henkilöstönäkymä omassa osoitteessa Cloudflare Accessin takana (index.html STAFF_HOSTS).
  "https://reittari-henkilosto.pages.dev",
  "https://henkilosto.reittari.fi",
]);
// Savikurki-työtila (3.10.2026): Reittari välitetään kunnan osoitteessa <kunta>.savikurki.fi/tyotila/reittari/,
// joten selaimen Origin on kunnan alidomain. Kaikki savikurki.fi:n alidomainit ovat työtilan omia (Workerin reitti
// *.savikurki.fi/*), ja uusi kunta toimii ilman tämän workerin julkaisua.
const SAVIKURKI_ORIGIN_RE = /^https:\/\/[a-z0-9-]{2,40}\.savikurki\.fi$/;
export function isAllowedOrigin(origin) {
  return ALLOWED_ORIGINS.has(origin) || SAVIKURKI_ORIGIN_RE.test(String(origin || ""));
}

// CMS-häiriötiedotteiden lähde (WordPress REST). Vain sallitut hostit, ettei
// workerista tule avointa välityspalvelinta. Lahti: lsl.fi häiriötiedote-kategoria.
const CMS_ALLOWED_HOSTS = new Set(["www.lsl.fi"]);

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": isAllowedOrigin(origin) ? origin : "https://veikkoville.github.io",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function jsonResponse(obj, status, origin) {
  const headers = new Headers(corsHeaders(origin));
  headers.set("Content-Type", "application/json");
  return new Response(JSON.stringify(obj), { status, headers });
}

/* ---------- Kiintiösuoja (lisätty 13.8.2026) ---------- */
// GraphQL- ja geokoodauspolut kuluttavat Digitransit-avaimen kiintiötä, ja
// 8.–11.8. kiintiöepisodi osoitti että kulutus on niukka resurssi. Kaksi porttia:
// (1) Origin-vaatimus: selain lähettää cross-origin-fetchissä aina Origin-headerin,
//     joten kaikki aidot client-kutsut kantavat sen. Curl voi väärentää Originin,
//     mutta portti sulkee upotukset (muu sivusto ei voi käyttää proxyä selaimessa,
//     koska selain asettaa Originin itse) ja satunnaisen komentorivikäytön.
//     Omat työkalut (kausivalidointi ym.) asettavat Originin eksplisiittisesti.
// (2) Per-IP-liukuikkunaraja isolaatin muistissa. PEHMEÄ raja: jokainen isolaatti
//     laskee omansa ja isolaatteja voi olla useita, mutta yksittäisen IP:n purske
//     tai looppi katkeaa silti. Ei KV-kirjoituksia (ilmaiskiintiö säästyy).
const RATE_WINDOW_MS = 60000;
// MITOITUS KORJATTU 13.8.2026: 300 oli liian tiukka ja RIKKOI tuotannossa pysäkki-
// julisteiden erätulostuksen. Mitattu samana iltana: yhden linjan (Lahti 4) julisteajo
// tekee 304 proxy-kutsua eli neljä yli vanhan rajan, jolloin käyttäjä sai "Rajapintavirhe:
// HTTP 429" ja tuloste jäi syntymättä. Erätulostus on print-kärjen ydintoiminto.
// 1200/min/IP kantaa suurenkin linjan julisteajon (~80 pysäkkiä) ja jättää varaa
// sivulatauksille sen rinnalla, mutta karannut looppi (tuhansia kutsuja) katkeaa yhä.
// Origin-portti (yllä) on se joka estää ulkopuolisen käytön; tämän raja on karannut
// silmukka, ei laillinen erätyö. ÄLÄ laske takaisin mittaamatta julisteajoa.
export const RATE_MAX = 1200;
// Koko isolaatin katto kaikille IP-osoitteille yhteensä (3.10.2026, auditointi R-06): Origin on
// väärennettävissä, joten monesta osoitteesta ajettu käyttö ei osu IP-rajaan. Viisi kertaa
// IP-raja, jotta usean käyttäjän yhtäaikainen erätulostus mahtuu.
export const PROXY_ISOLATE_MAX = 6000;
// GraphQL-rungon katto. Sovelluksen suurimmat kyselyt (linjalista aliaksineen, stops(ids:) 40 id:llä,
// areaScoped-kaupungin routes(ids:)) ovat muutaman kilotavun luokkaa, joten 64 kt jättää reilusti varaa.
export const GRAPHQL_MAX_BYTES = 65536;
export const GEOCODING_MAX_QUERY = 2048;   // sovelluksen haku: noin 250 merkkiä + hakuteksti

// Isolaattikohtainen kiinteän ikkunan laskuri, yhteinen kaikille rajoille. Ei KV-kirjoituksia eikä
// verkkokutsuja. Palauttaa true kun pyyntö mahtuu rajaan. PEHMEÄ raja kuten yllä: katkaisee yhden
// lähteen purskeen ja silmukan, ei hajautettua käyttöä. Kattava IP-kohtainen raja vaatii Cloudflaren
// Rate Limiting -sidonnan (bindingAllows alla, wrangler.toml [[ratelimits]], oletuksena pois päältä).
const isolateBuckets = new Map();   // bucket -> Map(avain -> { start, n })
export function isolateHit(bucket, key, max, windowMs, nowMs) {
  const now = nowMs ?? Date.now();
  let m = isolateBuckets.get(bucket);
  if (!m) { m = new Map(); isolateBuckets.set(bucket, m); }
  if (m.size > 10000) { // siivous: älä kasva rajatta pitkäikäisessä isolaatissa
    for (const [k, v] of m) if (now - v.start > windowMs) m.delete(k);
    // Tulva eri avaimilla: pudota vanhimmat (Map säilyttää lisäysjärjestyksen).
    if (m.size > 20000) { let drop = m.size - 15000; for (const k of m.keys()) { if (drop-- <= 0) break; m.delete(k); } }
  }
  const e = m.get(key);
  if (!e || now - e.start > windowMs) { m.set(key, { start: now, n: 1 }); return true; }
  e.n++;
  return e.n <= max;
}
// Testejä varten: tuotannossa laskurit nollautuvat isolaatin mukana.
export function resetIsolateLimits() { isolateBuckets.clear(); }
function rateLimited(ip) {
  return !isolateHit("proxy", ip, RATE_MAX, RATE_WINDOW_MS);
}
// Cloudflaren Rate Limiting -sidonta (wrangler.toml [[ratelimits]]). Puuttuva sidonta = sallittu, jolloin
// isolaattirajat kantavat yksin. Sidonnan vika ei saa katkaista palvelua, joten virhe = sallittu.
export async function bindingAllows(env, name, key) {
  const rl = env && env[name];
  if (!rl || typeof rl.limit !== "function") return true;
  try { const r = await rl.limit({ key: String(key || "") }); return !(r && r.success === false); }
  catch (e) { return true; }
}
// Palauttaa virhevastauksen jos pyyntö ei saa kuluttaa kiintiötä, muuten null.
export function quotaGate(request, origin) {
  if (!isAllowedOrigin(origin)) {
    return new Response("Forbidden: tuntematon origin", { status: 403, headers: corsHeaders(origin) });
  }
  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (rateLimited(ip) || !isolateHit("proxy-all", "", PROXY_ISOLATE_MAX, RATE_WINDOW_MS)) {
    const h = new Headers(corsHeaders(origin));
    h.set("Retry-After", "60");
    return new Response("Liikaa pyyntöjä", { status: 429, headers: h });
  }
  return null;
}

/* ---------- Julkisten kirjoittavien reittien suojaus (3.10.2026, auditointi R-01, R-02, R-07, R-08) ----------
   /push/subscribe, /push/unsubscribe, /push/reminder, /email/subscribe, /feedback, /track ja
   /reprint/baseline olivat avoimia: ei Originia, ei nopeusrajaa, ei kokorajoja. Jokainen pyyntö
   kirjoitti KV:hen, ja ilmaistilin KV-kirjoituskiintiö (1 000/vrk, koko tili) kului muutamalla sadalla
   pyynnöllä. Suojat:
   (1) Origin-sallintalista (ALLOWED_ORIGINS, sama kuin CORS). Origin on väärennettävissä curlilla:
       portti estää vain selaimesta tehdyn väärinkäytön (vieras sivu, myös text/plain-pyyntö ilman
       preflightia), ei komentoriviltä ajettua.
   (2) Rungon kokoraja ennen jäsennystä (413) ja kenttien pituus- ja määrärajat.
   (3) Nopeusraja per IP ja per isolaatti (isolateHit) sekä valinnainen Rate Limiting -sidonta RL_WRITE.
   (4) Kaupunki tunnettuihin kaupunkeihin ja feed johdetaan palvelimella kaupungista (R-08).
   (5) KV:hen kirjoitetaan vain kun tila muuttuu (sama tilaus uudelleen = 0 kirjoitusta). */

// Kaupunki -> GTFS-feed, jonka häiriöt kaupungin tilaajille lähetetään. Palvelin johtaa feedin tästä
// eikä luota selaimen lähettämään arvoon (R-08). Avaimet = index.html CONFIGS, feed-tunnukset
// todennettu muutosvahdin datasta (docs/muutosvahti/<kaupunki>.json, ajo 27.9.2026: pysäkkien
// gtfsId-etuliite). Uusi kaupunki lisätään tähän samassa muutoksessa kuin CONFIGSiin:
// write-guard.test.js vertaa listoja index.html:ään ja kaatuu, jos ne eroavat.
export const CITY_FEEDS = Object.freeze({
  lahti: "Lahti", kuopio: "Kuopio", salo: "Salo", kajaani: "Kajaani", vaasa: "Vaasa", kotka: "Kotka",
  raasepori: "Raasepori", kouvola: "Kouvola", mikkeli: "Mikkeli", hameenlinna: "Hameenlinna",
  joensuu: "Joensuu", jyvaskyla: "LINKKI", lappeenranta: "Lappeenranta", oulu: "OULU", pori: "Pori",
  rovaniemi: "Rovaniemi", turku: "FOLI", inkoo: "MATKA",
});
const KNOWN_FEEDS = new Set(Object.values(CITY_FEEDS));

// Kaupunkiavain tai null. Hyväksyy sekä avaimen (?city=hameenlinna) että CONFIG.cityn näyttönimen
// ("Hämeenlinna"), jonka sovellus lähettää push- ja sähköpostitilauksessa: ääkköset puretaan.
export function resolveCity(c) {
  const k = String(c == null ? "" : c).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 30);
  return Object.prototype.hasOwnProperty.call(CITY_FEEDS, k) ? k : null;
}
function cityByFeed(feed) {
  const f = String(feed || "");
  return Object.keys(CITY_FEEDS).find(k => CITY_FEEDS[k] === f) || null;
}

// Reittikohtaiset rajat: ip = pyyntöä / IP / 10 min / isolaatti, all = kaikki IP:t yhteensä / 10 min /
// isolaatti, body = rungon enimmäiskoko tavuina. Mitoitus oikean käytön mukaan: push-tilaus lähtee
// jokaisella sovelluksen avauksella ja suosikin muutoksella, sähköpostitilaus ja palaute harvoin.
// Yhteinen IP (kunnan toimisto, koulu) on syy siihen, että IP-rajat eivät ole tiukempia.
export const WRITE_LIMITS = Object.freeze({
  push:     { ip: 60, all: 600, body: 8192 },
  unsub:    { ip: 30, all: 300, body: 4096 },
  reminder: { ip: 30, all: 300, body: 4096 },
  email:    { ip: 10, all: 60,  body: 8192 },
  feedback: { ip: 10, all: 60,  body: 16384 },
  reprint:  { ip: 60, all: 300, body: 600000 },
});
const WRITE_WINDOW_MS = 10 * 60 * 1000;

function tooMany(origin, retryS) {
  const h = new Headers(corsHeaders(origin));
  h.set("Content-Type", "application/json");
  h.set("Retry-After", String(retryS));
  return new Response(JSON.stringify({ error: "too_many" }), { status: 429, headers: h });
}

// Origin + nopeusraja. Palauttaa virhevastauksen tai null.
async function writeGate(request, env, origin, route) {
  if (!isAllowedOrigin(origin)) return jsonResponse({ error: "forbidden_origin" }, 403, origin);
  const lim = WRITE_LIMITS[route];
  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (!isolateHit("w:" + route, ip, lim.ip, WRITE_WINDOW_MS) ||
      !isolateHit("w:" + route + ":all", "", lim.all, WRITE_WINDOW_MS) ||
      !(await bindingAllows(env, "RL_WRITE", route + ":" + ip)))
    return tooMany(origin, 600);
  return null;
}

// Lukee rungon enintään max tavua. Content-Length tarkistetaan ensin, ja ilman sitä (chunked) virta
// katkaistaan rajalla, ettei iso runko kuluta muistia tai suoritinaikaa.
export async function readBodyLimited(request, max) {
  const len = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(len) && len > max) return { tooLarge: true };
  if (!request.body) return { text: "" };
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { try { await reader.cancel(); } catch (e) { /* ohita */ } return { tooLarge: true }; }
    chunks.push(value);
  }
  const buf = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
  return { text: new TextDecoder().decode(buf) };
}

async function readJsonLimited(request, max) {
  const r = await readBodyLimited(request, max);
  if (r.tooLarge) return { tooLarge: true, body: null };
  try { return { body: JSON.parse(r.text) }; } catch (e) { return { body: null }; }
}

const tooLarge = origin => jsonResponse({ error: "too_large" }, 413, origin);

// Merkkijonolista: String, trim, pituusraja, tyhjät ja duplikaatit pois, määräraja (katkaisu, ei hylkäys,
// jotta käyttäjä jolla on paljon linjoja ei saa virhettä).
function cleanList(v, maxLen, maxCount, upper) {
  const out = [];
  for (const x of (Array.isArray(v) ? v : []).slice(0, maxCount * 4)) {
    let s = String(x == null ? "" : x).trim().slice(0, maxLen);
    if (upper) s = s.toUpperCase();
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= maxCount) break;
  }
  return out;
}

/* ---------- MML-taustakarttatiilet tulosteiden reittikarttaan (23.9.2026) ---------- */
// Maanmittauslaitoksen avoin karttakuvapalvelu (WMTS, CC BY 4.0). Avain on vain workerissa
// (env.MML_API_KEY), ei koskaan selaimessa eikä julkisessa repossa. Tulosteen SVG hakee tiilet
// <image>-elementillä, joka EI lähetä Origin-otsaketta, joten quotaGate ei sovi tähän. Suojat:
// kiinteä tasolista, zoomiraja, Referer-tarkistus (jos otsake on), IP-raja ja pitkä välimuisti.
// MML:n avoin palvelu ei ole tarkoitettu suurivolyymiseen käyttöön: tulosteen yksi kartta on
// muutama kymmen tiiltä, ja välimuisti palvelee saman kaupungin seuraavat tulosteet.
const MML_WMTS = "https://avoin-karttakuva.maanmittauslaitos.fi/avoin/wmts/1.0.0";
const MML_LAYERS = new Set(["selkokartta", "taustakartta"]);
export const MML_Z_MIN = 5, MML_Z_MAX = 16;
export function parseMmlTilePath(pathname) {
  const m = /^\/mml\/([a-z]+)\/(\d{1,2})\/(\d{1,6})\/(\d{1,6})\.png$/.exec(pathname || "");
  if (!m || !MML_LAYERS.has(m[1])) return null;
  const z = +m[2], x = +m[3], y = +m[4];
  if (z < MML_Z_MIN || z > MML_Z_MAX) return null;
  const n = 2 ** z;
  if (x >= n || y >= n) return null;
  return { layer: m[1], z, x, y };
}
// Referer puuttuu joskus (tietosuoja-asetukset, tulostus): silloin sallitaan ja IP-raja kantaa.
// Jos se on, sen originin on oltava omamme.
export function mmlRefererAllowed(referer) {
  if (!referer) return true;
  try { return isAllowedOrigin(new URL(referer).origin); } catch (e) { return false; }
}
// Läpinäkyvä 1×1 PNG: kun avainta ei ole tai MML ei vastaa, tuloste näyttää kartan kuten ennen
// (valkoinen pohja) eikä selain lokita virhettä jokaisesta tiilestä (smoke vaatii 0 konsolivirhettä).
// Otsake X-Mml-Tile: fallback kertoo tilan; prod-smoke tarkistaa sen erikseen, joten puuttuva avain
// ei jää piiloon vaan näkyy omana FAIL-rivinään.
const MML_FALLBACK_PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
export function mmlFallbackPng() {
  const bin = atob(MML_FALLBACK_PNG_B64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function mmlFallback(cors, why) {
  return new Response(mmlFallbackPng(), { status: 200, headers: {
    ...cors, "Content-Type": "image/png", "Cache-Control": "no-store", "X-Mml-Tile": "fallback", "X-Mml-Reason": why } });
}
async function handleMmlTile(request, env, ctx, tile) {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "X-Mml-Tile, X-Mml-Reason" };
  if (!mmlRefererAllowed(request.headers.get("Referer"))) return new Response("Forbidden", { status: 403, headers: cors });
  if (rateLimited("mml:" + (request.headers.get("CF-Connecting-IP") || ""))) {
    return new Response("Liikaa pyyntöjä", { status: 429, headers: { ...cors, "Retry-After": "60" } });
  }
  if (!env.MML_API_KEY) return mmlFallback(cors, "no-key");
  const cache = caches.default;
  const cacheKey = new Request(new URL(request.url).origin + `/mml/${tile.layer}/${tile.z}/${tile.x}/${tile.y}.png`);
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  let upstream;
  try { upstream = await fetch(`${MML_WMTS}/${tile.layer}/default/WGS84_Pseudo-Mercator/${tile.z}/${tile.y}/${tile.x}.png?api-key=${encodeURIComponent(env.MML_API_KEY)}`); }
  catch (e) { return mmlFallback(cors, "upstream-error"); }
  if (!upstream.ok) return mmlFallback(cors, "upstream-" + upstream.status);
  const res = new Response(upstream.body, { status: 200, headers: {
    ...cors, "Content-Type": "image/png", "Cache-Control": "public, max-age=2592000, immutable", "X-Mml-Tile": "mml" } });
  ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

async function sha256hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

// HTML-escape sähköpostien ja confirm/unsubscribe-sivujen dynaamiselle tekstille.
const escHtml = s => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ---------- CMS-häiriötiedotteet (lsl.fi WordPress REST) ---------- */

// Riisuu HTML-tagit ja purkaa yleisimmät entiteetit puhtaaksi tekstiksi,
// jotta selain voi näyttää otsikon/tiivistelmän sellaisenaan (esc()).
export function htmlToText(html) {
  if (!html) return "";
  let s = String(html).replace(/<[^>]+>/g, " ");
  s = s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&[a-zA-Z]+;/g, " ")
    .replace(/­/g, ""); // pehmeät tavuviivat pois
  return s.replace(/\s+/g, " ").trim();
}

// Hakee lsl.fi:n (tms. Waltti-kaupungin) häiriötiedotteet WordPressin REST-
// rajapinnasta. Tarvitaan, koska Digitransitin GTFS-RT-alerts on vain osajoukko
// toimituksellisista tiedotteista — osa (esim. tapahtumapoikkeukset) jää pois.
async function handleCmsAlerts(url, origin) {
  const host = url.searchParams.get("host") || "";
  const cat = url.searchParams.get("cat") || "";
  if (!CMS_ALLOWED_HOSTS.has(host) || !/^\d+$/.test(cat))
    return jsonResponse({ error: "bad_request" }, 400, origin);
  const per = Math.min(20, Math.max(1, parseInt(url.searchParams.get("per") || "12", 10)));
  // content mukaan, jotta linjanumerot voidaan poimia rungosta (otsikossa niitä
  // ei aina ole, esim. "Kytölässä poikkeusreitti") → linjasivu osaa täsmätä.
  const api = `https://${host}/wp-json/wp/v2/posts?categories=${cat}&per_page=${per}` +
    `&_fields=id,date,modified,title,link,excerpt,content`;
  let posts;
  try {
    const res = await fetch(api, { headers: { Accept: "application/json" } });
    if (!res.ok) return jsonResponse({ error: "upstream", status: res.status }, 502, origin);
    posts = await res.json();
  } catch (e) {
    return jsonResponse({ error: "fetch_failed" }, 502, origin);
  }
  const items = (Array.isArray(posts) ? posts : []).map(p => {
    const title = htmlToText(p.title && p.title.rendered);
    const body = htmlToText(p.content && p.content.rendered);
    return {
      title,
      excerpt: htmlToText(p.excerpt && p.excerpt.rendered).slice(0, 300),
      link: p.link || "",
      date: p.date || "",
      modified: p.modified || "",
      lines: [...lineTokensFromText(title + " " + body)],   // poimitut linjanumerot rungosta
      validUntil: parseValidUntil(title + " " + body, p.date),   // loppupvm (otsikko+runko) tai null
    };
  }).filter(p => p.title);
  const headers = new Headers(corsHeaders(origin));
  headers.set("Content-Type", "application/json");
  headers.set("Cache-Control", "public, max-age=300");   // 5 min reuna-/selaincache
  return new Response(JSON.stringify({ items }), { status: 200, headers });
}

/* ---------- Henkilötietojen tallennus EU:ssa (D1, 18.10.2026) ----------
   Henkilötieto (push- ja sähköpostitilaukset, lähtömuistutukset, palaute sekä uusintapainatusvahdin
   tietue ilmoitusosoitteineen) on D1-kannassa, joka on luotu EU-jurisdiktioon. KV on maailmanlaajuinen
   eikä sitä voi rajata EU:hun, joten sinne jää vain ylläpidon sisältö, nähdyt häiriöt ja avaintiivisteet.
   personalKv tarjoaa saman rajapinnan kuin KV (get, put + expirationTtl, delete, list prefixillä), joten
   käsittelijöiden logiikka ei muuttunut. Vanhentunut rivi ei näy hauissa, ja 5 min cron poistaa sen. */

export const PERSONAL_LIST_LIMIT = 1000;

export function personalKv(db) {
  const now = () => Math.floor(Date.now() / 1000);
  return {
    async get(key) {
      const row = await db.prepare("SELECT value FROM kv WHERE key = ?1 AND (expires_at IS NULL OR expires_at > ?2)")
        .bind(key, now()).first();
      return row ? row.value : null;
    },
    async put(key, value, opts) {
      const ttl = Number(opts && opts.expirationTtl);
      const exp = ttl > 0 ? now() + Math.floor(ttl) : null;
      await db.prepare("INSERT INTO kv (key, value, expires_at) VALUES (?1, ?2, ?3) " +
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at")
        .bind(key, String(value), exp).run();
    },
    async delete(key) {
      await db.prepare("DELETE FROM kv WHERE key = ?1").bind(key).run();
    },
    // Kursori on edellisen sivun viimeinen avain (KV:ssä läpinäkymätön merkkijono, käyttö on sama).
    async list({ prefix = "", cursor } = {}) {
      const { results } = await db.prepare(
        "SELECT key FROM kv WHERE substr(key, 1, ?2) = ?1 AND key > ?3 " +
        "AND (expires_at IS NULL OR expires_at > ?4) ORDER BY key LIMIT ?5")
        .bind(prefix, prefix.length, cursor || "", now(), PERSONAL_LIST_LIMIT).all();
      const keys = (results || []).map(r => ({ name: r.key }));
      const done = keys.length < PERSONAL_LIST_LIMIT;
      return { keys, list_complete: done, cursor: done ? undefined : keys[keys.length - 1].name };
    },
  };
}

// Poistaa vanhentuneet rivit, kuten KV tekee itse. Ajetaan 5 min cronista.
export async function purgeExpiredPersonal(env) {
  if (!env.PERSONAL_DB) return;
  await env.PERSONAL_DB.prepare("DELETE FROM kv WHERE expires_at IS NOT NULL AND expires_at <= ?1")
    .bind(Math.floor(Date.now() / 1000)).run();
}

// Lisää enviin PERSONAL_KV:n D1-sidonnasta. Testit antavat PERSONAL_KV:n suoraan. Ilman sidontaa
// henkilötietoa käsittelevät reitit vastaavat 503: tietoa ei kirjoiteta varalla KV:hen, koska se ei
// pysyisi EU:ssa.
export function withPersonalStore(env) {
  if (!env || env.PERSONAL_KV || !env.PERSONAL_DB) return env;
  return { ...env, PERSONAL_KV: personalKv(env.PERSONAL_DB) };
}

/* ---------- Palaute / vikailmoitus (D1, EU) ---------- */

// Kokoaa ja validoi palautemerkinnän. Erotettu omaksi funktioksi yksikkötestiä
// varten. Palauttaa { rec } tai { error }.
export function buildFeedbackRecord(body, ua, nowMs) {
  const msg = body && String(body.message || "").trim();
  if (!msg || msg.length < 3) return { error: "bad_request" };
  return {
    rec: {
      category: String((body && body.category) || "other").slice(0, 40),
      message: msg.slice(0, 2000),
      contact: String((body && body.contact) || "").slice(0, 120),
      url: String((body && body.url) || "").slice(0, 300),
      // Tunnettu kaupunkiavain tai tyhjä (sovellus lähettää ?city=-arvon, joka voi olla tuntematon,
      // jolloin sovellus näyttää Lahden: palaute hyväksytään silti, kaupunki jää tyhjäksi).
      city: resolveCity(body && body.city) || "",
      ua: String(ua || "").slice(0, 200),
      ts: nowMs,
    },
  };
}

async function handleFeedback(request, env, origin) {
  const gate = await writeGate(request, env, origin, "feedback");
  if (gate) return gate;
  if (!env.PERSONAL_KV) return jsonResponse({ error: "unconfigured" }, 503, origin);
  const { body, tooLarge: big } = await readJsonLimited(request, WRITE_LIMITS.feedback.body);
  if (big) return tooLarge(origin);
  const { rec, error } = buildFeedbackRecord(body, request.headers.get("User-Agent"), Date.now());
  if (error) return jsonResponse({ error }, 400, origin);
  const id = rec.ts + "-" + crypto.randomUUID().slice(0, 8);
  // säilytetään 90 vrk, jonka jälkeen 5 min cron poistaa rivin (purgeExpiredPersonal)
  await env.PERSONAL_KV.put("fb:" + id, JSON.stringify(rec), { expirationTtl: 90 * 24 * 3600 });
  return jsonResponse({ ok: true, id }, 200, origin);
}

// Omistajan luettavissa salaisuudella (FEEDBACK_ADMIN_KEY). Ilman avainta 403.
async function handleFeedbackList(request, url, env, origin) {
  const bearer = /^Bearer\s+(.+)$/i.exec(request.headers.get("Authorization") || "");
  const key = bearer ? bearer[1].trim() : url.searchParams.get("key") || "";
  if (!env.PERSONAL_KV) return jsonResponse({ error: "unconfigured" }, 503, origin);
  // Vakioaikainen vertailu kuten admin-kirjautumisessa: tavallinen !== vuotaa avaimen
  // pituuden ja alkuosan ajoituksena. Suositeltu tapa on Authorization: Bearer -otsake.
  // HUOM: query-parametri `key` toimii yhä vanhoille kutsujille, mutta se päätyy
  // palvelinlokeihin, selainhistoriaan ja Referer-otsakkeeseen.
  if (!env.FEEDBACK_ADMIN_KEY || !constantTimeEqual(key, env.FEEDBACK_ADMIN_KEY))
    return jsonResponse({ error: "forbidden" }, 403, origin);
  const out = [];
  let cursor;
  do {
    const list = await env.PERSONAL_KV.list({ prefix: "fb:", cursor });
    for (const k of list.keys) {
      const v = await env.PERSONAL_KV.get(k.name);
      if (v) { try { out.push(JSON.parse(v)); } catch (e) { /* ohita */ } }
    }
    cursor = list.list_complete ? null : list.cursor;
  } while (cursor);
  out.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  return jsonResponse({ items: out }, 200, origin);
}

/* ---------- Ylläpito: kirjautuminen + häiriötiedotteiden hallinta (KV) ----------
   Kaupungin henkilöstö julkaisee häiriötiedotteita selaimessa ilman WordPressiä.
   Tarjoillaan workerista (sama origin → istuntoeväste ilman CORS-säätöä).
   Tuotantoon suositus: Cloudflare Access /admin* eteen. Kun env.ADMIN_ACCESS_AUD ja
   env.ADMIN_ACCESS_TEAM_DOMAIN on asetettu, isAdmin hyväksyy myös Accessin allekirjoittaman
   Cf-Access-Jwt-Assertion-otsakkeen salasanaistunnon rinnalla (kumpi tahansa kelpaa). */

function parseCookies(request) {
  const out = {};
  for (const part of (request.headers.get("Cookie") || "").split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i)] = decodeURIComponent(part.slice(i + 1));
  }
  return out;
}

function b64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlToBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Vakiomittainen vertailu, ettei vasteaika paljasta salasanaa.
export function constantTimeEqual(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Ylläpidon kaupunkirajaus. ADMIN_PASSWORD ja Cloudflare Access hallitsevat kaikkia kaupunkeja ("*").
// ADMIN_CITY_PASSWORDS (JSON {"inkoo":"..."}) antaa kunnalle oman tunnuksen, jolla hallitaan vain
// sen omaa kaupunkia. Normalisointi on sama kuin ADMIN_ALERTS_KEY/ADMIN_FARES_KEY/ADMIN_A11Y_KEY:ssä,
// joten oikeus tarkistetaan täsmälleen sillä avaimella, jolla tieto tallennetaan.
export const normAdminCity = c => String(c || "lahti").toLowerCase().slice(0, 30);
const CITY_PASSWORD_MIN = 12;

export function adminScopeAllows(scope, city) {
  if (!scope) return false;
  return scope === "*" || scope === normAdminCity(city);
}

// Kirjautumisen rajaus salasanan perusteella: "*", kaupunkiavain tai null (väärä salasana).
export function resolveAdminLogin(env, password, city) {
  const pw = String(password || "");
  if (env.ADMIN_PASSWORD && constantTimeEqual(pw, env.ADMIN_PASSWORD)) return "*";
  let map = {};
  try { map = JSON.parse(env.ADMIN_CITY_PASSWORDS || "{}") || {}; } catch (e) { map = {}; }
  const c = normAdminCity(city);
  const cityPw = Object.prototype.hasOwnProperty.call(map, c) && typeof map[c] === "string" ? map[c] : "";
  if (cityPw.length >= CITY_PASSWORD_MIN && constantTimeEqual(pw, cityPw)) return c;
  return null;
}

async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

const SESSION_TTL = 12 * 3600; // 12 h

// HMAC-allekirjoitettu istunto: base64url(payload).base64url(hmac). Itsenäinen
// (ei KV-istuntovarastoa) → ei list-/get-kuormaa.
export async function signSession(payloadObj, secret) {
  const payload = b64url(new TextEncoder().encode(JSON.stringify(payloadObj)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), new TextEncoder().encode(payload));
  return payload + "." + b64url(sig);
}

export async function verifySession(token, secret, nowMs) {
  if (!token || token.indexOf(".") < 0) return null;
  const [payload, sig] = token.split(".");
  let ok = false;
  try {
    ok = await crypto.subtle.verify("HMAC", await hmacKey(secret),
      b64urlToBytes(sig), new TextEncoder().encode(payload));
  } catch (e) { return null; }
  if (!ok) return null;
  try {
    const obj = JSON.parse(new TextDecoder().decode(b64urlToBytes(payload)));
    if (obj.exp && obj.exp < (nowMs ?? Date.now()) / 1000) return null;
    return obj;
  } catch (e) { return null; }
}

// Cloudflare Access julkaisee varmennusavaimensa (JWKS) tiimin certs-päätepisteestä.
// Isolaattikohtainen välimuisti kuten loginMap: nämä ovat julkisia allekirjoitusavaimia,
// ei salaisuutta, joten KV-varastointi olisi vain ylimääräinen kutsu.
const accessCertsCache = new Map(); // teamDomain -> { keys, fetchedAt }
const ACCESS_CERTS_TTL_MS = 60 * 60 * 1000; // 1 h

async function getAccessCerts(teamDomain) {
  const cached = accessCertsCache.get(teamDomain);
  if (cached && Date.now() - cached.fetchedAt < ACCESS_CERTS_TTL_MS) return cached.keys;
  let keys = [];
  try {
    const res = await fetch(`https://${teamDomain}.cloudflareaccess.com/cdn-cgi/access/certs`);
    if (res.ok) {
      const data = await res.json();
      keys = Array.isArray(data && data.keys) ? data.keys : [];
    }
  } catch (e) { /* verkkovirhe: käytä vanhaa välimuistia jos on, muuten tyhjä → hylkää */ }
  if (keys.length) accessCertsCache.set(teamDomain, { keys, fetchedAt: Date.now() });
  return keys.length ? keys : (cached ? cached.keys : []);
}

// Varmentaa Cloudflare Accessin RS256-allekirjoittaman JWT:n (Cf-Access-Jwt-Assertion):
// allekirjoitus tiimin JWKS:ää vasten, sitten aud ja vanheneminen. Palauttaa payloadin
// tai null jos mikä tahansa vaihe epäonnistuu.
export async function verifyAccessJwt(token, aud, teamDomain, nowMs) {
  if (!token || !aud || !teamDomain) return null;
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;
  const [h, p, s] = parts;
  let header, payload;
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlToBytes(h)));
    payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(p)));
  } catch (e) { return null; }
  if (header.alg !== "RS256" || !header.kid) return null;
  const jwk = (await getAccessCerts(teamDomain)).find(k => k.kid === header.kid);
  if (!jwk) return null;
  let key, ok;
  try {
    key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(s), new TextEncoder().encode(h + "." + p));
  } catch (e) { return null; }
  if (!ok) return null;
  const now = (nowMs ?? Date.now()) / 1000;
  if (typeof payload.exp === "number" && payload.exp < now) return null;
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(aud)) return null;
  return payload;
}

// Cloudflare Accessin identiteetti (esim. kunnan Entra ID) -> kaupunki. ADMIN_ACCESS_CITY_MAP on JSON
// {"inkoo.fi": "inkoo", "inga.fi": "inkoo"} (sähköpostin verkkotunnus pienellä) ja ADMIN_ACCESS_SUPERUSERS
// pilkuin eroteltu lista sähköposteja, joilla on kaikki kaupungit. Ilman karttaa vanha käytös: Access = "*".
// Kartan kanssa tuntematon verkkotunnus ei saa oikeuksia (null), vaikka Access päästi sen läpi.
export function accessScope(payload, env) {
  if (!env.ADMIN_ACCESS_CITY_MAP) return "*";
  let map = {};
  try { map = JSON.parse(env.ADMIN_ACCESS_CITY_MAP) || {}; } catch (e) { map = {}; }
  const email = String((payload && payload.email) || "").trim().toLowerCase();
  if (!email) return null;
  const supers = String(env.ADMIN_ACCESS_SUPERUSERS || "").toLowerCase().split(",").map(x => x.trim()).filter(Boolean);
  if (supers.includes(email)) return "*";
  const domain = email.split("@")[1] || "";
  return Object.prototype.hasOwnProperty.call(map, domain) && typeof map[domain] === "string" ? normAdminCity(map[domain]) : null;
}

// Savikurki-työtila (3.10.2026): työtila välittää ylläpidon kunnan osoitteeseen ja lisää allekirjoitetun
// identiteettiotsakkeen (savikurki-identiteetti.js). Rooli Reittari.Yllapito antaa ylläpidon vain otsakkeen
// tuotekunnalle. Toimii salasanan ja Accessin rinnalla; ilman avainta (IDENTITEETTI_AVAIN) otsaketta ei hyväksytä.
const TYOTILA_YLLAPITO_ROOLI = "Reittari.Yllapito";
export async function tyotilaScope(request, env) {
  if (!env.IDENTITEETTI_AVAIN) return null;
  const arvo = request.headers.get(IDENTITEETTI_OTSAKE);
  if (!arvo) return null;
  const id = await varmennaIdentiteetti(arvo, env.IDENTITEETTI_AVAIN, { moduuli: "reittari" });
  if (!id || !id.roolit.includes(TYOTILA_YLLAPITO_ROOLI) || !id.tuotekunta) return null;
  return normAdminCity(id.tuotekunta);
}

// Istunnon rajaus: "*", kaupunkiavain tai null. Istunto ilman scope-kenttää on luotu
// ADMIN_PASSWORDilla (ennen kaupunkitunnuksia), joten se on "*".
async function adminScope(request, env) {
  const tyotila = await tyotilaScope(request, env);
  if (tyotila) return tyotila;
  if (env.ADMIN_ACCESS_AUD && env.ADMIN_ACCESS_TEAM_DOMAIN) {
    const jwt = request.headers.get("Cf-Access-Jwt-Assertion");
    const pl = jwt ? await verifyAccessJwt(jwt, env.ADMIN_ACCESS_AUD, env.ADMIN_ACCESS_TEAM_DOMAIN) : null;
    if (pl) { const sc = accessScope(pl, env); if (sc) return sc; }
  }
  if (!env.ADMIN_SESSION_SECRET) return null;
  const s = await verifySession(parseCookies(request)["admin_session"], env.ADMIN_SESSION_SECRET);
  if (!s) return null;
  return typeof s.scope === "string" && s.scope ? s.scope : "*";
}

// city = kaupunki, jonka tietoihin pyyntö kohdistuu (puuttuva = lahti, kuten tallennuksessa).
async function isAdmin(request, env, city) {
  return adminScopeAllows(await adminScope(request, env), city);
}

function adminJson(obj, status, extraHeaders) {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });
  if (extraHeaders) for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v);
  return new Response(JSON.stringify(obj), { status, headers });
}

// Kirjautumisyritysten rajoitus. constantTimeEqual estää ajoitushyökkäyksen mutta ei
// arvausta: ilman tätä ADMIN_PASSWORDia sai arvailla rajattomasti Cloudflaren nopeudella.
// Laskuri on isolaattikohtainen muisti eikä KV, koska admin-kirjautuminen on ainoa reitti
// sisään eikä se saa kaatua uuteen riippuvuuteen. Isolaatteja on useita, joten tämä on
// hidaste eikä absoluuttinen katto; pysyvä katto kuuluu Cloudflaren Rate Limiting -sääntöön.
export const LOGIN_MAX = 10;                     // epäonnistunutta yritystä per IP
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;   // 15 min ikkuna
const loginMap = new Map();

function loginLimited(ip) {
  const now = Date.now();
  if (loginMap.size > 5000) {
    for (const [k, v] of loginMap) if (now - v.start > LOGIN_WINDOW_MS) loginMap.delete(k);
  }
  const e = loginMap.get(ip);
  if (!e || now - e.start > LOGIN_WINDOW_MS) return false;
  return e.n >= LOGIN_MAX;
}

function loginFailed(ip) {
  const now = Date.now();
  const e = loginMap.get(ip);
  if (!e || now - e.start > LOGIN_WINDOW_MS) loginMap.set(ip, { start: now, n: 1 });
  else e.n++;
}

async function handleAdminLogin(request, env) {
  if (!env.ADMIN_PASSWORD || !env.ADMIN_SESSION_SECRET)
    return adminJson({ error: "unconfigured" }, 503);
  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (loginLimited(ip))
    return adminJson({ error: "too_many" }, 429, { "Retry-After": "900" });
  const body = await request.json().catch(() => null);
  const scope = body ? resolveAdminLogin(env, body.password, body.city) : null;
  if (!scope) {
    loginFailed(ip);
    return adminJson({ error: "invalid" }, 401);
  }
  loginMap.delete(ip);   // onnistunut kirjautuminen nollaa laskurin
  const payload = { exp: Math.floor(Date.now() / 1000) + SESSION_TTL };
  if (scope !== "*") payload.scope = scope;
  const token = await signSession(payload, env.ADMIN_SESSION_SECRET);
  return adminJson({ ok: true }, 200,
    { "Set-Cookie": `admin_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL}` });
}

function handleAdminLogout() {
  return adminJson({ ok: true }, 200,
    { "Set-Cookie": "admin_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0" });
}

const ADMIN_ALERTS_KEY = city => "admin:alerts:" + String(city || "lahti").toLowerCase().slice(0, 30);

// Kokoaa+validoi yhden ylläpitotiedotteen (puhdas, yksikkötestattava). Ei id:tä —
// kutsuja asettaa id:n (uusi tai muokattava), kuten buildFeedbackRecord.
export function buildAdminAlert(body, nowSec) {
  const title = body && String(body.title || "").trim();
  if (!title) return { error: "bad_request" };
  const sev = ["INFO", "WARNING", "SEVERE"].includes(body && body.severity) ? body.severity : "WARNING";
  const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : null; };
  // Valinnaiset ruotsin- ja englanninkieliset versiot (kaksikielinen kunta, kielilain 32 § 2 mom ja 33 §).
  // Samat pituusrajat kuin suomenkielisillä. Tyhjä = sovellus näyttää suomenkielisen tekstin.
  // Kuvaus ilman saman kielen otsikkoa hylätään: sovellus näyttäisi suomenkielisen otsikon
  // ja vieraskielisen kuvauksen sekaisin.
  const tr = (k, max) => String((body && body[k]) || "").trim().slice(0, max);
  const titleSv = tr("titleSv", 200), bodySv = tr("bodySv", 2000);
  const titleEn = tr("titleEn", 200), bodyEn = tr("bodyEn", 2000);
  if ((bodySv && !titleSv) || (bodyEn && !titleEn)) return { error: "translation_title" };
  return {
    rec: {
      title: title.slice(0, 200),
      body: String((body && body.body) || "").slice(0, 2000),
      titleSv, bodySv, titleEn, bodyEn,
      url: String((body && body.url) || "").slice(0, 300),
      severity: sev,
      lines: Array.isArray(body && body.lines)
        ? body.lines.map(x => String(x).toUpperCase().replace(/\s+/g, "").slice(0, 8)).filter(Boolean).slice(0, 40)
        : [],
      startsAt: num(body && body.startsAt),
      endsAt: num(body && body.endsAt),
      updatedAt: nowSec,
    },
  };
}

// Suodattaa voimassa olevat (alku- ja loppuaika huomioiden). Julkista clientille.
export function currentAdminAlerts(list, nowSec) {
  return (Array.isArray(list) ? list : []).filter(a =>
    !(a.startsAt && a.startsAt > nowSec) && !(a.endsAt && a.endsAt < nowSec));
}

async function readAdminAlerts(env, city) {
  if (!env.PUSH_KV) return [];
  const raw = await env.PUSH_KV.get(ADMIN_ALERTS_KEY(city));
  if (!raw) return [];
  try { const a = JSON.parse(raw); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}

async function handleAdminAlertsGet(request, env, url) {
  if (!(await isAdmin(request, env, url.searchParams.get("city")))) return adminJson({ error: "forbidden" }, 403);
  return adminJson({ items: await readAdminAlerts(env, url.searchParams.get("city")) }, 200);
}

async function handleAdminAlertsSave(request, env) {
  const body = await request.json().catch(() => null);
  const city = (body && body.city) || "lahti";
  if (!(await isAdmin(request, env, city))) return adminJson({ error: "forbidden" }, 403);
  if (!env.PUSH_KV) return adminJson({ error: "unconfigured" }, 503);
  const { rec, error } = buildAdminAlert(body, Math.floor(Date.now() / 1000));
  if (error) return adminJson({ error }, 400);
  const list = await readAdminAlerts(env, city);
  const id = body.id && String(body.id).slice(0, 40);
  if (id) {
    const i = list.findIndex(a => a.id === id);
    if (i >= 0) list[i] = { ...rec, id }; else list.push({ ...rec, id });
  } else {
    list.push({ ...rec, id: Date.now() + "-" + crypto.randomUUID().slice(0, 8) });
  }
  // siivoa yli 7 vrk sitten päättyneet
  const cutoff = Math.floor(Date.now() / 1000) - 7 * 24 * 3600;
  const cleaned = list.filter(a => !(a.endsAt && a.endsAt < cutoff));
  await env.PUSH_KV.put(ADMIN_ALERTS_KEY(city), JSON.stringify(cleaned));
  return adminJson({ ok: true, items: cleaned }, 200);
}

async function handleAdminAlertsDelete(request, env) {
  const body = await request.json().catch(() => null);
  const city = (body && body.city) || "lahti";
  if (!(await isAdmin(request, env, city))) return adminJson({ error: "forbidden" }, 403);
  if (!env.PUSH_KV) return adminJson({ error: "unconfigured" }, 503);
  const id = body && String(body.id || "");
  const list = (await readAdminAlerts(env, city)).filter(a => a.id !== id);
  await env.PUSH_KV.put(ADMIN_ALERTS_KEY(city), JSON.stringify(list));
  return adminJson({ ok: true, items: list }, 200);
}

/* ---------- Ylläpito: lippu- ja hintatiedot ---------- */

const ADMIN_FARES_KEY = city => "admin:fares:" + String(city || "lahti").toLowerCase().slice(0, 30);

// Kokoaa+validoi hintarakenteen samaan muotoon kuin client-CONFIG.fares, jotta
// julkinen viewFares voi renderöidä sen suoraan. Tuottaa AINA täyden rakenteen
// (puuttuvat kentät tyhjiksi), ettei sovellus kaadu vajaaseen dataan.
export function buildAdminFares(body) {
  if (!body || typeof body !== "object") return { error: "bad_request" };
  const s = (v, max = 12) => String(v == null ? "" : v).trim().slice(0, max);
  const grp = o => ({ adult: s(o && o.adult), child: s(o && o.child), reduced: s(o && o.reduced) });
  const sng = body.single || {};
  return {
    rec: {
      checked: s(body.checked, 40),
      url: s(body.url, 300),
      single: { cardApp: grp(sng.cardApp), contactless: s(sng.contactless), salespoint: grp(sng.salespoint) },
      season: Array.isArray(body.season)
        ? body.season.slice(0, 12).map(r => ({ d: s(r && r.d, 4), adult: s(r && r.adult), child: s(r && r.child), reduced: s(r && r.reduced) })).filter(r => r.d)
        : [],
      day: Array.isArray(body.day)
        ? body.day.slice(0, 12).map(r => ({ d: s(r && r.d, 4), adult: s(r && r.adult), child: s(r && r.child) })).filter(r => r.d)
        : [],
      capDay: s(body.capDay), capWeek: s(body.capWeek), cardFee: s(body.cardFee),
    },
  };
}

async function readAdminFares(env, city) {
  if (!env.PUSH_KV) return null;
  const raw = await env.PUSH_KV.get(ADMIN_FARES_KEY(city));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

async function handleAdminFaresGet(request, env, url) {
  if (!(await isAdmin(request, env, url.searchParams.get("city")))) return adminJson({ error: "forbidden" }, 403);
  return adminJson({ fares: await readAdminFares(env, url.searchParams.get("city")) }, 200);
}

async function handleAdminFaresSave(request, env) {
  const body = await request.json().catch(() => null);
  const city = (body && body.city) || "lahti";
  if (!(await isAdmin(request, env, city))) return adminJson({ error: "forbidden" }, 403);
  if (!env.PUSH_KV) return adminJson({ error: "unconfigured" }, 503);
  const { rec, error } = buildAdminFares(body);
  if (error) return adminJson({ error }, 400);
  await env.PUSH_KV.put(ADMIN_FARES_KEY(city), JSON.stringify(rec));
  return adminJson({ ok: true, fares: rec }, 200);
}

/* ---------- Ylläpito: saavutettavuusseloste (digipalvelulaki 306/2019) ----------
   Kun kaupunki ottaa palvelun viralliseen käyttöön, seloste on muutettava lain
   edellyttämään muotoon (julkaiseva organisaatio, vaatimustenmukaisuus, puutteet,
   palautekanava, valvontaviranomainen). Tämä editori tuottaa sen; julkaistu
   seloste korvaa sovelluksen oletustekstin. */

const ADMIN_A11Y_KEY = city => "admin:a11y:" + String(city || "lahti").toLowerCase().slice(0, 30);

export function buildAdminA11y(body) {
  if (!body || typeof body !== "object") return { error: "bad_request" };
  const s = (v, m = 200) => String(v == null ? "" : v).trim().slice(0, m);
  const status = ["full", "partial", "none"].includes(body && body.status) ? body.status : "partial";
  return {
    rec: {
      orgName: s(body.orgName, 120),
      date: s(body.date, 40),
      status,
      feedbackEmail: s(body.feedbackEmail, 160),
      feedbackUrl: s(body.feedbackUrl, 300),
      deficiencies: Array.isArray(body.deficiencies)
        ? body.deficiencies.map(x => s(x, 400)).filter(Boolean).slice(0, 30) : [],
      method: s(body.method, 600),
      // Kaksikielinen kunta (Inkoo): ruotsinkielinen seloste. Tyhjä = ruotsinkielinen näkymä käyttää suomea.
      orgNameSv: s(body.orgNameSv, 120),
      methodSv: s(body.methodSv, 600),
      deficienciesSv: Array.isArray(body.deficienciesSv)
        ? body.deficienciesSv.map(x => s(x, 400)).filter(Boolean).slice(0, 30) : [],
    },
  };
}

async function readAdminA11y(env, city) {
  if (!env.PUSH_KV) return null;
  const raw = await env.PUSH_KV.get(ADMIN_A11Y_KEY(city));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

async function handleAdminA11yGet(request, env, url) {
  if (!(await isAdmin(request, env, url.searchParams.get("city")))) return adminJson({ error: "forbidden" }, 403);
  return adminJson({ a11y: await readAdminA11y(env, url.searchParams.get("city")) }, 200);
}

async function handleAdminA11ySave(request, env) {
  const body = await request.json().catch(() => null);
  const city = (body && body.city) || "lahti";
  if (!(await isAdmin(request, env, city))) return adminJson({ error: "forbidden" }, 403);
  if (!env.PUSH_KV) return adminJson({ error: "unconfigured" }, 503);
  const { rec, error } = buildAdminA11y(body);
  if (error) return adminJson({ error }, 400);
  await env.PUSH_KV.put(ADMIN_A11Y_KEY(city), JSON.stringify(rec));
  return adminJson({ ok: true, a11y: rec }, 200);
}

/* ---------- Ylläpito: tietopankki (D6, 4.10.2026) ----------
   Kunnan omat vastauskortit palvelutiskille: kysymykset, joihin aikataulu ei vastaa (löytötavarat, kortin
   lataus ja palautus, lemmikit, polkupyörä, kutsuliikenne, palautteen ohjaus, liityntäpysäköinti).
   Kirjoitus: sama tunnistautuminen ja kuntarajaus kuin häiriötiedotteilla (isAdmin: pääsalasana, kunnan oma
   tunnus, Access tai työtilan Reittari.Yllapito-rooli, vain oma kunta), lisäksi rungon kokoraja ja nopeusraja.
   Luku: julkinen /kb sallituista Origineista. /published kertoo kentällä kb, että päätepiste on olemassa:
   vanhaa workeria vasten sovellus ei kutsu puuttuvaa reittiä (ei 405-virhettä konsoliin), ja tietopankki
   pysyy piilossa. Sisältö vanhenee ilman omistajaa, joten jokaisella kortilla on tarkistettu-päivä. */
const ADMIN_KB_KEY = city => "admin:kb:" + normAdminCity(city);
export const KB_LIMITS = Object.freeze({ cards: 100, title: 200, text: 2000, keywords: 20, keyword: 40, url: 300, body: 65536 });
// Nopeusrajat isolaatissa 10 min ikkunalla: ylläpidon kirjoitukset (tallennus, poisto, tarkistusmerkintä
// yhteensä) ja julkinen luku. Luku tapahtuu kerran tiskin avauksessa, joten raja katkaisee vain silmukan.
export const KB_RATE = Object.freeze({ adminIp: 120, adminAll: 600, readIp: 300, readAll: 3000 });
const KB_ID_RE = /^[A-Za-z0-9-]{1,40}$/;
const KB_URL_RE = /^https?:\/\/[^\s<>"']+$/i;

// Tämä päivä Suomen ajassa (YYYY-MM-DD): tarkistettu-päivä on kalenteripäivä, ei UTC-päivä.
export function kbToday(nowMs) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(nowMs ?? Date.now()));
}
function kbValidDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// Kokoaa ja validoi yhden kortin (puhdas, testattava). Suomenkielinen otsikko ja teksti ovat pakollisia,
// ruotsi ja englanti valinnaisia kuten häiriötiedotteessa. Liian pitkä teksti hylätään eikä katkaista:
// katkaistu vastaus voisi jättää asiakkaalle kerrottavasta olennaisen pois. Lähde vain http(s).
export function buildKbCard(body, nowSec, today) {
  if (!body || typeof body !== "object") return { error: "bad_request" };
  const L = KB_LIMITS;
  const s = k => String(body[k] == null ? "" : body[k]).trim();
  const title = s("title"), text = s("body");
  if (!title || !text) return { error: "bad_request" };
  const titleSv = s("titleSv"), bodySv = s("bodySv"), titleEn = s("titleEn"), bodyEn = s("bodyEn");
  if ([title, titleSv, titleEn].some(x => x.length > L.title) || [text, bodySv, bodyEn].some(x => x.length > L.text))
    return { error: "too_long" };
  if ((bodySv && !titleSv) || (bodyEn && !titleEn)) return { error: "translation_title" };
  const url = s("url");
  if (url && (url.length > L.url || !KB_URL_RE.test(url))) return { error: "bad_url" };
  const kwRaw = Array.isArray(body.keywords) ? body.keywords : s("keywords").split(",");
  const keywords = cleanList(kwRaw, L.keyword, L.keywords);
  const day = today || kbToday();
  let checked = s("checked");
  if (!checked) checked = day;
  else if (!kbValidDay(checked) || checked > day) return { error: "bad_date" };
  const ord = Number(body.order);
  const order = body.order !== "" && body.order != null && Number.isFinite(ord) ? Math.min(9999, Math.max(0, Math.round(ord))) : 0;
  return { rec: { title, body: text, titleSv, bodySv, titleEn, bodyEn, keywords, url, checked, order, updatedAt: nowSec } };
}

// Järjestys: ylläpidon järjestysnumero, sitten otsikko aakkosjärjestyksessä.
export function sortKb(list) {
  return (Array.isArray(list) ? list : []).slice()
    .sort((a, b) => ((a.order || 0) - (b.order || 0)) || String(a.title || "").localeCompare(String(b.title || ""), "fi"));
}
// Julkiseen lukuun vain kortin sisältö (ei muokkausaikaa).
export function kbPublicCard(c) {
  return { id: c.id, title: c.title, body: c.body, titleSv: c.titleSv || "", bodySv: c.bodySv || "",
    titleEn: c.titleEn || "", bodyEn: c.bodyEn || "", keywords: Array.isArray(c.keywords) ? c.keywords : [],
    url: c.url || "", checked: c.checked || "", order: c.order || 0 };
}

async function readKb(env, city) {
  if (!env.PUSH_KV) return [];
  const raw = await env.PUSH_KV.get(ADMIN_KB_KEY(city));
  if (!raw) return [];
  try {
    const a = JSON.parse(raw);
    return Array.isArray(a) ? a.filter(c => c && typeof c === "object" && c.id && c.title) : [];
  } catch (e) { return []; }
}

async function handleAdminKbGet(request, env, url) {
  if (!(await isAdmin(request, env, url.searchParams.get("city")))) return adminJson({ error: "forbidden" }, 403);
  return adminJson({ items: sortKb(await readKb(env, url.searchParams.get("city"))), limits: KB_LIMITS }, 200);
}

// Ylläpidon kirjoitusten yhteinen portti: kokoraja, tunnistautuminen kuntaan, KV ja nopeusraja.
// Palauttaa { res } (virhevastaus) tai { body, city }.
async function kbAdminGate(request, env) {
  const r = await readJsonLimited(request, KB_LIMITS.body);
  if (r.tooLarge) return { res: adminJson({ error: "too_large" }, 413) };
  const body = r.body;
  const city = (body && body.city) || "lahti";
  if (!(await isAdmin(request, env, city))) return { res: adminJson({ error: "forbidden" }, 403) };
  if (!env.PUSH_KV) return { res: adminJson({ error: "unconfigured" }, 503) };
  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (!isolateHit("w:kbadmin", ip, KB_RATE.adminIp, WRITE_WINDOW_MS) ||
      !isolateHit("w:kbadmin:all", "", KB_RATE.adminAll, WRITE_WINDOW_MS) ||
      !(await bindingAllows(env, "RL_WRITE", "kbadmin:" + ip)))
    return { res: adminJson({ error: "too_many" }, 429, { "Retry-After": "600" }) };
  return { body, city };
}

async function handleAdminKbSave(request, env) {
  const g = await kbAdminGate(request, env);
  if (g.res) return g.res;
  const { body, city } = g;
  const { rec, error } = buildKbCard(body, Math.floor(Date.now() / 1000), kbToday());
  if (error) return adminJson({ error }, 400);
  const list = await readKb(env, city);
  const id = KB_ID_RE.test(String(body.id || "")) ? String(body.id) : "";
  const i = id ? list.findIndex(c => c.id === id) : -1;
  let savedId = id;
  if (i >= 0) list[i] = { ...rec, id };
  else {
    if (list.length >= KB_LIMITS.cards) return adminJson({ error: "too_many_cards" }, 409);
    savedId = id || Date.now().toString(36) + "-" + crypto.randomUUID().slice(0, 8);
    list.push({ ...rec, id: savedId });
  }
  const items = sortKb(list);
  await env.PUSH_KV.put(ADMIN_KB_KEY(city), JSON.stringify(items));
  return adminJson({ ok: true, id: savedId, items }, 200);
}

async function handleAdminKbDelete(request, env) {
  const g = await kbAdminGate(request, env);
  if (g.res) return g.res;
  const id = String((g.body && g.body.id) || "");
  const list = await readKb(env, g.city);
  const items = list.filter(c => c.id !== id);
  // Tuntematon id ei kirjoita KV:hen (sama periaate kuin julkisilla reiteillä: kirjoitus vain tilan muuttuessa).
  if (items.length !== list.length) await env.PUSH_KV.put(ADMIN_KB_KEY(g.city), JSON.stringify(items));
  return adminJson({ ok: true, items: sortKb(items) }, 200);
}

// "Merkitse tarkistetuksi tänään": vain päivä muuttuu. Jo tänään tarkistettu ei kirjoita uudelleen.
async function handleAdminKbChecked(request, env) {
  const g = await kbAdminGate(request, env);
  if (g.res) return g.res;
  const id = String((g.body && g.body.id) || "");
  const list = await readKb(env, g.city);
  const c = list.find(x => x.id === id);
  if (!c) return adminJson({ error: "not_found" }, 404);
  const today = kbToday();
  if (c.checked !== today) {
    c.checked = today;
    c.updatedAt = Math.floor(Date.now() / 1000);
    await env.PUSH_KV.put(ADMIN_KB_KEY(g.city), JSON.stringify(list));
  }
  return adminJson({ ok: true, items: sortKb(list) }, 200);
}

// Julkinen luku sovellukselle (CORS, Origin-sallintalista kuten kirjoittavilla reiteillä).
async function handleKbPublic(request, url, env, origin) {
  if (!isAllowedOrigin(origin)) return jsonResponse({ error: "forbidden_origin" }, 403, origin);
  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (!isolateHit("r:kb", ip, KB_RATE.readIp, WRITE_WINDOW_MS) || !isolateHit("r:kb:all", "", KB_RATE.readAll, WRITE_WINDOW_MS))
    return tooMany(origin, 600);
  const items = sortKb(await readKb(env, url.searchParams.get("city"))).map(kbPublicCard);
  const headers = new Headers(corsHeaders(origin));
  headers.set("Content-Type", "application/json");
  headers.set("Cache-Control", "public, max-age=60");
  return new Response(JSON.stringify({ items }), { status: 200, headers });
}

// Julkinen (CORS): voimassa olevat tiedotteet + julkaistut hinnat + saavutettavuusseloste.
// kb: true = tämä worker tarjoaa tietopankin (/kb). Kenttä on vakio eikä lue KV:tä, joten jokaisen
// sovelluksen avauksen /published-kutsu ei kasva; kortit haetaan vasta palvelutiskillä.
async function handlePublished(url, env, origin) {
  const city = url.searchParams.get("city");
  const list = await readAdminAlerts(env, city);
  const items = currentAdminAlerts(list, Math.floor(Date.now() / 1000));
  const fares = await readAdminFares(env, city);
  const a11y = await readAdminA11y(env, city);
  const headers = new Headers(corsHeaders(origin));
  headers.set("Content-Type", "application/json");
  headers.set("Cache-Control", "public, max-age=60");
  return new Response(JSON.stringify({ alerts: items, fares, a11y, kb: true }), { status: 200, headers });
}

/* ---------- Käyttöanalytiikka (#2): Cloudflare Analytics Engine ----------
   Anonyymi, kevyt tapahtumaseuranta: ei käyttäjätunnuksia, ei evästeitä, ei
   IP-tallennusta → ei vaadi evästesuostumusta. Kirjoitus Analytics Engineen
   (ei kuormita KV:tä). Dashboard lukee aggregaatit CF:n SQL-rajapinnasta
   (vaatii CF_ACCOUNT_ID + CF_API_TOKEN; ilman niitä dashboard ilmoittaa
   "ei konfiguroitu" eikä kaada mitään). */

const TRACK_TYPES = new Set(["view", "line", "stop", "search_fail"]);
// Sovelluksen näkymät (index.html route(): parts[0]). Tuntematon näkymä kirjataan "muu"-arvona eikä
// vapaana tekstinä, jotta tilastoihin ei voi kirjoittaa mielivaltaisia rivejä (R-07). Uusi näkymä
// lisätään tähän: write-guard.test.js vertaa listaa index.html:n reitittimeen.
export const TRACK_VIEWS = new Set(["home", "asetukset", "sahkoposti", "palvelutiski", "saavutettavuus",
  "tietosuoja", "kayttoehdot", "tilanne", "uusintapainatus", "tulosta", "tulosteet", "reitti", "linja",
  "linjakartta", "monitori", "kartta", "linjasto", "laiturit", "poikkeukset", "palaute", "liput", "junat",
  "pysakki", "kaupunki", "laatu"]);
const TRACK_ID_RE = /^[A-Za-z0-9_.:+~()-]{1,80}$/;   // linjan tai pysäkin GTFS-tunnus ilman feed-etuliitettä

// Validoi+siistii yhden tapahtuman (puhdas, testattava). Arvo katkaistaan, eikä
// mitään henkilötietoa talleteta. Tuntematon tyyppi tai kaupunki → null (ei kirjoiteta).
// Hakuteksti (search_fail) muutetaan searchSignalilla: henkilön tunnistavat tekstit korvataan luokalla.
export function buildTrackEvent(body) {
  const type = body && String(body.type || "");
  if (!TRACK_TYPES.has(type)) return null;
  const rawCity = body && body.city != null && String(body.city) !== "" ? body.city : "lahti";
  const city = resolveCity(rawCity);
  if (!city) return null;
  let value = String((body && body.value) || "").trim().slice(0, 80);
  if (type === "view") value = TRACK_VIEWS.has(value) ? value : "muu";
  else if (type === "line" || type === "stop") { if (!TRACK_ID_RE.test(value)) return null; }
  else {
    value = searchSignal(String((body && body.value) || ""));
    if (!value) return null;
  }
  return { type, value, city };
}

// Tuloksettoman haun teksti analytiikkaan (sama sääntö kuin index.html:n searchSignal): vapaata tekstiä
// ei tallenneta, jos siitä voi tunnistaa henkilön. Teksti säilyy vain jos se on enintään 40 merkkiä eikä
// sisällä @-merkkiä eikä numeroa (poikkeus: pelkkä linjatunnus); muuten luokka.
export function searchSignal(q) {
  const s = String(q == null ? "" : q).trim().toLowerCase().replace(/\s+/g, " ");
  if (!s) return "";
  if (/^[0-9]{1,3}[a-zåäö]?$/.test(s)) return s;
  if (s.includes("@")) return "[sposti]";
  if (/[0-9]/.test(s)) return "[numero]";
  if (s.length > 40) return "[pitka]";
  return s;
}

// Kaksoislaskennan ja tulvan esto ilman henkilötietoja ja ilman KV:tä (R-07): sama tapahtuma samalta
// asiakkaalta 30 s sisällä lasketaan kerran, ja yksi asiakas voi kirjata enintään TRACK_IP_MAX
// tapahtumaa / 10 min / isolaatti. Asiakas tunnistetaan vain isolaatin muistissa IP:n suolatulla
// tiivisteellä (suola arvotaan isolaattikohtaisesti, ei tallenneta mihinkään).
export const TRACK_DEDUP_MS = 30 * 1000;
export const TRACK_IP_MAX = 120;
export const TRACK_ALL_MAX = 6000;
const TRACK_WINDOW_MS = 10 * 60 * 1000;
const trackSeen = new Map();   // asiakas|tyyppi|kaupunki|arvo -> aika
let trackSalt = "";
function fnv1a(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
export function trackClientKey(ip) {
  if (!trackSalt) trackSalt = crypto.randomUUID();   // ei globaalissa scopessa: Workers kieltää satunnaisuuden siellä
  return fnv1a(trackSalt + "|" + String(ip || ""));
}
export function trackAccept(clientKey, ev, nowMs) {
  const now = nowMs ?? Date.now();
  const dk = clientKey + "|" + ev.type + "|" + ev.city + "|" + ev.value;
  const prev = trackSeen.get(dk);
  if (prev !== undefined && now - prev < TRACK_DEDUP_MS) return false;
  if (!isolateHit("track", clientKey, TRACK_IP_MAX, TRACK_WINDOW_MS, now) ||
      !isolateHit("track:all", "", TRACK_ALL_MAX, TRACK_WINDOW_MS, now)) return false;
  if (trackSeen.size > 20000) {
    for (const [k, t] of trackSeen) if (now - t >= TRACK_DEDUP_MS) trackSeen.delete(k);
    if (trackSeen.size > 20000) trackSeen.clear();
  }
  trackSeen.set(dk, now);
  return true;
}

// Vain kuntalaisliikenne kirjataan: suodatetaan botit (UA) ja ei-tuotanto-liikenne (origin/referer).
// Tämä poistaa hakukonebotit + smoke-/kehitysajot (localhost), jotka inflatoivat laskureita.
const PROD_ORIGINS = ["https://veikkoville.github.io", "https://demo.reittari.fi"];
const BOT_UA_RE = /bot|crawl|spider|slurp|googlebot|bingbot|baiduspider|yandex|duckduckbot|headless|phantomjs|puppeteer|playwright|curl\/|wget|python-requests|python-urllib|scrapy|facebookexternalhit|go-http-client|java\/|libwww|httpunit/i;
export function isAnalyticsClient(ua, origin, referer) {
  ua = String(ua || ""); origin = String(origin || ""); referer = String(referer || "");
  if (!ua || BOT_UA_RE.test(ua)) return false;                       // botti/työkalu/tyhjä UA → ei kirjata
  const prod = o => PROD_ORIGINS.some(p => o === p || o.startsWith(p + "/"));
  return prod(origin) || prod(referer);                             // vain tuotanto-origin (ei localhost/dev)
}

export const TRACK_MAX_BYTES = 2048;

function handleTrack(request, env, origin) {
  // fire-and-forget: ei koskaan virhettä clientille (sendBeacon ei lue vastausta)
  return readJsonLimited(request, TRACK_MAX_BYTES).then(({ body }) => {
    const ev = body ? buildTrackEvent(body) : null;
    const ua = request.headers.get("User-Agent") || "";
    const referer = request.headers.get("Referer") || "";
    if (ev && env.AE && isAnalyticsClient(ua, origin, referer) &&
        trackAccept(trackClientKey(request.headers.get("CF-Connecting-IP")), ev)) {
      try {
        env.AE.writeDataPoint({ indexes: [ev.type], blobs: [ev.type, ev.value, ev.city], doubles: [1] });
      } catch (e) { /* ohita */ }
    }
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }).catch(() => new Response(null, { status: 204, headers: corsHeaders(origin) }));
}

// SQL aggregaattikysely 30 vrk ajalta, ryhmiteltynä tyyppi+arvo. AE altistaa
// blobit nimillä blob1.. (blob1=tyyppi, blob2=arvo, blob3=kaupunki).
export function buildStatsSql(city, dataset, days) {
  const c = String(city || "lahti").toLowerCase().replace(/[^a-z0-9]/g, "") || "lahti";
  const d = Math.min(90, Math.max(1, parseInt(days, 10) || 30));
  return `SELECT blob1 AS type, blob2 AS value, sum(_sample_interval) AS n
    FROM ${dataset}
    WHERE timestamp > NOW() - INTERVAL '${d}' DAY AND blob3 = '${c}'
    GROUP BY type, value ORDER BY n DESC LIMIT 500`;
}

// Tuloksettomat haut edelliseltä jaksolta (d..2d vuorokautta sitten), vertailua varten.
export function buildPrevFailedSql(city, dataset, days) {
  const c = String(city || "lahti").toLowerCase().replace(/[^a-z0-9]/g, "") || "lahti";
  const d = Math.min(90, Math.max(1, parseInt(days, 10) || 30));
  return `SELECT blob2 AS value, sum(_sample_interval) AS n
    FROM ${dataset}
    WHERE timestamp > NOW() - INTERVAL '${2 * d}' DAY AND timestamp <= NOW() - INTERVAL '${d}' DAY
      AND blob3 = '${c}' AND blob1 = 'search_fail'
    GROUP BY value ORDER BY n DESC LIMIT 500`;
}

// Top-lista: nykyisen jakson 20 yleisintä tuloksetonta hakua ja sama arvo edelliseltä jaksolta (prev).
export function buildFailedTop(current, prevRows, limit = 20) {
  const prev = new Map((prevRows || []).map(x => [x.value, Number(x.n) || 0]));
  return current.slice(0, limit).map(x => ({ value: x.value, n: x.n, prev: prev.get(x.value) || 0 }));
}

async function aeQuery(env, sql) {
  if (!env.CF_ACCOUNT_ID || !env.CF_API_TOKEN) return { error: "unconfigured" };
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/analytics_engine/sql`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.CF_API_TOKEN}` },
    body: sql,
  });
  if (!res.ok) return { error: "query_failed", status: res.status };
  const json = await res.json().catch(() => null);
  return { rows: (json && json.data) || [] };
}

// Kaupunki → GTFS-feedin nimi (Waltti-feedit ovat isolla alkukirjaimella: Lahti, Vaasa, Kuopio…).
function cityToFeed(city) {
  const c = String(city || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return c ? c.charAt(0).toUpperCase() + c.slice(1) : "";
}

async function gqlQuery(env, query, variables) {
  const res = await fetch(ROUTING_UPSTREAM, {
    method: "POST",
    headers: { "Content-Type": "application/json", "digitransit-subscription-key": env.DIGITRANSIT_KEY },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error("gql " + res.status);
  const j = await res.json();
  return j && j.data;
}

// Resolvoi näyttöä varten: linja-id → shortName, pysäkki-id → nimi (Digitransit GTFS, näyttöhetkellä
// → kattaa myös vanhan datan, ei muuta keräystä). Mutatoi rivit lisäämällä .name; epäonnistuminen
// EI kaada (jää null → admin näyttää id:n siistinä fallbackina).
async function resolveAnalyticsNames(env, feed, lines, stops) {
  if (!feed || !env.DIGITRANSIT_KEY) return;
  try {
    const d = await gqlQuery(env, `query ($f: [String!]) { routes(feeds: $f) { gtfsId shortName } }`, { f: [feed] });
    const m = new Map();
    for (const r of (d?.routes || [])) { const id = (r.gtfsId || "").split(":")[1]; if (id && r.shortName) m.set(id, r.shortName); }
    for (const row of lines) { const nm = m.get(String(row.value)); if (nm) row.name = nm; }
  } catch (e) { /* fallback: id näytetään */ }
  try {
    const ids = stops.slice(0, 10).map(s => feed + ":" + s.value);
    if (ids.length) {
      const d = await gqlQuery(env, `query ($ids: [String]) { stops(ids: $ids) { gtfsId name } }`, { ids });
      const m = new Map();
      for (const s of (d?.stops || [])) { if (s && s.gtfsId) m.set(s.gtfsId.split(":")[1], s.name); }
      for (const row of stops) { const nm = m.get(String(row.value)); if (nm) row.name = nm; }
    }
  } catch (e) { /* fallback: id näytetään */ }
}

async function handleAdminStats(request, env, url) {
  const city = url.searchParams.get("city") || "lahti";
  if (!(await isAdmin(request, env, city))) return adminJson({ error: "forbidden" }, 403);
  const dataset = env.AE_DATASET || "lsl_events";
  const days = url.searchParams.get("days") || "30";
  const r = await aeQuery(env, buildStatsSql(city, dataset, days));
  if (r.error) return adminJson({ error: r.error }, 200); // dashboard näyttää "ei konfiguroitu"
  const num = v => Number(v) || 0;
  const byType = t => r.rows.filter(x => x.type === t).map(x => ({ value: x.value, n: num(x.n) }));
  const views = byType("view");
  const lines = byType("line");
  const stops = byType("stop");
  await resolveAnalyticsNames(env, cityToFeed(city), lines, stops);  // id → ystävällinen nimi
  // Vertailujakso: virhe ei kaada tilastoja (prev jää 0 ja prevOk false).
  const rp = await aeQuery(env, buildPrevFailedSql(city, dataset, days)).catch(() => ({ error: "x" }));
  const failedSearches = buildFailedTop(byType("search_fail"), rp.error ? [] : rp.rows.map(x => ({ value: x.value, n: num(x.n) })));
  return adminJson({
    days: Math.min(90, Math.max(1, parseInt(days, 10) || 30)),
    prevOk: !rp.error,
    totalViews: views.reduce((s, x) => s + x.n, 0),
    views,
    lines,
    stops,
    failedSearches,
  }, 200);
}

/* ---------- Push: tilausten hallinta (D1, EU) ---------- */

// Push-kohteen (PushSubscription.toJSON) siivous: vain https-endpoint ja base64url-avaimet, pituusrajat.
// Tallennetaan vain sendPushin tarvitsemat kentät. Palauttaa { endpoint, keys } tai null.
export const PUSH_ENDPOINT_MAX = 1024;
const B64URL_RE = /^[A-Za-z0-9_-]+={0,2}$/;
export function cleanPushTarget(sub) {
  const endpoint = sub && typeof sub.endpoint === "string" ? sub.endpoint : "";
  if (!endpoint || endpoint.length > PUSH_ENDPOINT_MAX || !endpoint.startsWith("https://")) return null;
  try { new URL(endpoint); } catch (e) { return null; }
  const k = (sub && sub.keys) || {};
  const p256dh = typeof k.p256dh === "string" ? k.p256dh : "";
  const auth = typeof k.auth === "string" ? k.auth : "";
  if (!B64URL_RE.test(p256dh) || p256dh.length > 200 || !B64URL_RE.test(auth) || auth.length > 100) return null;
  return { endpoint, keys: { p256dh, auth } };
}

// Häiriötilauksen kokoaminen (puhdas, testattava). Kaupunki on pakollinen tunnettu kaupunki (sovellus
// lähettää CONFIG.cityn); puuttuessa se päätellään tunnetusta feedistä. Feed johdetaan aina
// kaupungista (R-08), selaimen feed-arvoa ei tallenneta. Linjalistat katkaistaan, ei hylätä.
export const PUSH_MAX_ROUTES = 100;
export function buildPushSubscription(body, nowMs) {
  const target = cleanPushTarget(body && body.subscription);
  if (!target) return { error: "bad_request" };
  const city = resolveCity(body.city) || (body.city == null || body.city === "" ? cityByFeed(body.feed) : null);
  if (!city) return { error: "bad_city" };
  return {
    rec: {
      ...target,
      routes: cleanList(body.routes, 12, PUSH_MAX_ROUTES, true),
      gtfsRoutes: cleanList(body.gtfsRoutes, 80, PUSH_MAX_ROUTES, false),
      feed: CITY_FEEDS[city],
      city,
      lang: ["fi", "en", "sv"].includes(body.lang) ? body.lang : "fi",
      ts: nowMs,
    },
  };
}
const pushSubSig = o => JSON.stringify([o.endpoint, o.keys && o.keys.p256dh, o.keys && o.keys.auth,
  o.routes, o.gtfsRoutes, o.feed, o.city, o.lang]);

async function handleSubscribe(request, env, origin) {
  const gate = await writeGate(request, env, origin, "push");
  if (gate) return gate;
  if (!env.PERSONAL_KV) return jsonResponse({ error: "push_unconfigured" }, 503, origin);
  const { body, tooLarge: big } = await readJsonLimited(request, WRITE_LIMITS.push.body);
  if (big) return tooLarge(origin);
  const { rec, error } = buildPushSubscription(body, Date.now());
  if (error) return jsonResponse({ error }, 400, origin);
  const key = "sub:" + await sha256hex(rec.endpoint);
  // Sovellus synkronoi tilauksen jokaisella avauksella: muuttumaton tilaus = 0 KV-kirjoitusta (R-01).
  let prev = null;
  try { const raw = await env.PERSONAL_KV.get(key); prev = raw ? JSON.parse(raw) : null; } catch (e) { prev = null; }
  if (prev && pushSubSig(prev) === pushSubSig(rec)) return jsonResponse({ ok: true, unchanged: true }, 200, origin);
  await env.PERSONAL_KV.put(key, JSON.stringify(rec));
  return jsonResponse({ ok: true }, 200, origin);
}

async function handleUnsubscribe(request, env, origin) {
  const gate = await writeGate(request, env, origin, "unsub");
  if (gate) return gate;
  const { body, tooLarge: big } = await readJsonLimited(request, WRITE_LIMITS.unsub.body);
  if (big) return tooLarge(origin);
  const endpoint = body && typeof body.endpoint === "string" ? body.endpoint : "";
  if (!endpoint || endpoint.length > PUSH_ENDPOINT_MAX) return jsonResponse({ error: "bad_request" }, 400, origin);
  if (env.PERSONAL_KV) {
    // Poisto vain jos tilaus on olemassa: tuntematon endpoint maksaa lukuoperaation, ei poisto-operaatiota.
    const key = "sub:" + await sha256hex(endpoint);
    if ((await env.PERSONAL_KV.get(key)) !== null) await env.PERSONAL_KV.delete(key);
  }
  return jsonResponse({ ok: true }, 200, origin);
}

// Kaikki odottavat lähtömuistutukset säilytetään YHDESSÄ KV-avaimessa
// ("rem:pending", muotoa { [id]: rec }). Näin minuutticron tarkistaa ne yhdellä
// get-kutsulla EIKÄ kalliilla list-operaatiolla — KV:n ilmaiskiintiö on vain
// 1000 list-operaatiota/vrk, ja minuutticron yksin söi sen (1440/vrk).
async function readPending(env) {
  const raw = await env.PERSONAL_KV.get("rem:pending");
  if (!raw) return {};
  try { const o = JSON.parse(raw); return o && typeof o === "object" ? o : {}; }
  catch (e) { return {}; }
}

async function writePending(env, pending) {
  const ids = Object.keys(pending);
  if (!ids.length) { await env.PERSONAL_KV.delete("rem:pending"); return; }
  // TTL-varmuus: säilytä kunnes myöhäisin muistutus + 2 h on ohi, vaikka cron jäisi väliin.
  let maxFire = 0;
  for (const id of ids) maxFire = Math.max(maxFire, Number(pending[id].fireAt) || 0);
  const ttl = Math.max(60, Math.floor(maxFire + 7200 - Date.now() / 1000));
  await env.PERSONAL_KV.put("rem:pending", JSON.stringify(pending), { expirationTtl: ttl });
}

// Lähtömuistutuksen rajat (R-01): sovellus ajastaa muistutuksen tämän päivän seuraavalle lähdölle
// (liikennöintipäivä voi jatkua yli puolenyön), joten 36 h riittää. Myöhästynyt muistutus hyväksytään
// 30 min verran kuten runReminderCheck lähettää. Yksi blobi (rem:pending) luetaan joka minuutti, joten
// sen koko pidetään pienenä: kokonaiskatto ja katto per push-endpoint.
export const REMINDER_MAX_AHEAD_S = 36 * 3600;
export const REMINDER_MAX_LATE_S = 1800;
export const REMINDER_MAX_PENDING = 200;
export const REMINDER_MAX_PER_ENDPOINT = 5;

export function buildReminder(body, nowSec) {
  const target = cleanPushTarget(body && body.subscription);
  const fireAt = Number(body && body.fireAt);
  if (!target || !Number.isFinite(fireAt)) return { error: "bad_request" };
  if (fireAt < nowSec - REMINDER_MAX_LATE_S || fireAt > nowSec + REMINDER_MAX_AHEAD_S) return { error: "bad_fire_at" };
  const url = typeof body.url === "string" && /^\.\/[A-Za-z0-9_\-./?=&#%]{0,200}$/.test(body.url) ? body.url : "./";
  return {
    rec: {
      ...target, fireAt,
      title: String((body.title || "Lähtömuistutus")).slice(0, 80),
      body: String((body.body || "")).slice(0, 180),
      tag: String(body.tag || "").slice(0, 80),
      url,
    },
  };
}

// Lähtömuistutus: tallenna kertaluonteinen push joka lähetetään fireAt-hetkellä.
async function handleReminder(request, env, origin) {
  const gate = await writeGate(request, env, origin, "reminder");
  if (gate) return gate;
  if (!env.PERSONAL_KV) return jsonResponse({ error: "push_unconfigured" }, 503, origin);
  const { body, tooLarge: big } = await readJsonLimited(request, WRITE_LIMITS.reminder.body);
  if (big) return tooLarge(origin);
  const { rec, error } = buildReminder(body, Date.now() / 1000);
  if (error) return jsonResponse({ error }, 400, origin);
  const pending = await readPending(env);
  const mine = Object.entries(pending).filter(([, r]) => r && r.endpoint === rec.endpoint);
  // Sama muistutus kahdesti (tuplaklikkaus) = yksi muistutus, ei uutta kirjoitusta.
  const dup = rec.tag && mine.find(([, r]) => r.tag === rec.tag);
  if (dup) return jsonResponse({ ok: true, id: dup[0], duplicate: true }, 200, origin);
  if (mine.length >= REMINDER_MAX_PER_ENDPOINT || Object.keys(pending).length >= REMINDER_MAX_PENDING)
    return tooMany(origin, 600);
  const id = crypto.randomUUID();
  if (!rec.tag) rec.tag = "rem-" + id;
  pending[id] = rec;
  await writePending(env, pending);
  return jsonResponse({ ok: true, id }, 200, origin);
}

// Ajetaan minuutin cronista: lähetä erääntyneet muistutukset, poista lähetetyt.
// Lukee odottavat muistutukset yhdellä get-kutsulla (ei list-operaatiota).
export async function runReminderCheck(env, nowMs) {
  if (!env.PERSONAL_KV || !env.VAPID_PRIVATE_JWK) return;
  const now = (nowMs ?? Date.now()) / 1000;
  const pending = await readPending(env);
  const ids = Object.keys(pending);
  if (!ids.length) return; // tyhjä → ei kirjoituksia, ei list-operaatiota
  let changed = false;
  for (const id of ids) {
    const r = pending[id];
    if (!r || now >= r.fireAt) {
      if (r && now >= r.fireAt && now <= r.fireAt + 1800) { // ei lähetetä yli 30 min myöhässä
        const payload = JSON.stringify({ title: r.title, body: r.body, tag: r.tag, url: r.url || "./" });
        try { await sendPush(r, payload, env); } catch (e) { /* ohita */ }
      }
      delete pending[id];
      changed = true;
    }
  }
  if (changed) await writePending(env, pending);
}

/* ---------- Häiriöiden haku ja täsmäytys (cron) ---------- */

const ALERTS_QUERY = `query ($feeds: [String!]) {
  alerts(feeds: $feeds) {
    alertHeaderText alertDescriptionText alertSeverityLevel alertUrl
    effectiveStartDate effectiveEndDate route { gtfsId } stop { gtfsId }
  }
}`;

async function fetchAlerts(feed, env) {
  const res = await fetch(ROUTING_UPSTREAM, {
    method: "POST",
    headers: { "Content-Type": "application/json", "digitransit-subscription-key": env.DIGITRANSIT_KEY },
    body: JSON.stringify({ query: ALERTS_QUERY, variables: { feeds: [feed] } }),
  });
  const data = await res.json();
  const now = Date.now() / 1000;
  return (data.data?.alerts || []).filter(a =>
    !(a.effectiveStartDate && a.effectiveStartDate > now) &&
    !(a.effectiveEndDate && a.effectiveEndDate < now));
}

// Feed → CMS-lähde (lsl.fi häiriötiedotteet) taustapushia varten. Sama lähde
// kuin client-CONFIG.cmsAlerts, mutta workerin cron tarvitsee oman mappauksen.
const CMS_SOURCES = { Lahti: { host: "www.lsl.fi", cat: 4 } };

// Hakee CMS-häiriötiedotteet alert-muodossa pushin täsmäytystä varten. Käyttää
// content.rendered-tekstiä (otsikko ei aina sisällä linjanumeroita, runko sisältää),
// jotta lineTokensFromText osuu seurattuihin linjoihin. Tuoreet, "Tilanne ohi" pois.
async function fetchCmsAlertsForPush(feed) {
  const src = CMS_SOURCES[feed];
  if (!src) return [];
  const api = `https://${src.host}/wp-json/wp/v2/posts?categories=${src.cat}&per_page=12` +
    `&_fields=date,title,link,content`;
  const res = await fetch(api, { headers: { Accept: "application/json" } });
  if (!res.ok) return [];
  const posts = await res.json();
  const now = Date.now();
  const maxAge = 45 * 24 * 3600 * 1000;
  const out = [];
  for (const p of (Array.isArray(posts) ? posts : [])) {
    const title = htmlToText(p.title && p.title.rendered);
    if (!title || /^\s*tilanne ohi/i.test(title)) continue;
    const ts = Date.parse(p.date || "");
    if (Number.isFinite(ts) && now - ts > maxAge) continue;
    out.push({
      alertHeaderText: title,
      alertDescriptionText: htmlToText(p.content && p.content.rendered).slice(0, 1500),
      alertUrl: p.link || "",
      effectiveStartDate: Number.isFinite(ts) ? Math.floor(ts / 1000) : 0,
      _cms: true,
    });
  }
  return out;
}

// LSL ei kiinnitä tiedotteita linjaobjekteihin, joten linjat poimitaan myös
// tiedotetekstin maininnoista: "linjoja 3, 6, 8(K)" -> 3, 6, 8, 8K
// (sama logiikka kuin index.html:n lineTokensFromText)
export function lineTokensFromText(text) {
  const out = new Set();
  // BUGIKORJAUS (alert-line-matching): poista paivamaara-/kellonaika-/vuosikuviot ENNEN poimintaa.
  // Linja-kaappaus on i-lipun takia ahne (nielaisee lauseen loppuun), joten "1.6." / "29.6.-31.7.2026"
  // / "9:40" tuottaisivat virheellisia linjatokeneita (esim. 1 ja 6). Linjasuffiksit (10K, 11B) sailyvat.
  const cleaned = String(text || "")
    .replace(/\d{1,2}[.:]\d{2}\b/g, " ")                // kellonaika 9:40 / 9.40
    .replace(/\d{1,2}\.\d{1,2}\.(?:\d{2,4})?/g, " ")    // paivamaara 1.6. / 29.6.2026 / 31.7.
    .replace(/\b\d{4}\b/g, " ");                        // irrallinen vuosiluku 2026
  for (const seg of cleaned.matchAll(/linj\w*\s+([0-9][0-9A-ZÅÄÖ()\s,.ja-]*)/gi)) {
    // suffiksikirjain (10K) sidotaan SUORAAN numeroon -> ei napata seuraavan ISON sanan
    // alkukirjainta ("31 Hollola" -> 31, ei 31H). Sulkusuffiksi (10(K)) kasitellaan erikseen.
    for (const tok of seg[1].matchAll(/(\d+)([A-ZÅÄÖ]?)\s*(?:\(([A-ZÅÄÖ,\s]+)\))?/g)) {
      out.add(tok[1]);
      if (tok[2]) out.add(tok[1] + tok[2]);
      if (tok[3]) for (const l of tok[3].split(/[,\s]+/)) if (l) out.add(tok[1] + l);
    }
  }
  return out;
}

// Tiedotteen voimassaolon VIIMEINEN päivä otsikosta + rungosta → "YYYY-MM-DD".
// Vain selvät loppuvihjeet: päivämääräväli (D1.[M1.]-D2.M2.[YYYY]), "päättyy …",
// "… asti|saakka|mennessä". Useammasta otetaan MYÖHÄISIN. Paljaita tai "alkaen"-
// päiviä EI pidetä loppuna (→ null, client säilyttää nykyisen 45 pv -käytöksen).
// Vuosi päätellään JULKAISUPÄIVÄSTÄ (deterministinen → reunacache pysyy ehjänä),
// ei kellosta. Inklusiivinen: validUntil = viimeinen voimassaolopäivä.
export function parseValidUntil(text, publishISO) {
  if (!text) return null;
  const t = String(text).replace(/[–—−]/g, "-");   // – — − → -
  const ts = Date.parse(publishISO || "");
  let anchor = null;
  if (Number.isFinite(ts)) {
    const d = new Date(ts);
    anchor = { y: d.getUTCFullYear(), ms: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) };
  }
  const cands = [];
  const add = (d, mo, y) => {
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return;
    let year = y;
    if (!year) {
      if (!anchor) return;                                          // ei vuotta eikä ankkuria → ei arvata
      year = anchor.y;
      if (Date.UTC(year, mo - 1, d) < anchor.ms - 31 * 86400000) year += 1;   // pvm ennen julkaisua → seuraava vuosi
    }
    const dt = new Date(Date.UTC(year, mo - 1, d));
    if (dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d)       // hylkää epäpäivät (esim. 31.2.)
      cands.push(dt.toISOString().slice(0, 10));
  };
  // 1) väli D1.[M1.]-D2.M2.[YYYY] → loppu = jälkimmäinen pvm
  for (const m of t.matchAll(/(\d{1,2})\.(?:\d{1,2}\.)?\s*-\s*(\d{1,2})\.(\d{1,2})\.(\d{4})?/g))
    add(+m[2], +m[3], m[4] ? +m[4] : null);
  // 2) "päättyy … DD.MM.[YYYY]" (viikonpäivä-etuliite sallitaan välissä)
  for (const m of t.matchAll(/p[äa][äa]tty[^0-9]{0,20}(\d{1,2})\.(\d{1,2})\.(\d{4})?/gi))
    add(+m[1], +m[2], m[3] ? +m[3] : null);
  // 3) "DD.MM.[YYYY] asti|saakka|mennessä"
  for (const m of t.matchAll(/(\d{1,2})\.(\d{1,2})\.(\d{4})?\s*(?:asti|saakka|menness[äa])/gi))
    add(+m[1], +m[2], m[3] ? +m[3] : null);
  if (!cands.length) return null;
  cands.sort();                       // YYYY-MM-DD: leksikografinen = kronologinen
  return cands[cands.length - 1];     // myöhäisin loppu
}

// CMS-tiedotteen runko voi muuttua (modified) → avainnetaan pysyvästi URL:lla,
// ettei pieni editointi laukaise uusintailmoitusta. GTFS-RT: sisältöavain.
const alertKey = a =>
  a._cms && a.alertUrl
    ? "cms:" + a.alertUrl
    : (a.alertHeaderText || "") + "|" + (a.alertDescriptionText || "") + "|" + (a.effectiveStartDate || "");

export function alertAffects(a, sub) {
  if (a.route && sub.gtfsRoutes.includes(a.route.gtfsId)) return true;
  const tokens = lineTokensFromText((a.alertHeaderText || "") + " " + (a.alertDescriptionText || ""));
  return sub.routes.some(sn => tokens.has(sn));
}

async function loadSubscriptions(env) {
  const subs = [];
  let cursor;
  do {
    const list = await env.PERSONAL_KV.list({ prefix: "sub:", cursor });
    for (const k of list.keys) {
      const v = await env.PERSONAL_KV.get(k.name);
      if (v) { try { subs.push({ kvKey: k.name, ...JSON.parse(v) }); } catch (e) { /* ohita */ } }
    }
    cursor = list.list_complete ? null : list.cursor;
  } while (cursor);
  return subs;
}

// Ajetaan cronista: hae häiriöt, vertaa nähtyihin ja lähetä push uusista
// suosikkilinjoja seuraaville tilaajille.
export async function runPushCheck(env) {
  // Alert-haku vaatii DIGITRANSIT_KEYn; web-push vaatii lisäksi VAPIDin, mutta
  // sähköpostikanava toimii myös ilman VAPIDia (vain RESEND_API_KEY + EMAIL_FROM).
  if (!env.PUSH_KV || !env.PERSONAL_KV || !env.DIGITRANSIT_KEY) return;
  const pushReady = !!env.VAPID_PRIVATE_JWK;
  const subs = pushReady ? await loadSubscriptions(env) : [];

  // Sähköpostitilausten kaupunki→feed-rekisteri: yksi get-kutsu, EI list-operaatiota
  // (KV:n ilmaisraja 1000 list/vrk säilyy). Kertoo mitkä feedit tarkistetaan, vaikka
  // ko. feedillä ei olisi yhtään web-push-tilaajaa.
  let reg = {};
  try { reg = JSON.parse((await env.PERSONAL_KV.get(EMAIL_REG_KEY)) || "{}"); } catch (e) { /* tyhjä */ }
  // R-08: tunnetun kaupungin feed johdetaan CITY_FEEDSistä eikä rekisterin arvosta, jonka tilaaja
  // saattoi ennen 3.10.2026 vaihtaa. Vanha kaupunkiavain (esim. ennen ääkkösten purkua tallennettu)
  // kelpaa vain jos sen feed on jonkin tunnetun kaupungin feed. Feed -> kaupungit (voi olla useita).
  const feedCities = new Map();
  for (const [city, f] of Object.entries(reg)) {
    const known = resolveCity(city);
    const feed = known === city ? CITY_FEEDS[known] : (KNOWN_FEEDS.has(f) ? f : "");
    if (!feed) continue;
    if (!feedCities.has(feed)) feedCities.set(feed, new Set());
    feedCities.get(feed).add(city);
  }

  // Tuntematon feed (vanha tilaus mielivaltaisella arvolla) ohitetaan: se kuluttaisi Digitransit-kutsun
  // joka ajossa eikä koske yhtään kaupunkia.
  const feeds = [...new Set([
    ...subs.map(s => s.feed).filter(f => KNOWN_FEEDS.has(f)),
    ...feedCities.keys(),
  ])];
  if (!feeds.length) return;

  for (const feed of feeds) {
    // GTFS-RT (Digitransit) ja CMS (lsl.fi) erikseen omilla seen-avaimillaan,
    // jotta CMS:n käyttöönotto ei tulvi jo julkaistuja tiedotteita (oma ensiajo).
    let gtfs = [];
    try { gtfs = await fetchAlerts(feed, env); } catch (e) { /* CMS silti jäljellä */ }
    let cms = [];
    try { cms = await fetchCmsAlertsForPush(feed); } catch (e) { /* GTFS silti jäljellä */ }

    // Sama fresh-joukko sekä pushille että sähköpostille → kanavat pysyvät synkassa.
    const fresh = [
      ...await freshAlerts(env, "seen:" + feed, gtfs),
      ...await freshAlerts(env, "seenCms:" + feed, cms),
    ];
    if (!fresh.length) continue;

    // Web-push (ennallaan)
    if (pushReady) {
      const feedSubs = subs.filter(s => s.feed === feed);
      for (const a of fresh) {
        const payload = JSON.stringify({
          title: a.alertHeaderText || "Häiriötiedote",
          body: (a.alertDescriptionText || "").slice(0, 180),
          url: a._cms && a.alertUrl ? a.alertUrl : "./",
          tag: alertKey(a),
        });
        for (const sub of feedSubs) {
          if (!alertAffects(a, sub)) continue;
          try {
            const status = await sendPush(sub, payload, env);
            if (status === 404 || status === 410) await env.PERSONAL_KV.delete(sub.kvKey);
          } catch (e) { /* jatka muihin tilaajiin */ }
        }
      }
    }

    // Sähköposti (rinnakkainen kanava): vahvistetut, oikean linjan tilaajat
    for (const city of feedCities.get(feed) || []) await sendEmailAlertsForFeed(env, city, feed, fresh);
  }
}

// Vertaa annettuja häiriöitä seen-karttaan (KV-avain seenKeyName), palauttaa
// uudet ja päivittää kartan. Ensiajo (ei seen-tietoa) vain seedaa, palauttaa []
// (ei tulvita nykyisiä). Vanhat, poistuneet avaimet siivotaan 30 vrk jälkeen.
// KV:hen kirjoitetaan VAIN kun tila muuttuu (3.10.2026, auditointi R-01): uusi häiriö, häiriön
// poistuminen, takaisin näkyviin tullut häiriö tai siivous. Ennen kartta kirjoitettiin joka ajossa
// (288 kirjoitusta/vrk jokaiselle feedille, jolla oli yksikin häiriö), mikä yksin kulutti ison osan
// tilin 1 000 kirjoituksen päiväkiintiöstä. Arvo: positiivinen = näkyvissä (havaintoaika),
// negatiivinen = poistunut (-poistumisaika). Vanha muoto (kaikki positiivisia) kelpaa sellaisenaan:
// näkymättömät merkitään poistuneiksi yhdellä kirjoituksella.
async function freshAlerts(env, seenKeyName, alerts) {
  if (!alerts.length) {
    // ei dataa (esim. haku epäonnistui) → ei muuteta seen-tilaa
    return [];
  }
  const seenRaw = await env.PUSH_KV.get(seenKeyName);
  let seenMap = null;
  if (seenRaw) {
    try { const o = JSON.parse(seenRaw); if (o && typeof o === "object" && !Array.isArray(o)) seenMap = o; }
    catch (e) { /* rikkinäinen kartta: kylvetään uudelleen eikä kaadeta koko ajoa */ }
  }
  const firstRun = !seenMap;
  if (firstRun) seenMap = {};
  const has = k => Object.prototype.hasOwnProperty.call(seenMap, k);
  const now = Date.now();
  const cutoff = now - 30 * 24 * 3600 * 1000;
  const currentKeys = new Set();
  const fresh = [];
  let changed = firstRun;
  for (const a of alerts) {
    const k = alertKey(a);
    if (currentKeys.has(k)) continue;           // sama häiriö kahdesti syötteessä = yksi
    currentKeys.add(k);
    if (!has(k)) {
      if (!firstRun) fresh.push(a);
      seenMap[k] = now;
      changed = true;
    } else if (!(seenMap[k] > 0)) {
      seenMap[k] = now;                         // palasi näkyviin säilytysaikana: ei uutta ilmoitusta
      changed = true;
    }
  }
  for (const k of Object.keys(seenMap)) {
    if (currentKeys.has(k)) continue;
    const v = seenMap[k];
    if (!(v < 0)) { seenMap[k] = -now; changed = true; }          // poistui juuri syötteestä
    else if (-v < cutoff) { delete seenMap[k]; changed = true; }   // yli 30 vrk sitten poistunut
  }
  if (changed) await env.PUSH_KV.put(seenKeyName, JSON.stringify(seenMap));
  return firstRun ? [] : fresh;
}

/* ---------- Sähköpostipohjainen häiriötilaus (D1, EU + Resend) ---------- */
// Rinnakkainen kanava web-pushille: ydinkäyttäjä (ikäihminen) ei lataa appia
// eikä saa web-pushia. GDPR: double opt-in (vahvistuslinkki ennen aktivointia) +
// peruutuslinkki joka viestissä. Lähetys integroitu runPushCheck-croniin.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_REC_KEY = (city, hash) => "email:" + city + ":" + hash;        // auktoritatiivinen tietue
const EMAIL_TOK_KEY = token => "email:tok:" + token;                       // token → "<city>:<hash>"
const EMAIL_IDX_KEY = city => "email:idx:" + city;                         // vahvistetut, cron lukee 1 get
const EMAIL_REG_KEY = "email:reg";                                         // { city: feed } cronin feed-joukolle
const APP_BASE_DEFAULT = "https://veikkoville.github.io/lsl-aikataulut";

// Vahvistusviestien rajat (3.10.2026, auditointi R-02). Ennen 10 min suoja oli avaimella
// (kaupunki, osoitteen tiiviste), ja jokainen uusi city-arvo lähetti uuden viestin samaan osoitteeseen.
// Nyt raja on osoitteen tiivisteellä kaupungista riippumatta, lisäksi päiväkatto kaikille osoitteille
// yhteensä, jotta Resendin päiväkiintiö jää häiriöviesteille. Laskenta on KV:ssä yhdessä päiväavaimessa
// (email:sent:<UTC-päivä>, TTL 2 vrk), johon kirjoitetaan vain kun viesti oikeasti lähtee. KV on
// eventually consistent: toinen datakeskus voi minuutin ajan nähdä vanhan laskurin, joten raja on
// likimääräinen; isolaatin oma muisti kattaa saman isolaatin purskeen.
export const EMAIL_CONFIRM_GAP_MS = 10 * 60 * 1000;   // sama osoite: enintään 1 viesti / 10 min
export const EMAIL_CONFIRM_PER_ADDR_DAY = 3;           // sama osoite: enintään 3 viestiä / 24 h
export const EMAIL_CONFIRM_DAILY_MAX = 50;             // kaikki osoitteet yhteensä / UTC-vrk
export const EMAIL_PENDING_TTL_S = 7 * 24 * 3600;      // vahvistamaton tilaus ja sen linkki vanhenevat
const EMAIL_SENT_KEY = day => "email:sent:" + day;
const utcDay = ms => new Date(ms).toISOString().slice(0, 10);
const recentConfirmMail = new Map();                   // isolaatti: osoitteen tiiviste -> viimeisin lähetys

// Päätös vahvistusviestistä: "ok", "addr" (osoitteen raja) tai "global" (päiväkatto). Puhdas, testattava.
// logs = [tämän päivän loki, eilisen loki], muoto { n, h: { <tiiviste>: [ms, ...] } }.
export function confirmMailDecision(logs, hash, nowMs) {
  const ts = [];
  for (const l of logs || []) if (l && l.h && Array.isArray(l.h[hash])) ts.push(...l.h[hash]);
  const recent = ts.filter(t => nowMs - t < 24 * 3600 * 1000);
  if (recent.some(t => nowMs - t < EMAIL_CONFIRM_GAP_MS) || recent.length >= EMAIL_CONFIRM_PER_ADDR_DAY) return "addr";
  if (((logs && logs[0] && logs[0].n) || 0) >= EMAIL_CONFIRM_DAILY_MAX) return "global";
  return "ok";
}

async function readSentLog(env, day) {
  try { const o = JSON.parse((await env.PERSONAL_KV.get(EMAIL_SENT_KEY(day))) || "null"); return o && typeof o === "object" ? o : null; }
  catch (e) { return null; }
}

// Kokoaa ja validoi sähköpostitilauksen. Pure-funktio yksikkötestiä varten.
// Kaupunki: tunnettu kaupunki (avain tai näyttönimi), puuttuva = lahti, tuntematon = virhe.
// Feed johdetaan kaupungista (R-08): selaimen feed-arvo ei päädy kaupungin rekisteriin.
export function buildEmailSubscription(body, nowMs) {
  const email = String((body && body.email) || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 160) return { error: "bad_email" };
  const lines = (Array.isArray(body && body.lines) ? body.lines : [])
    .map(s => String(s).toUpperCase().trim().slice(0, 12)).filter(Boolean).slice(0, 60);
  const gtfsRoutes = (Array.isArray(body && body.gtfsRoutes) ? body.gtfsRoutes : [])
    .map(s => String(s).slice(0, 60)).filter(Boolean).slice(0, 60);
  if (!lines.length && !gtfsRoutes.length) return { error: "no_lines" };
  const lang = ["fi", "en", "sv"].includes(body && body.lang) ? body.lang : "fi";
  const rawCity = body && body.city != null && String(body.city).trim() !== "" ? body.city : "lahti";
  const city = resolveCity(rawCity);
  if (!city) return { error: "bad_city" };
  return {
    rec: {
      email, city, feed: CITY_FEEDS[city],
      lines, gtfsRoutes, lang, confirmed: false, ts: nowMs,
    },
  };
}

async function sendResendEmail(env, to, subject, html, text) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return { skipped: true };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, html, text }),
  });
  return { status: res.status, ok: res.ok };
}

// Saavutettava, isofonttinen HTML-sivu confirm/unsubscribe-vastauksille
// (linkkiä klikataan sähköpostista → ihmisluettava vastaus, ei JSON).
function emailHtmlPage(title, body) {
  const html = `<!doctype html><html lang="fi"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escHtml(title)}</title>` +
    `<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:34rem;` +
    `margin:2rem auto;padding:0 1.2rem;font-size:1.25rem;line-height:1.6;color:#1a1a1a}` +
    `h1{font-size:1.6rem}a{color:#0a4ea3}.card{border:2px solid #0a4ea3;border-radius:12px;padding:1.2rem 1.4rem}</style>` +
    `</head><body><div class="card"><h1>${escHtml(title)}</h1><p>${body}</p>` +
    `<p><a href="${APP_BASE_DEFAULT}/">Avaa aikataulupalvelu</a></p></div></body></html>`;
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

// Vahvistusviesti (double opt-in). Pure-funktio testiä varten.
export function buildConfirmEmail(rec, confirmUrl, unsubUrl) {
  const lines = escHtml((rec.lines || []).join(", ") || "(ei valittuja linjoja)");
  const subject = "Vahvista häiriötiedotteiden tilaus";
  const html = `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;font-size:18px;line-height:1.6;color:#1a1a1a;max-width:560px">` +
    `<h1 style="font-size:22px">Vahvista tilaus</h1>` +
    `<p>Tilasit häiriötiedotteet sähköpostiisi linjoille: <strong>${lines}</strong>.</p>` +
    `<p>Vahvista tilaus klikkaamalla painiketta:</p>` +
    `<p><a href="${confirmUrl}" style="display:inline-block;background:#0a4ea3;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-size:18px">Vahvista tilaus</a></p>` +
    `<p style="font-size:15px;color:#555">Jos et tilannut tätä, voit jättää viestin huomiotta tai <a href="${unsubUrl}">peruuttaa tilauksen</a>.</p></div>`;
  const text = `Vahvista häiriötiedotteiden tilaus linjoille: ${(rec.lines || []).join(", ")}\n\nVahvista: ${confirmUrl}\n\nPeruuta: ${unsubUrl}`;
  return { subject, html, text };
}

// Häiriötiedote-viesti, 3-kenttäinen (Mitä / Milloin ja missä / Tee näin). Pure.
export function buildAlertEmail(alert, entry, serviceUrl, unsubUrl) {
  const what = (alert.alertHeaderText || "Häiriö joukkoliikenteessä").slice(0, 160);
  const whenWhere = (alert.alertDescriptionText || "").slice(0, 1500) || "Tarkemmat tiedot palvelusta.";
  const subject = ("Häiriötiedote: " + what).slice(0, 120);
  const html = `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;font-size:18px;line-height:1.6;color:#1a1a1a;max-width:560px">` +
    `<h1 style="font-size:22px">Häiriötiedote</h1>` +
    `<p><strong>1. Mitä</strong><br>${escHtml(what)}</p>` +
    `<p><strong>2. Milloin ja missä</strong><br>${escHtml(whenWhere)}</p>` +
    `<p><strong>3. Tee näin</strong><br>Katso linjan ajantasaiset lähdöt ja vaihtoehtoinen reitti palvelusta:<br>` +
    `<a href="${serviceUrl}">${escHtml(serviceUrl)}</a></p>` +
    `<hr style="border:none;border-top:1px solid #ddd;margin:20px 0">` +
    `<p style="font-size:15px;color:#555">Et halua enää näitä viestejä? <a href="${unsubUrl}">Peruuta tilaus</a>.</p></div>`;
  const text = `Häiriötiedote\n\n1. Mitä\n${what}\n\n2. Milloin ja missä\n${whenWhere}\n\n3. Tee näin\nKatso ajantasaiset lähdöt: ${serviceUrl}\n\nPeruuta tilaus: ${unsubUrl}`;
  return { subject, html, text };
}

async function emailIndexAdd(env, rec, hash) {
  const idxKey = EMAIL_IDX_KEY(rec.city);
  let idx = {};
  try { idx = JSON.parse((await env.PERSONAL_KV.get(idxKey)) || "{}"); } catch (e) { /* tyhjä */ }
  idx[hash] = { email: rec.email, lines: rec.lines || [], gtfsRoutes: rec.gtfsRoutes || [], token: rec.token };
  await env.PERSONAL_KV.put(idxKey, JSON.stringify(idx));
  let reg = {};
  try { reg = JSON.parse((await env.PERSONAL_KV.get(EMAIL_REG_KEY)) || "{}"); } catch (e) { /* tyhjä */ }
  // R-08: tunnetun kaupungin feed aina CITY_FEEDSistä, myös ennen korjausta tallennetulle tietueelle.
  const feed = (resolveCity(rec.city) === rec.city && CITY_FEEDS[rec.city]) || rec.feed || "";
  if (reg[rec.city] !== feed) { reg[rec.city] = feed; await env.PERSONAL_KV.put(EMAIL_REG_KEY, JSON.stringify(reg)); }
}

async function emailIndexRemove(env, city, hash) {
  const idxKey = EMAIL_IDX_KEY(city);
  let idx = {};
  try { idx = JSON.parse((await env.PERSONAL_KV.get(idxKey)) || "{}"); } catch (e) { /* tyhjä */ }
  delete idx[hash];
  if (Object.keys(idx).length) { await env.PERSONAL_KV.put(idxKey, JSON.stringify(idx)); return; }
  await env.PERSONAL_KV.delete(idxKey); // viimeinen tilaaja poistui → siivoa idx + rekisterimerkintä
  let reg = {};
  try { reg = JSON.parse((await env.PERSONAL_KV.get(EMAIL_REG_KEY)) || "{}"); } catch (e) { /* tyhjä */ }
  if (city in reg) {
    delete reg[city];
    if (Object.keys(reg).length) await env.PERSONAL_KV.put(EMAIL_REG_KEY, JSON.stringify(reg));
    else await env.PERSONAL_KV.delete(EMAIL_REG_KEY);
  }
}

// Lähettää häiriötiedotteen vahvistetuille, oikean linjan sähköpostitilaajille.
// Lukee email:idx:<city> yhdellä get-kutsulla (ei list-operaatiota).
async function sendEmailAlertsForFeed(env, city, feed, fresh) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return;
  let idx = {};
  try { idx = JSON.parse((await env.PERSONAL_KV.get(EMAIL_IDX_KEY(city))) || "{}"); } catch (e) { /* tyhjä */ }
  const entries = Object.entries(idx);
  if (!entries.length) return;
  const base = String(env.EMAIL_LINK_BASE || "").replace(/\/$/, "");
  const appBase = String(env.APP_BASE || APP_BASE_DEFAULT).replace(/\/$/, "");
  for (const a of fresh) {
    for (const [hash, e] of entries) {
      if (!alertAffects(a, { gtfsRoutes: e.gtfsRoutes || [], routes: e.lines || [] })) continue;
      const unsubUrl = base + "/email/unsubscribe?token=" + e.token;
      const serviceUrl = appBase + "/?city=" + encodeURIComponent(city);
      const mail = buildAlertEmail(a, e, serviceUrl, unsubUrl);
      try { await sendResendEmail(env, e.email, mail.subject, mail.html, mail.text); } catch (err) { /* jatka muihin */ }
    }
  }
}

async function handleEmailSubscribe(request, env, origin) {
  const gate = await writeGate(request, env, origin, "email");
  if (gate) return gate;
  if (!env.PERSONAL_KV) return jsonResponse({ error: "unconfigured" }, 503, origin);
  const { body, tooLarge: big } = await readJsonLimited(request, WRITE_LIMITS.email.body);
  if (big) return tooLarge(origin);
  const now = Date.now();
  const { rec, error } = buildEmailSubscription(body, now);
  if (error) return jsonResponse({ error }, 400, origin);
  const hash = await sha256hex(rec.email);
  const recKey = EMAIL_REC_KEY(rec.city, hash);
  let existing = null;
  try { const r = await env.PERSONAL_KV.get(recKey); existing = r ? JSON.parse(r) : null; } catch (e) { /* tyhjä */ }
  // Jo vahvistettu → päivitä vain linjat, ei uutta vahvistusta. Feed tulee kaupungista (R-08).
  // Muuttumaton tilaus = 0 KV-kirjoitusta.
  if (existing && existing.confirmed) {
    const upd = { ...existing, lines: rec.lines, gtfsRoutes: rec.gtfsRoutes, feed: rec.feed, lang: rec.lang };
    const sig = o => JSON.stringify([o.lines, o.gtfsRoutes, o.feed, o.lang]);
    if (sig(upd) !== sig(existing)) {
      await env.PERSONAL_KV.put(recKey, JSON.stringify(upd));
      await emailIndexAdd(env, upd, hash);
    }
    return jsonResponse({ ok: true, updated: true }, 200, origin);
  }
  // Vahvistamaton ja vasta luotu (< 10 min) → ei uutta vahvistusviestiä (anti-roska)
  if (existing && !existing.confirmed && (now - (existing.ts || 0)) < EMAIL_CONFIRM_GAP_MS)
    return jsonResponse({ ok: true, pending: true }, 200, origin);
  // Osoitekohtainen raja kaupungista riippumatta + päiväkatto (R-02). Rajan ylitys osoitteelle vastaa
  // samoin kuin vanha 10 min suoja (pending), jottei vastauksesta näe onko osoite jo tilattu.
  const last = recentConfirmMail.get(hash);
  if (last !== undefined && now - last < EMAIL_CONFIRM_GAP_MS) return jsonResponse({ ok: true, pending: true }, 200, origin);
  const day = utcDay(now);
  const logs = [await readSentLog(env, day), await readSentLog(env, utcDay(now - 24 * 3600 * 1000))];
  const decision = confirmMailDecision(logs, hash, now);
  if (decision === "addr") return jsonResponse({ ok: true, pending: true }, 200, origin);
  if (decision === "global") return tooMany(origin, 3600);
  const token = (existing && existing.token) || crypto.randomUUID();
  const full = { ...rec, token };
  // Vahvistamaton tilaus ja sen linkki vanhenevat 7 vrk:ssa (vahvistus poistaa vanhenemisen).
  await env.PERSONAL_KV.put(recKey, JSON.stringify(full), { expirationTtl: EMAIL_PENDING_TTL_S });
  await env.PERSONAL_KV.put(EMAIL_TOK_KEY(token), rec.city + ":" + hash, { expirationTtl: EMAIL_PENDING_TTL_S });
  const today = logs[0] || { n: 0, h: {} };
  today.h = today.h && typeof today.h === "object" ? today.h : {};
  today.n = (Number(today.n) || 0) + 1;
  today.h[hash] = [...(Array.isArray(today.h[hash]) ? today.h[hash] : []), now].slice(-EMAIL_CONFIRM_PER_ADDR_DAY);
  await env.PERSONAL_KV.put(EMAIL_SENT_KEY(day), JSON.stringify(today), { expirationTtl: 2 * 24 * 3600 });
  recentConfirmMail.set(hash, now);
  if (recentConfirmMail.size > 5000) recentConfirmMail.clear();
  const linkBase = (env.EMAIL_LINK_BASE || new URL(request.url).origin).replace(/\/$/, "");
  const confirmUrl = linkBase + "/email/confirm?token=" + token;
  const unsubUrl = linkBase + "/email/unsubscribe?token=" + token;
  const mail = buildConfirmEmail(full, confirmUrl, unsubUrl);
  try { await sendResendEmail(env, rec.email, mail.subject, mail.html, mail.text); } catch (e) { /* ei kaada tilausta */ }
  return jsonResponse({ ok: true }, 200, origin);
}

async function handleEmailConfirm(url, env) {
  const token = url.searchParams.get("token") || "";
  if (!token || !env.PERSONAL_KV) return emailHtmlPage("Virheellinen linkki", "Vahvistuslinkki ei kelpaa.");
  const ptr = await env.PERSONAL_KV.get(EMAIL_TOK_KEY(token));
  if (!ptr) return emailHtmlPage("Linkki vanhentunut", "Tätä tilausta ei löytynyt. Voit tilata tiedotteet tarvittaessa uudelleen.");
  const sep = ptr.indexOf(":");
  const city = ptr.slice(0, sep), hash = ptr.slice(sep + 1);
  const recRaw = await env.PERSONAL_KV.get(EMAIL_REC_KEY(city, hash));
  if (!recRaw) return emailHtmlPage("Tilausta ei löytynyt", "Voit tilata tiedotteet tarvittaessa uudelleen.");
  const rec = JSON.parse(recRaw);
  // Jo vahvistettu (linkkiä klikattu uudelleen tai sähköpostiskanneri avasi sen): ei kirjoituksia.
  // Ennen jokainen GET kirjoitti kaksi avainta, eli linkin toisto kulutti KV-kiintiötä (R-01).
  if (!rec.confirmed) {
    rec.confirmed = true;
    rec.confirmedTs = Date.now();
    // Ilman expirationTtl:ää: vahvistettu tilaus ja peruutuslinkki eivät vanhene.
    await env.PERSONAL_KV.put(EMAIL_REC_KEY(city, hash), JSON.stringify(rec));
    await env.PERSONAL_KV.put(EMAIL_TOK_KEY(token), ptr);
    await emailIndexAdd(env, rec, hash);
  }
  const lines = escHtml((rec.lines || []).join(", "));
  return emailHtmlPage("Tilaus vahvistettu",
    "Saat nyt häiriötiedotteet sähköpostiisi linjoille " + lines + ". Voit peruuttaa tilauksen milloin tahansa viestin lopussa olevasta linkistä.");
}

async function handleEmailUnsubscribe(url, env) {
  const token = url.searchParams.get("token") || "";
  if (!token || !env.PERSONAL_KV) return emailHtmlPage("Virheellinen linkki", "Peruutuslinkki ei kelpaa.");
  const ptr = await env.PERSONAL_KV.get(EMAIL_TOK_KEY(token));
  if (!ptr) return emailHtmlPage("Tilaus jo peruttu", "Tilausta ei löytynyt. Et saa enää häiriötiedotteita.");
  const sep = ptr.indexOf(":");
  const city = ptr.slice(0, sep), hash = ptr.slice(sep + 1);
  await env.PERSONAL_KV.delete(EMAIL_REC_KEY(city, hash));
  await env.PERSONAL_KV.delete(EMAIL_TOK_KEY(token));
  await emailIndexRemove(env, city, hash);
  return emailHtmlPage("Tilaus peruttu", "Et saa enää häiriötiedotteita sähköpostiisi. Kiitos!");
}

/* ---------- Uusintapainatusvahti: perustaso palvelimelle (4.9.2026) ----------
   Perustaso eli tieto siitä mistä datasta kunta on painanut, eli mitä paperia katoksissa
   oikeasti roikkuu. Se eli aiemmin YHDEN selaimen localStoragessa, mistä seurasi kolme asiaa:
   mikään palvelin ei tiennyt mitä on painettu (joten mikään ajastettu työ ei voinut ilmoittaa),
   toisella koneella lista oli tyhjä, ja selaimen datan tyhjennys hävitti seurannan.
   Villen päätös 3.9.2026: palvelimelle SAA tallentaa tiedon siitä mitä kunta on painanut.

   Tunniste (Villen päätös 4.9.2026): ERILLINEN KAUPUNKIKOHTAINEN AVAIN. Ei sidota push- eikä
   sähköpostitilaukseen. Avain myönnetään kaupungille kerran ylläpitosivulta, ja kaupunki syöttää
   sen sovellukseen. Avaimesta tallennetaan vain SHA-256-tiiviste, joten KV:stä ei voi lukea
   toimivaa avainta.

   Tallennettava data: kaupunki, tulosteen tunnus (linja tai käytävä), sormenjälki, painopäivä.
   EI HENKILÖTIETOA: ei sähköpostia, ei nimeä, ei IP:tä, ei selaintunnistetta.

   KV-kuri: yksi blob per kaupunki (rp:<city>), ei list-operaatioita. Sama oppi kuin
   rem:pending: KV:n ilmaiskiintiö on 1000 list-operaatiota/vrk. */

const REPRINT_KEY_KEY = city => "rpkey:" + String(city || "").toLowerCase().slice(0, 30);
const REPRINT_DATA_KEY = city => "rp:" + String(city || "").toLowerCase().slice(0, 30);
// Kaupunkiluettelo yhtenä blobina, jotta ajastettu vertailu löytää seuratut kaupungit
// ilman KV.list-kutsua.
const REPRINT_CITIES_KEY = "rp:cities";

export const REPRINT_MAX_UNITS = 400;      // painettavia arkkeja per kaupunki
export const REPRINT_MAX_BYTES = 512000;   // koko kaupungin perustaso JSONina

export function reprintCityName(city) {
  return String(city || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 30);
}

// Yhden yksikön siivous. Sormenjälki tallennetaan sellaisenaan (se on sovelluksen tuottama
// rakenne), mutta koko ja kentät rajataan: palvelin ei ole vapaa avainarvovarasto.
// installed (4.10.2026, vaihtolista): milloin sormenjälkeä vastaava juliste kuitattiin paikalleen.
// Painettu ja asennettu ovat eri asia: painettu arkki voi odottaa toimistolla viikon, ja koko sen
// ajan pysäkillä roikkuu vanha. Siksi kuittaus on oma aikaleimansa eikä painomerkinnän synonyymi.
function cleanReprintUnit(u) {
  if (!u || typeof u !== "object" || !u.sig || typeof u.sig !== "object") return null;
  const printed = String(u.printed || "").slice(0, 40);
  if (!printed) return null;
  const out = { label: String(u.label || "").slice(0, 120), printed, sig: u.sig };
  const installed = String(u.installed || "").slice(0, 40);
  if (installed) out.installed = installed;
  return out;
}

// Yksikön uusin merkintä: painomerkintä tai vaihdon kuittaus. Pelkkä kuittaus ei muuta
// painopäivää, joten yhdistämissääntö vertaa tätä eikä pelkkää printed-kenttää.
export function reprintUnitTs(u) {
  const p = String((u && u.printed) || ""), i = String((u && u.installed) || "");
  return i > p ? i : p;
}

// Validoi ja siistii POST /reprint/baseline -rungon. Puhdas funktio, testattava ilman KV:tä.
export function buildReprintBaseline(body) {
  const city = reprintCityName(body && body.city);
  if (!city) return { error: "bad_city" };
  const units = body && body.units;
  if (!units || typeof units !== "object" || Array.isArray(units)) return { error: "bad_units" };
  const ids = Object.keys(units);
  if (ids.length > REPRINT_MAX_UNITS) return { error: "too_many_units" };
  const out = {};
  for (const id of ids) {
    const u = cleanReprintUnit(units[id]);
    if (u) out[String(id).slice(0, 120)] = u;
  }
  if (!Object.keys(out).length) return { error: "bad_units" };
  if (JSON.stringify(out).length > REPRINT_MAX_BYTES) return { error: "too_large" };
  return { city, units: out };
}

// Kahden perustason yhdistäminen: sama yksikkö voi olla merkitty eri koneilla, ja UUDEMPI
// painomerkintä voittaa. Tämä on se sääntö joka estää toista selainta pyyhkimästä ensimmäisen
// merkintöjä: siirtymässä paikallinen perustaso työnnetään palvelimelle eikä kumpaakaan
// puolta heitetä pois.
export function mergeReprintUnits(a, b) {
  const out = { ...(a || {}) };
  for (const [id, u] of Object.entries(b || {})) {
    const prev = out[id];
    if (!prev || reprintUnitTs(u) > reprintUnitTs(prev)) out[id] = u;
  }
  return out;
}

/* ---------- Ajantasaisuusmittari (4.10.2026) ----------
   Osuus seuratuista PYSÄKKIJULISTEISTA (tunnus "stop:<gtfsId>"), joiden pysäkillä oleva juliste
   vastaa nykyistä aikataulua: vaihto kuitattu sen jälkeen kun juliste painettiin, eikä vahti ole
   todennut sitä vanhentuneeksi. Linja- ja käytävätulosteet eivät ole pysäkkikohtaisia, joten ne
   eivät ole mittarissa. Mittari näkee vain Reittarilla tulostetut ja kuitatut julisteet.
   Sama määritelmä on sovelluksessa (reprintMeterCount), ja muutos on tehtävä molempiin. */
export const REPRINT_STOP_PREFIX = "stop:";
export const REPRINT_HIST_MONTHS = 24;

export function reprintInstalledOk(u) {
  return !!(u && u.installed) && String(u.installed) >= String(u.printed || "");
}

export function reprintMetric(units, stale) {
  const bad = new Set(Array.isArray(stale) ? stale : []);
  let n = 0, ok = 0;
  for (const [id, u] of Object.entries(units || {})) {
    if (!id.startsWith(REPRINT_STOP_PREFIX)) continue;
    n++;
    if (!bad.has(id) && reprintInstalledOk(u)) ok++;
  }
  return { n, ok };
}

// Kuukausiyhteenveto: kuukauden viimeisin mittaus { d, n, ok }, enintään 24 kuukautta (noin 1 kt).
// Päivittäinen vertailu ja jokainen kuittaus päivittävät kuluvan kuukauden rivin, joten päättyneen
// kuukauden rivi on sen kuukauden viimeinen tilanne.
export function reprintHistPut(hist, dayISO, m) {
  const out = (hist && typeof hist === "object" && !Array.isArray(hist)) ? { ...hist } : {};
  if (!m || !m.n || !/^\d{4}-\d{2}-\d{2}$/.test(String(dayISO || ""))) return out;
  out[dayISO.slice(0, 7)] = { d: dayISO, n: m.n, ok: m.ok };
  const keys = Object.keys(out).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - REPRINT_HIST_MONTHS))) delete out[k];
  return out;
}

// Päivä Suomen ajassa: kunta lukee kuukausirivit omassa ajassaan.
export function reprintDay(now = new Date()) {
  try {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki",
      year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch (e) { return now.toISOString().slice(0, 10); }
}

// Merkintä tai kuittaus, joka voitti yhdistämisen, on tehty nykyisestä aikataulusta: yksikkö ei ole
// enää vanhentunut, vaikka vahdin edellinen ajo sanoi niin. Vahdin seuraava ajo tarkistaa sen uudelleen.
export function reprintStateAfterMark(state, ids) {
  if (!state || !Array.isArray(state.stale) || !ids || !ids.length) return state || null;
  const drop = new Set(ids);
  return { ...state, stale: state.stale.filter(id => !drop.has(id)) };
}

async function readReprintData(env, city) {
  const raw = await env.PERSONAL_KV.get(REPRINT_DATA_KEY(city));
  if (!raw) return null;
  try { const o = JSON.parse(raw); return (o && typeof o === "object") ? o : null; }
  catch (e) { return null; }
}

async function readReprintCities(env) {
  const raw = await env.PERSONAL_KV.get(REPRINT_CITIES_KEY);
  if (!raw) return [];
  try { const a = JSON.parse(raw); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}

async function addReprintCity(env, city) {
  const list = await readReprintCities(env);
  if (list.includes(city)) return;
  list.push(city);
  await env.PERSONAL_KV.put(REPRINT_CITIES_KEY, JSON.stringify(list.slice(0, 200)));
}

// Avaimen tarkistus. Vertailu tehdään tiivisteiden yli vakioajassa, jotta väärä avain ei
// paljasta oikeaa vastausaikaa mittaamalla.
async function reprintKeyOk(env, city, key) {
  const k = String(key || "");
  if (!city || k.length < 20 || k.length > 100) return false;
  const raw = await env.PUSH_KV.get(REPRINT_KEY_KEY(city));
  if (!raw) return false;
  let rec = null;
  try { rec = JSON.parse(raw); } catch (e) { return false; }
  if (!rec || !rec.hash) return false;
  return constantTimeEqual(await sha256hex(city + ":" + k), rec.hash);
}

/* ---------- Ylläpito: avaimen myöntäminen kaupungille ---------- */

async function handleAdminReprintKeyGet(request, env, url) {
  const city = reprintCityName(url.searchParams.get("city") || "lahti");
  if (!(await isAdmin(request, env, city))) return adminJson({ error: "forbidden" }, 403);
  if (!env.PUSH_KV || !env.PERSONAL_KV) return adminJson({ error: "unconfigured" }, 503);
  const raw = await env.PUSH_KV.get(REPRINT_KEY_KEY(city));
  let created = null;
  try { created = raw ? (JSON.parse(raw).created || null) : null; } catch (e) { created = null; }
  const data = await readReprintData(env, city);
  // Avainta itseään EI palauteta koskaan: se näytetään vain kerran luontihetkellä.
  return adminJson({
    exists: !!raw, created,
    units: data ? Object.keys(data.units || {}).length : 0,
    updated: (data && data.updated) || null,
    // Ajantasaisuus ylläpidolle: sama luku kuin sovelluksessa, ja kuukausirivit.
    metric: data ? { ...reprintMetric(data.units, data.state && data.state.stale),
      checkedAt: (data.state && data.state.checkedAt) || null } : null,
    hist: (data && data.hist) || {},
  }, 200);
}

async function handleAdminReprintKeyCreate(request, env) {
  const body = await request.json().catch(() => null);
  const city = reprintCityName((body && body.city) || "lahti");
  if (!city) return adminJson({ error: "bad_city" }, 400);
  if (!(await isAdmin(request, env, city))) return adminJson({ error: "forbidden" }, 403);
  if (!env.PUSH_KV) return adminJson({ error: "unconfigured" }, 503);
  const key = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  await env.PUSH_KV.put(REPRINT_KEY_KEY(city), JSON.stringify({
    hash: await sha256hex(city + ":" + key), created: new Date().toISOString(),
  }));
  // Uusi avain EI pyyhi perustasoa: kaupunki syöttää uuden avaimen ja jatkaa samasta datasta.
  return adminJson({ ok: true, city, key }, 200);
}

/* ---------- Julkiset päätepisteet (kaupungin omalla avaimella) ---------- */

async function handleReprintBaseline(request, env, origin) {
  const gate = await writeGate(request, env, origin, "reprint");
  if (gate) return gate;
  if (!env.PUSH_KV || !env.PERSONAL_KV) return jsonResponse({ error: "unconfigured" }, 503, origin);
  const { body, tooLarge: big } = await readJsonLimited(request, WRITE_LIMITS.reprint.body);
  if (big) return tooLarge(origin);
  const { city, units, error } = buildReprintBaseline(body);
  if (error) return jsonResponse({ error }, 400, origin);
  if (!(await reprintKeyOk(env, city, body && body.key)))
    return jsonResponse({ error: "bad_key" }, 403, origin);
  const prev = (await readReprintData(env, city)) || {};
  const merged = mergeReprintUnits(prev.units, units);
  // Yksiköt, joiden uusi merkintä (painettu tai vaihdettu) voitti yhdistämisen.
  const won = Object.keys(units).filter(id => merged[id] === units[id]);
  // Vertailun tulos säilyy: perustason päivitys ei tyhjennä sitä mitä vahti on löytänyt.
  // Vain juuri merkityt yksiköt putoavat vanhentuneista (ks. reprintStateAfterMark).
  const state = reprintStateAfterMark(prev.state || null, won);
  // ...prev säilyttää muut kentät (ilmoitusosoite notify, kuukausihistoria hist). Ennen 4.10.2026
  // tietue koottiin pelkistä units/updated/state-kentistä, jolloin jokainen painomerkintä pudotti
  // vahvistetun ilmoitusosoitteen pois ja sähköposti-ilmoitukset loppuivat hiljaa.
  const rec = {
    ...prev,
    units: merged,
    updated: new Date().toISOString(),
    state,
    hist: reprintHistPut(prev.hist, reprintDay(), reprintMetric(merged, state && state.stale)),
  };
  if (JSON.stringify(rec).length > REPRINT_MAX_BYTES)
    return jsonResponse({ error: "too_large" }, 413, origin);
  await env.PERSONAL_KV.put(REPRINT_DATA_KEY(city), JSON.stringify(rec));
  await addReprintCity(env, city);
  // ack: true kertoo sovellukselle, että tämä palvelin tallentaa vaihdon kuittaukset (installed).
  return jsonResponse({ ok: true, ack: true, units: rec.units, updated: rec.updated, state: rec.state, hist: rec.hist }, 200, origin);
}

async function handleReprintStatus(url, env, origin) {
  if (!env.PUSH_KV || !env.PERSONAL_KV) return jsonResponse({ error: "unconfigured" }, 503, origin);
  const city = reprintCityName(url.searchParams.get("city"));
  if (!(await reprintKeyOk(env, city, url.searchParams.get("key"))))
    return jsonResponse({ error: "bad_key" }, 403, origin);
  const data = await readReprintData(env, city);
  return jsonResponse({
    ok: true,
    // Vanha palvelin ei palauta tätä: sovellus piilottaa silloin kuittauksen palvelinosan.
    ack: true,
    units: (data && data.units) || {},
    updated: (data && data.updated) || null,
    state: (data && data.state) || null,
    hist: (data && data.hist) || {},
  }, 200, origin);
}

/* ---------- Uusintapainatusvahti, vaihe 2: ajastettu vertailu ja ilmoitus (4.9.2026) ----------
   Vaihe 1 tallensi perustason. Tämä kertoo kaupungille ilman että kukaan avaa sivua.

   MIKSI VERTAILU EI OLE TÄSSÄ TIEDOSTOSSA. Nykytilan sormenjälki lasketaan sovelluksessa
   (reprintLineSnap, reprintCorridorSnap): patternivalinta tulevien vuorojen mukaan,
   päivätyyppilohkot ja käytävien corridorBuild. Jos sama logiikka kirjoitettaisiin tähän
   toiseen kertaan, se alkaisi ajan myötä erota tuotteesta, ja ero näkyisi kaupungille vääränä
   hälytyksenä. Siksi vertailun ajaa sama sovellus headless-Chromella (tests/uusintapainatusvahti.js,
   ajastettu GitHub Actionsissa), ja worker vastaa vain siitä mitä ilmoitetaan ja kenelle.

   Huoltoavain (REPRINT_SERVICE_TOKEN) on eri asia kuin kaupungin avain: sillä ei pääse
   kirjoittamaan perustasoa, vaan lukemaan seuratut tulosteet ja palauttamaan vertailun tuloksen. */

const REPRINT_NOTIFY_TOK_KEY = tok => "rpnt:" + String(tok || "").slice(0, 80);

// Ilmoitus lähtee VAIN kun tila muuttuu. Ilman tätä kunta saisi saman viestin joka päivä
// samasta tulosteesta, ja kolmannen jälkeen kukaan ei enää lue niitä.
export function reprintStateChanged(prev, stale) {
  const a = ((prev && prev.stale) || []).slice().sort().join("|");
  const b = (stale || []).slice().sort().join("|");
  return a !== b;
}

// Vertailun tuloksen siivous: vain tunnetut yksikkötunnukset kelpaavat, jotta huoltoajo ei
// voi kirjoittaa mielivaltaista sisältöä kaupungin tietueeseen.
export function cleanReprintStale(stale, units) {
  const known = new Set(Object.keys(units || {}));
  return [...new Set((Array.isArray(stale) ? stale : []).map(String))].filter(id => known.has(id));
}

function reprintServiceOk(env, token) {
  return !!env.REPRINT_SERVICE_TOKEN && !!token &&
    constantTimeEqual(String(token), String(env.REPRINT_SERVICE_TOKEN));
}

// Huoltoajolle: seuratut tulosteet kaikista kaupungeista. EI sisällä ilmoitusosoitetta:
// vertailu ei tarvitse henkilötietoa, joten sitä ei anneta.
async function handleReprintServiceList(url, env) {
  if (!reprintServiceOk(env, url.searchParams.get("token")))
    return adminJson({ error: "forbidden" }, 403);
  if (!env.PERSONAL_KV) return adminJson({ error: "unconfigured" }, 503);
  const out = [];
  for (const city of await readReprintCities(env)) {
    const data = await readReprintData(env, city);
    if (data && data.units && Object.keys(data.units).length)
      out.push({ city, units: data.units, state: data.state || null });
  }
  return adminJson({ ok: true, cities: out }, 200);
}

// Huoltoajon tulos: mitkä tulosteet ovat vanhentuneet juuri nyt. Ilmoitus lähtee vain
// muuttuneesta tilasta ja vain vahvistettuun osoitteeseen.
async function handleReprintServiceResult(request, env) {
  const body = await request.json().catch(() => null);
  if (!reprintServiceOk(env, body && body.token)) return adminJson({ error: "forbidden" }, 403);
  if (!env.PERSONAL_KV) return adminJson({ error: "unconfigured" }, 503);
  const city = reprintCityName(body && body.city);
  const data = await readReprintData(env, city);
  if (!data) return adminJson({ error: "unknown_city" }, 404);
  const stale = cleanReprintStale(body && body.stale, data.units);
  const muuttui = reprintStateChanged(data.state, stale);
  const state = {
    stale,
    checkedAt: new Date().toISOString(),
    notifiedAt: (data.state && data.state.notifiedAt) || null,
  };
  let sent = null;
  if (muuttui && stale.length && data.notify && data.notify.confirmed && data.notify.email) {
    sent = await sendReprintAlert(env, city, data, stale);
    if (sent && sent.ok) state.notifiedAt = state.checkedAt;
  }
  // Kuukausirivi päivittyy joka aamu vahdin ajosta, vaikka kukaan ei avaa sovellusta.
  const hist = reprintHistPut(data.hist, reprintDay(), reprintMetric(data.units, stale));
  await env.PERSONAL_KV.put(REPRINT_DATA_KEY(city), JSON.stringify({ ...data, state, hist }));
  return adminJson({ ok: true, city, stale: stale.length, changed: muuttui, notified: !!(sent && sent.ok) }, 200);
}

/* ---------- Ilmoitusosoite (ylläpidosta, ei julkisesta sovelluksesta) ----------
   Osoite on henkilötieto, joten sitä ei kysytä julkisessa sovelluksessa vaan ylläpitosivulla,
   jonne pääsee vain kaupungin oma tunnus. Vahvistus kaksivaiheisesti: osoite ei saa ilmoituksia
   ennen kuin vahvistuslinkkiä on klikattu. */

export function buildReprintNotify(body) {
  const city = reprintCityName(body && body.city);
  if (!city) return { error: "bad_city" };
  const email = String((body && body.email) || "").trim().toLowerCase();
  if (!email) return { city, email: "" };   // tyhjä = poista ilmoitukset
  if (!EMAIL_RE.test(email) || email.length > 160) return { error: "bad_email" };
  return { city, email };
}

async function handleAdminReprintNotify(request, env) {
  const body = await request.json().catch(() => null);
  const { city, email, error } = buildReprintNotify(body);
  if (error) return adminJson({ error }, 400);
  if (!(await isAdmin(request, env, city))) return adminJson({ error: "forbidden" }, 403);
  if (!env.PERSONAL_KV) return adminJson({ error: "unconfigured" }, 503);
  const data = await readReprintData(env, city);
  if (!data) return adminJson({ error: "no_baseline" }, 404);
  if (!email) {
    if (data.notify && data.notify.token) await env.PERSONAL_KV.delete(REPRINT_NOTIFY_TOK_KEY(data.notify.token));
    await env.PERSONAL_KV.put(REPRINT_DATA_KEY(city), JSON.stringify({ ...data, notify: null }));
    return adminJson({ ok: true, notify: null }, 200);
  }
  const token = crypto.randomUUID().replace(/-/g, "");
  if (data.notify && data.notify.token) await env.PERSONAL_KV.delete(REPRINT_NOTIFY_TOK_KEY(data.notify.token));
  const notify = { email, confirmed: false, token, ts: Date.now() };
  await env.PERSONAL_KV.put(REPRINT_NOTIFY_TOK_KEY(token), city);
  await env.PERSONAL_KV.put(REPRINT_DATA_KEY(city), JSON.stringify({ ...data, notify }));
  const base = env.EMAIL_LINK_BASE || "";
  const vahvista = `${base}/reprint/notify/confirm?city=${encodeURIComponent(city)}&token=${encodeURIComponent(token)}`;
  const res = await sendResendEmail(env, email, "Vahvista uusintapainatusvahdin ilmoitukset",
    reprintMailHtml("Vahvista ilmoitukset",
      `<p>Uusintapainatusvahti lähettää tähän osoitteeseen viestin silloin kun painettu tuloste vanhenee.</p>
       <p><a href="${escHtml(vahvista)}" style="display:inline-block;background:#0a4ea3;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none">Vahvista ilmoitukset</a></p>
       <p style="font-size:15px;color:#555">Jos et pyytänyt tätä, voit jättää viestin huomiotta. Ilman vahvistusta osoitteeseen ei lähetetä mitään.</p>`),
    `Vahvista uusintapainatusvahdin ilmoitukset: ${vahvista}`);
  return adminJson({ ok: true, notify: { email, confirmed: false }, mail: res && res.status ? res.status : null }, 200);
}

// Kaupunki luetaan ensisijaisesti linkin omasta parametrista ja vasta toissijaisesti
// tunnisteindeksistä. Syy on mitattu 4.9.2026 tuotannossa: KV on eventually consistent, ja
// heti osoitteen tallennuksen jälkeen klikattu vahvistuslinkki löysi indeksin tyhjänä ja
// näytti "Virheellinen linkki", vaikka mikään ei ollut vialla. Linkissä kulkeva kaupunki
// osuu suoraan siihen tietueeseen jota ollaan vahvistamassa.
async function reprintNotifyByToken(env, token, cityHint) {
  const city = reprintCityName(cityHint) || await env.PERSONAL_KV.get(REPRINT_NOTIFY_TOK_KEY(token));
  if (!city) return null;
  const data = await readReprintData(env, city);
  if (!data || !data.notify || data.notify.token !== token) return null;
  return { city, data };
}

async function handleReprintNotifyConfirm(url, env) {
  const token = url.searchParams.get("token") || "";
  if (!env.PERSONAL_KV || !token) return emailHtmlPage("Virheellinen linkki", "Vahvistuslinkki ei kelpaa.");
  const found = await reprintNotifyByToken(env, token, url.searchParams.get("city"));
  if (!found) return emailHtmlPage("Virheellinen linkki", "Vahvistuslinkki ei kelpaa tai se on vanhentunut.");
  const { city, data } = found;
  // Toistuva klikkaus ei kirjoita uudelleen (R-01: GET-linkin toisto ei saa kuluttaa KV-kiintiötä).
  if (!data.notify.confirmed)
    await env.PERSONAL_KV.put(REPRINT_DATA_KEY(city), JSON.stringify({ ...data, notify: { ...data.notify, confirmed: true } }));
  return emailHtmlPage("Ilmoitukset vahvistettu",
    "Saat viestin kun painettu tuloste vanhenee. Viesti lähtee vain kun tilanne muuttuu, ei joka päivä samasta asiasta.");
}

async function handleReprintNotifyUnsub(url, env) {
  const token = url.searchParams.get("token") || "";
  if (!env.PERSONAL_KV || !token) return emailHtmlPage("Virheellinen linkki", "Peruutuslinkki ei kelpaa.");
  const found = await reprintNotifyByToken(env, token, url.searchParams.get("city"));
  if (!found) return emailHtmlPage("Ilmoitukset jo peruttu", "Osoitetta ei löytynyt. Et saa enää ilmoituksia.");
  const { city, data } = found;
  await env.PERSONAL_KV.delete(REPRINT_NOTIFY_TOK_KEY(token));
  await env.PERSONAL_KV.put(REPRINT_DATA_KEY(city), JSON.stringify({ ...data, notify: null }));
  return emailHtmlPage("Ilmoitukset peruttu", "Et saa enää viestejä vanhentuneista tulosteista. Seuranta itsessään jatkuu.");
}

// Ilmoitusviesti. Sisältö on se mitä painaja tarvitsee: mitkä arkit ja mistä ne saa uudelleen.
// Sähköpostin runko merkkijonona. emailHtmlPage on selainsivuja varten ja palauttaa Responsen,
// joten sitä EI voi käyttää viestin sisältönä (todettu testissä 4.9.2026).
function reprintMailHtml(title, body) {
  return `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;font-size:18px;line-height:1.6;color:#1a1a1a;max-width:560px">` +
    `<h1 style="font-size:22px">${escHtml(title)}</h1>${body}</div>`;
}

export function buildReprintAlertEmail(city, labels, appUrl, unsubUrl) {
  const n = labels.length;
  const otsikko = n === 1 ? "1 tuloste on vanhentunut" : `${n} tulostetta on vanhentunut`;
  const lista = labels.map(l => `<li>${escHtml(l)}</li>`).join("");
  return {
    subject: otsikko,
    html: reprintMailHtml(otsikko,
      `<p>Seuraavat painetut tulosteet eivät enää vastaa aikataulua:</p>
       <ul>${lista}</ul>
       <p><a href="${escHtml(appUrl)}">Avaa uusintapainatuslista</a></p>
       <p style="font-size:15px;color:#555">Viesti lähtee vain kun tilanne muuttuu.
         <a href="${escHtml(unsubUrl)}">Lopeta ilmoitukset</a>.</p>`),
    text: `${otsikko}:\n` + labels.map(l => "- " + l).join("\n") + `\n\n${appUrl}\nLopeta ilmoitukset: ${unsubUrl}`,
  };
}

async function sendReprintAlert(env, city, data, stale) {
  const labels = stale.map(id => (data.units[id] && data.units[id].label) || id).slice(0, 50);
  const base = env.EMAIL_LINK_BASE || "";
  const app = (env.APP_BASE || APP_BASE_DEFAULT) + "/?city=" + encodeURIComponent(city) + "#/tulosteet/uusintapainatus";
  const unsub = `${base}/reprint/notify/unsubscribe?city=${encodeURIComponent(city)}&token=${encodeURIComponent(data.notify.token)}`;
  const mail = buildReprintAlertEmail(city, labels, app, unsub);
  const res = await sendResendEmail(env, data.notify.email, mail.subject, mail.html, mail.text);
  return { ok: !!(res && (res.ok || res.skipped)), status: res && res.status };
}

export default {
  async fetch(request, env, ctx) {
    env = withPersonalStore(env);
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    const url = new URL(request.url);

    // Ylläpito (sisällönhallinta). Admin-sivu + sen API tarjoillaan samasta
    // originista → istuntoeväste toimii ilman CORS-säätöä.
    if (url.pathname === "/admin" && request.method === "GET")
      return new Response(ADMIN_HTML, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    if (url.pathname === "/admin/login" && request.method === "POST")
      return handleAdminLogin(request, env);
    if (url.pathname === "/admin/logout" && request.method === "POST")
      return handleAdminLogout();
    if (url.pathname === "/admin/api/session" && request.method === "GET") {
      // tyotila = kirjautuminen tulee Savikurki-työtilasta: sivu ei näytä omaa kirjautumistaan eikä uloskirjautumista.
      const tyotila = adminScopeAllows(await tyotilaScope(request, env), url.searchParams.get("city"));
      return adminJson({ authed: tyotila || await isAdmin(request, env, url.searchParams.get("city")), tyotila }, 200);
    }
    if (url.pathname === "/admin/api/alerts" && request.method === "GET")
      return handleAdminAlertsGet(request, env, url);
    if (url.pathname === "/admin/api/alerts" && request.method === "POST")
      return handleAdminAlertsSave(request, env);
    if (url.pathname === "/admin/api/alerts/delete" && request.method === "POST")
      return handleAdminAlertsDelete(request, env);
    if (url.pathname === "/admin/api/fares" && request.method === "GET")
      return handleAdminFaresGet(request, env, url);
    if (url.pathname === "/admin/api/fares" && request.method === "POST")
      return handleAdminFaresSave(request, env);
    if (url.pathname === "/admin/api/a11y" && request.method === "GET")
      return handleAdminA11yGet(request, env, url);
    if (url.pathname === "/admin/api/a11y" && request.method === "POST")
      return handleAdminA11ySave(request, env);
    if (url.pathname === "/admin/api/stats" && request.method === "GET")
      return handleAdminStats(request, env, url);
    // Tietopankki (D6): kunnan vastauskortit palvelutiskille
    if (url.pathname === "/admin/api/kb" && request.method === "GET")
      return handleAdminKbGet(request, env, url);
    if (url.pathname === "/admin/api/kb" && request.method === "POST")
      return handleAdminKbSave(request, env);
    if (url.pathname === "/admin/api/kb/delete" && request.method === "POST")
      return handleAdminKbDelete(request, env);
    if (url.pathname === "/admin/api/kb/checked" && request.method === "POST")
      return handleAdminKbChecked(request, env);
    // Uusintapainatusvahti: kaupungin oman avaimen myöntäminen (avain näytetään vain kerran)
    if (url.pathname === "/admin/api/reprint/key" && request.method === "GET")
      return handleAdminReprintKeyGet(request, env, url);
    if (url.pathname === "/admin/api/reprint/key" && request.method === "POST")
      return handleAdminReprintKeyCreate(request, env);
    if (url.pathname === "/admin/api/reprint/notify" && request.method === "POST")
      return handleAdminReprintNotify(request, env);
    // Julkaistut tiedotteet sovellukselle (julkinen, CORS)
    if (url.pathname === "/published" && request.method === "GET")
      return handlePublished(url, env, origin);
    // Tietopankin kortit sovellukselle (julkinen, CORS, Origin-sallintalista)
    if (url.pathname === "/kb" && request.method === "GET")
      return handleKbPublic(request, url, env, origin);
    // Anonyymi käyttöanalytiikka (julkinen, CORS)
    if (url.pathname === "/track" && request.method === "POST")
      return handleTrack(request, env, origin);

    // Push-tilaukset
    if (url.pathname === "/push/subscribe" && request.method === "POST")
      return handleSubscribe(request, env, origin);
    if (url.pathname === "/push/unsubscribe" && request.method === "POST")
      return handleUnsubscribe(request, env, origin);
    if (url.pathname === "/push/reminder" && request.method === "POST")
      return handleReminder(request, env, origin);
    if (url.pathname === "/push/vapidPublicKey" && request.method === "GET")
      return jsonResponse({ key: env.VAPID_PUBLIC || "" }, 200, origin);

    // Uusintapainatusvahti: perustaso palvelimelle (kaupungin avain, ei henkilötietoa)
    if (url.pathname === "/reprint/baseline" && request.method === "POST")
      return handleReprintBaseline(request, env, origin);
    if (url.pathname === "/reprint/status" && request.method === "GET")
      return handleReprintStatus(url, env, origin);
    // Ilmoitusosoitteen vahvistus ja peruutus (linkki sähköpostista, ihmisluettava vastaus)
    if (url.pathname === "/reprint/notify/confirm" && request.method === "GET")
      return handleReprintNotifyConfirm(url, env);
    if (url.pathname === "/reprint/notify/unsubscribe" && request.method === "GET")
      return handleReprintNotifyUnsub(url, env);
    // Ajastettu vertailu (huoltoavain): lue seuratut tulosteet, palauta vertailun tulos
    if (url.pathname === "/reprint/service" && request.method === "GET")
      return handleReprintServiceList(url, env);
    if (url.pathname === "/reprint/service" && request.method === "POST")
      return handleReprintServiceResult(request, env);

    // Sähköpostipohjainen häiriötilaus (double opt-in)
    if (url.pathname === "/email/subscribe" && request.method === "POST")
      return handleEmailSubscribe(request, env, origin);
    if (url.pathname === "/email/confirm" && request.method === "GET")
      return handleEmailConfirm(url, env);
    if (url.pathname === "/email/unsubscribe" && request.method === "GET")
      return handleEmailUnsubscribe(url, env);

    // CMS-häiriötiedotteet (lsl.fi WordPress REST)
    if (url.pathname === "/cms-alerts" && request.method === "GET")
      return handleCmsAlerts(url, origin);

    // Palaute / vikailmoitus
    if (url.pathname === "/feedback" && request.method === "POST")
      return handleFeedback(request, env, origin);
    if (url.pathname === "/feedback/list" && request.method === "GET")
      return handleFeedbackList(request, url, env, origin);

    // MML-taustakarttatiilet tulosteiden reittikarttaan (ei Origin-porttia, ks. handleMmlTile)
    if (url.pathname.startsWith("/mml/")) {
      const tile = request.method === "GET" ? parseMmlTilePath(url.pathname) : null;
      if (!tile) return new Response("Not found", { status: 404, headers: { "Access-Control-Allow-Origin": "*" } });
      return handleMmlTile(request, env, ctx, tile);
    }

    const geo = url.pathname.match(/^\/geocoding\/(search|autocomplete|reverse)$/);
    if (geo) {
      if (request.method !== "GET") {
        return new Response("Only GET is supported for geocoding", { status: 405, headers: corsHeaders(origin) });
      }
      const gate = quotaGate(request, origin);
      if (gate) return gate;
      if (!(await bindingAllows(env, "RL_PROXY", request.headers.get("CF-Connecting-IP") || "")))
        return new Response("Liikaa pyyntöjä", { status: 429, headers: { ...corsHeaders(origin), "Retry-After": "60" } });
      if (url.search.length > GEOCODING_MAX_QUERY)
        return new Response("Liian pitkä haku", { status: 414, headers: corsHeaders(origin) });
      const upstream = await fetch(`${GEOCODING_UPSTREAM}/${geo[1]}${url.search}`, {
        headers: { "digitransit-subscription-key": env.DIGITRANSIT_KEY },
      });
      const headers = new Headers(corsHeaders(origin));
      headers.set("Content-Type", upstream.headers.get("Content-Type") || "application/json");
      headers.set("Cache-Control", "public, max-age=60");
      return new Response(upstream.body, { status: upstream.status, headers });
    }

    if (request.method !== "POST") {
      return new Response("Only POST is supported", { status: 405, headers: corsHeaders(origin) });
    }
    const gate = quotaGate(request, origin);
    if (gate) return gate;
    if (!(await bindingAllows(env, "RL_PROXY", request.headers.get("CF-Connecting-IP") || "")))
      return new Response("Liikaa pyyntöjä", { status: 429, headers: { ...corsHeaders(origin), "Retry-After": "60" } });
    // Rungon kokoraja (R-06) ja vain yksittäinen kysely-olio: sovellus ei lähetä eräkyselyjä
    // ([{...},{...}]), joilla yhdellä pyynnöllä voisi ajaa monta raskasta kyselyä avaimellamme.
    const gqlBody = await readBodyLimited(request, GRAPHQL_MAX_BYTES);
    if (gqlBody.tooLarge) return new Response("Liian suuri kysely", { status: 413, headers: corsHeaders(origin) });
    if (!/^\s*\{/.test(gqlBody.text)) return new Response("Virheellinen kysely", { status: 400, headers: corsHeaders(origin) });
    const upstream = await fetch(routingUpstream(url.searchParams.get("router")), {
      method: "POST",
      headers: {
        "Content-Type": request.headers.get("Content-Type") || "application/json",
        "digitransit-subscription-key": env.DIGITRANSIT_KEY,
      },
      body: gqlBody.text,
    });
    const headers = new Headers(corsHeaders(origin));
    headers.set("Content-Type", upstream.headers.get("Content-Type") || "application/json");
    return new Response(upstream.body, { status: upstream.status, headers });
  },

  // Cron-liipaisimet (wrangler.toml [triggers] crons): minuutin cron lähettää
  // erääntyneet lähtömuistutukset, 5 min cron tarkistaa häiriöt.
  async scheduled(event, env, ctx) {
    env = withPersonalStore(env);
    if (event.cron === "* * * * *") ctx.waitUntil(runReminderCheck(env));
    else {
      ctx.waitUntil(runPushCheck(env));
      ctx.waitUntil(purgeExpiredPersonal(env));
    }
  },
};
