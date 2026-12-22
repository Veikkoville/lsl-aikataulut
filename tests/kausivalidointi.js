#!/usr/bin/env node
// Kausivalidointi: feeditason viikkovahti joka toistaa 12.8.2026 käsivalidoinnin
// ydintarkistukset kaikille CONFIGS-kaupungeille. Ajetaan GitHub Actionsissa
// (ajastettu) tai lokaalisti: node tests/kausivalidointi.js [cityKey ...]
//
// Tarkistukset per kaupunki:
//  1) serviceId-inventaario vs. baseline (tests/kausivalidointi-baseline.json):
//     uusi serviceId = WARN → tarkista osuuko KOUL/LOMA-tunnistus (sama luokittelu
//     kuin tuotteessa: /koul/i, /loma/i, \bKP\b, \bLP\b — Lahti 12.8. opetti että
//     feedi voi vaihtaa lyhennekäytäntöä hiljaa, ja leimat katoavat ilman virhettä).
//  2) Käytäväpresettien elinvoima (presettiTulos): jokaisella presetin linjalla vuoroja
//     D+7-viikolla (FAIL jos 0 myös D+35:nä, WARN jos linja palaa = loman tauko) ja
//     D+35 (WARN jos 0 = kausivaihtoennakko, Kajaani-luokan vika) sekä
//     parittainen yhteisten pysäkkien määrä ≥ 3 (WARN — corridorNoShared-raja).
//  3) Solmupysäkin pulssi: centerStopNames[0]-lähtömäärä D+7 vs D+35; WARN jos 0
//     tai muutos > 40 % (kausivaihto tulossa → presetit ja näytteet tarkistettava).
//     Jos D+7:nä 0 lähtöä, verrataan viikkoja (FAIL vain koko viikon ollessa tyhjä).
//  4) Keskusterminaalien nimihaku (CONFIG.hubs): jokaisen hub.name-alkuosahaun on
//     osuttava ≥ 2 pysäkkiin joilla on linjoja (FAIL jos 0, WARN jos 1). Lisätty
//     14.8.2026 kun #/laiturit laajeni Lahdesta 11 kaupunkiin.
//  5) Hinnaston tarkistuspäivä (CONFIG.fares.checked, hinnastoTulos): WARN yli 180 vrk
//     ja vuodenvaihteessa tarkistamattomana (jo joulukuussa, ellei tuleva hinnasto ole kirjattu), FAIL yli 365 vrk. Ei verkkokutsuja. Tuleva
//     hinnasto (fares.next) katsotaan tuotteen faresInEffect-funktiolla ajopäivän mukaan.
//  6) Käsin tarkistetun poikkeuslistan tuoreus (CONFIG.exceptions, poikkeusTulos): WARN kun
//     tarkistuspäivä ei jäsenny, lähellä oleva pyhä on tarkistamatta yli 60 vrk tai lista loppuu
//     alle 45 vrk:n päästä. Ei verkkokutsuja, ei FAILia.
//
// Kiintiökuri (opit 10.–11.8.): kyselyt ovat kevyitä GraphQL-kutsuja (ei
// sivulatauksia), kaupunkien välissä tauko, ja ajastus eri päivälle/ajalle kuin
// Tuotanto-smoken erät. Kulutus < 10 % smoke-ajosta.

const fs = require("fs");
const path = require("path");
const { inMunicipality } = require("./muutosvahti.js"); // sama kunnan raja kuin muutosvahdissa ja sovelluksessa

const PROXY = process.env.PROXY || "https://lsl-aikataulut-proxy.veikkoville.workers.dev/";
const CITY_GAP_MS = +(process.env.CITY_GAP_MS || 8000);
const QUERY_GAP_MS = +(process.env.QUERY_GAP_MS || 1500);
const BASELINE_PATH = path.join(__dirname, "kausivalidointi-baseline.json");
const REPORT_PATH = process.env.REPORT_PATH || path.join(__dirname, "..", "kausivalidointi-tulos.json");

const sleep = ms => new Promise(r => setTimeout(r, ms));

// --- CONFIGS luetaan index.html:stä (sama totuus kuin tuotteessa, ei kopiota) ---
const readIndex = () => fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
function extractConfigs() {
  const html = readIndex();
  const start = html.indexOf("const CONFIGS = {");
  if (start < 0) throw new Error("CONFIGS-lohkoa ei löytynyt index.html:stä");
  const open = html.indexOf("{", start);
  const src = html.slice(open, blockEnd(html, open, "CONFIGS") + 1);
  const configs = new Function("return (" + src + ")")();
  const keys = Object.keys(configs);
  if (keys.length < 10 || !configs.lahti) throw new Error("CONFIGS-poiminta epäilyttävä: " + keys.length + " avainta");
  return configs;
}
// Tuotteen oma faresInEffect (tuleva hinnasto fares.next, Kuopio 4.1.2027) index.html:stä: vahti ja testi
// katsovat samaa päivän hinnastoa kuin sivu.
function extractFaresInEffect() {
  const html = readIndex();
  const start = html.indexOf("function faresInEffect(");
  if (start < 0) throw new Error("faresInEffect-funktiota ei löytynyt index.html:stä");
  const src = html.slice(start, blockEnd(html, html.indexOf("{", start), "faresInEffect") + 1);
  return new Function("return (" + src + ")")();
}
// Sulkulaskuri joka ohittaa merkkijonot, template-literaalit ja kommentit. Palauttaa sulkevan }:n indeksin.
function blockEnd(html, open, nimi) {
  let depth = 0, i = open, mode = null;
  for (; i < html.length; i++) {
    const c = html[i], n = html[i + 1];
    if (mode === "line") { if (c === "\n") mode = null; continue; }
    if (mode === "block") { if (c === "*" && n === "/") { mode = null; i++; } continue; }
    if (mode) { // merkkijono: '"', "'" tai "`"
      if (c === "\\") { i++; continue; }
      if (c === mode) mode = null;
      continue;
    }
    if (c === "/" && n === "/") { mode = "line"; i++; continue; }
    if (c === "/" && n === "*") { mode = "block"; i++; continue; }
    if (c === '"' || c === "'" || c === "`") { mode = c; continue; }
    if (c === "{") depth++;
    if (c === "}") { depth--; if (depth === 0) break; }
  }
  if (depth !== 0) throw new Error(nimi + "-lohkon sulut eivät täsmää");
  return i;
}

// --- GraphQL proxyn läpi (sama reitti kuin tuotteessa) ---
// router: "waltti" (oletus) tai "finland" (CONFIG.router, esim. Inkoo). Proxy valitsee
// upstreamin `?router=`-parametrilla (worker.js routingUpstream) — sama reitti kuin tuotteessa.
async function gql(query, variables, router) {
  const target = router && router !== "waltti" ? PROXY + (PROXY.includes("?") ? "&" : "?") + "router=" + encodeURIComponent(router) : PROXY;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(target, {
      method: "POST",
      // Origin vaaditaan: proxyn kiintiösuoja (worker.js quotaGate, 13.8.2026)
      // hylkää origin-headerittömät kutsut 403:lla
      headers: { "Content-Type": "application/json", "Origin": "https://demo.reittari.fi" },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 429) { // kiintiö: pitkä jäähdytys, sama oppi kuin smokessa
      if (attempt === 3) throw new Error("HTTP 429 (kiintiö) 3 yrityksen jälkeen");
      await sleep(60000 * attempt);
      continue;
    }
    if (!res.ok) throw new Error("HTTP " + res.status);
    const json = await res.json();
    if (json.errors) throw new Error(json.errors.map(e => e.message).join("; "));
    return json.data;
  }
}

// koul/loma: sama luokittelu kuin index.html:n schoolOf (yksi totuus tuotteessa, tämä on sen kopio
// vahtia varten, jos tuotteen regex muuttuu, päivitä tämä). Lisäksi vain vahdin omat luokat
// "kausi" (talvi, kesä, syksy, kevät) ja "viikonpaiva" (ma-pe, la-su, MaTo, Su ...), jotta
// kausivaihdoksen WARN-rivit eivät peity luokittelemattomien alle. Tapahtumavuorot (rally, fest,
// lisä, yksittäinen päivämäärä) jäävät tuntemattomiksi, vaikka nimessä olisi La.
const DAY = "(?:ma|ti|ke|to|pe|la|su)";
const DAY_RE = new RegExp("(?<![A-Za-z])" + DAY + "(?:[-_,]?" + DAY + ")*(?![A-Za-z])", "i");
const classify = sid => {
  sid = (sid || "").replace(/[a-zåäö]*loma(an|sta)\b/gi, "");   // "syyslomaan" = voimassaolo, ks. schoolOf
  if (/\bei[\s_-]*loma/i.test(sid)) return "koul";
  if (/\bei[\s_-]*koul/i.test(sid) || (/loma/i.test(sid) && /koul/i.test(sid))) return "loma";
  if (/koul/i.test(sid) || /\bKP\b/i.test(sid)) return "koul";
  if (/loma|joulu(?:aatto|p[aä]iv[aä])/i.test(sid) || /\bLP\b/i.test(sid)) return "loma";
  if (/rally|fest|lis[aä]|\d{1,2}\.\d{1,2}\.|\d{4}-\d{2}-\d{2}/i.test(sid)) return "";
  if (DAY_RE.test(sid)) return "viikonpaiva";
  if (/talvi|kes[aä]|syys|kev[aä]t/i.test(sid)) return "kausi";
  return "";
};

// Palvelutunniste vuoron gtfsId:stä, sama sääntö kuin sovelluksen tripServiceId (index.html): Digitransit palauttaa
// Trip.serviceId:n aina null 20.-23.10.2026 alkaen, ja tämä vahti näki sen jälkeen 0 tunnistetta ja raportoi PASS.
// Vertailu vertailupohjaan alaviivat välilyönneiksi normalisoituna, koska alkuperäisessä serviceId:ssä oli kumpiakin
// ("Kuopio:2026_Talvi_Loma_Ma-Pe") eikä trip_id:stä voi tietää kumpi.
const tripServiceId = t => {
  if (t?.serviceId) return t.serviceId;
  const [feed, id] = String(t?.gtfsId || "").split(/:(.*)/);
  const m = (id || "").match(/^(.+)_[^_]+_\d+_\d{6}_\d{6}_\d+$/);
  return m ? `${feed}:${m[1].replace(/_/g, " ")}` : "";
};
const normSid = s => String(s).replace(/_/g, " ");

// areaScoped-kaupunki (Inkoo): valtakunnallisessa MATKA-feedissä on noin 5 400 serviceId:tä, joista 30-140
// vaihtuu viikossa muualla Suomessa (ajot 22.9.-11.10.2026), joten koko feedin inventaario hälyttäisi joka viikko.
// Rajaus samoihin linjoihin kuin sovelluksen linjalista (index.html areaRouteIds): kunnan alueella vähintään
// area.minStops pysäkkiä. Tyhjällä tuloksella sovellus palaa suorakaiteeseen, joten vahti tekee samoin ja kertoo sen.
function areaRouteIds(bboxStops, cfg, feed) {
  const counts = new Map();
  for (const s of bboxStops || []) {
    if (!inMunicipality(s.lat, s.lon, cfg.area)) continue;
    for (const x of s.routes || []) counts.set(x.gtfsId, (counts.get(x.gtfsId) || 0) + 1);
  }
  const own = id => String(id).startsWith(feed + ":");
  const min = cfg.area?.minStops || 1;
  const ids = [...counts].filter(([id, n]) => n >= min && own(id)).map(([id]) => id).sort();
  if (ids.length) return { ids, fallback: false };
  return { ids: [...new Set((bboxStops || []).flatMap(s => (s.routes || []).map(x => x.gtfsId)))].filter(own).sort(), fallback: true };
}

const compact = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
const plusDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d; };

// Solmupysäkin pulssin päätös. Kaksi lähipäivää (D+7, D+14) ja kaksi kaukopäivää (D+35, D+42), sama viikonpäivä:
// suurempi arvo kummastakin pariskunnasta, jotta yksittäinen lomaviikko ei näytä kausivaihdolta.
function pulssiTulos(n7, n14, f35, f42) {
  const near = Math.max(n7, n14), far = Math.max(f35, f42);
  const lomaviikko = Math.max(n7, n14) > 0 && Math.abs(n7 - n14) / Math.max(n7, n14) > 0.4;
  if (near === 0) return { level: "FAIL", lomaviikko };
  if (far === 0 || Math.abs(far - near) / near > 0.4) return { level: "WARN", lomaviikko };
  return { level: "PASS", lomaviikko };
}
// Hinnaston tarkistuspäivä (CONFIG.fares.checked, käsin kirjattu; muodot "4.10.2026" ja "2026-09-23").
// Ei verkkokutsuja. Päätös: ei jäsenny -> WARN; yli 365 vrk -> FAIL; yli 180 vrk -> WARN; tarkistettu ennen
// kuluvan vuoden 1.1. ja tänään on 1.1.-31.3. -> WARN (hintamuutokset tulevat usein vuodenvaihteessa); muuten PASS.
// voimaan ("YYYY-MM-DD", fares.next.from): vuodenvaihteen muutos on jo kirjattu tulevana hinnastona, joten
// vuodenvaihde-WARN jää pois, kun se tulee voimaan kuluvana vuonna.
function hinnastoTulos(checked, tanaan, voimaan) {
  const s = String(checked || "").trim();
  let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/), y, mo, d;
  if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; }
  else if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else return { level: "WARN", syy: `tarkistuspäivä "${s}" ei jäsenny` };
  const c = new Date(Date.UTC(y, mo - 1, d));
  if (c.getUTCFullYear() !== y || c.getUTCMonth() !== mo - 1 || c.getUTCDate() !== d)
    return { level: "WARN", syy: `tarkistuspäivä "${s}" ei jäsenny` };
  const t = new Date(Date.UTC(tanaan.getFullYear(), tanaan.getMonth(), tanaan.getDate()));
  const paivia = Math.floor((t - c) / 86400000);
  if (paivia > 365) return { level: "FAIL", paivia, syy: `hinnat tarkistettu ${s}, ${paivia} vrk sitten` };
  if (paivia > 180) return { level: "WARN", paivia, syy: `hinnat tarkistettu ${s}, ${paivia} vrk sitten` };
  const vuosiAlku = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const kirjattu = /^\d{4}-\d{2}-\d{2}$/.test(voimaan || "") && new Date(voimaan + "T00:00:00Z") >= vuosiAlku;
  if (t.getUTCMonth() < 3 && c < vuosiAlku && !kirjattu)
    return { level: "WARN", paivia, syy: `vuodenvaihde: hinnat tarkistamatta (tarkistettu ${s})` };
  // Joulukuu: ensi vuoden hinnasto julkaistaan usein jo joulukuussa ja astuu voimaan heti vuodenvaihteessa, joten
  // varoitus tulee jo ennen sitä, jos hinnat on tarkistettu ennen kuluvan vuoden 1.12. eikä voimaantulo ole tänään
  // tai myöhemmin (fares.next.from >= tänään kuittaa).
  const joulu = new Date(Date.UTC(t.getUTCFullYear(), 11, 1));
  const tulossa = /^\d{4}-\d{2}-\d{2}$/.test(voimaan || "") && new Date(voimaan + "T00:00:00Z") >= t;
  if (t.getUTCMonth() === 11 && c < joulu && !tulossa)
    return { level: "WARN", paivia, syy: `vuodenvaihde lähestyy: tarkista, onko ensi vuoden hinnasto julkaistu (tarkistettu ${s})` };
  return { level: "PASS", paivia, syy: `hinnat tarkistettu ${s} (${paivia} vrk sitten)` };
}
// Käsin tarkistetun poikkeuslistan tuoreus (CONFIG.exceptions: {checked, days:[{from, to?, name}]}). Kun lista on,
// pyhäkooste ja #/poikkeukset käyttävät vain sitä eivätkä laske pyhää feedistä, joten vanhentunut tai loppunut
// lista jää hiljaa väärään. Ei verkkokutsuja, ei FAILia. tanaan on Date. Palauttaa { level, syyt: [..] }.
// WARN: checked ei jäsenny (muodot "4.10.2026" ja "2026-09-23"); listan päivä (from) on 0-30 vrk:n päässä ja checked
// yli 60 vrk vanha; listan viimeinen päivä (to tai from) on alle 45 vrk:n päässä tai mennyt. Muuten PASS.
function poikkeusTulos(exceptions, tanaan) {
  const days = (exceptions && exceptions.days) || [];
  const s = String(exceptions && exceptions.checked || "").trim();
  const utc = (y, mo, d) => { const t = new Date(Date.UTC(y, mo - 1, d)); return t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? t : null; };
  let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/), c = null;
  if (m) c = utc(+m[3], +m[2], +m[1]);
  else if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) c = utc(+m[1], +m[2], +m[3]);
  const isoDay = v => { const k = String(v || "").match(/^(\d{4})-(\d{2})-(\d{2})$/); return k ? utc(+k[1], +k[2], +k[3]) : null; };
  const t = new Date(Date.UTC(tanaan.getFullYear(), tanaan.getMonth(), tanaan.getDate()));
  const vrk = (a, b) => Math.round((a - b) / 86400000);
  const syyt = [];
  if (!c) syyt.push(`poikkeuslistan tarkistuspäivä "${s}" ei jäsenny`);
  const alut = days.map(d => ({ d: isoDay(d.from), name: d.name })).filter(x => x.d);
  const lahin = alut.filter(x => vrk(x.d, t) >= 0 && vrk(x.d, t) <= 30).sort((a, b) => a.d - b.d)[0];
  if (c && lahin && vrk(t, c) > 60)
    syyt.push(`poikkeuslista tarkistamatta ennen ${lahin.name} (tarkistettu ${s})`);
  const loput = days.map(d => isoDay(d.to) || isoDay(d.from)).filter(Boolean);
  if (loput.length) {
    const viimeinen = new Date(Math.max(...loput));
    if (vrk(viimeinen, t) < 45)
      syyt.push(`poikkeuslista loppuu ${viimeinen.toISOString().slice(0, 10)}: pyhiä ei lasketa feedistä`);
  }
  return { level: syyt.length ? "WARN" : "PASS", syyt };
}

// Presettilinjan elinvoima (16.12.2026): lähiviikon (D+7..+6) 0 vuoroa on FAIL vain, jos linja ei aja myöskään
// D+35-viikolla. Koulupäivälinjat (Kajaani 2, Raasepori 134) ovat joululomalla 23.12.-6.1. tyhjiä koko viikkoikkunan
// ja palaavat 7.1., mikä antoi väärän "presetti kuollut" -FAILin 16.12.2026. Kuollut presetti on tyhjä kummallakin
// viikolla. Sama koskee talvi-, syys- ja pääsiäislomaa. Palauttaa { level, syy } tai null (linja ajaa molemmilla viikoilla).
function presettiTulos(loytyi, near, far, line, dNear, dFar) {
  if (!loytyi) return { level: "FAIL", syy: `linjaa ${line} ei löydy syötteestä (shortName vaihtunut tai linja lakkautettu)` };
  if (near === 0 && far === 0) return { level: "FAIL", syy: `linjalla ${line} 0 vuoroa viikoilla ${dNear}+6 pv ja ${dFar}+6 pv: presetti kuollut (vrt. Kajaani 12.8.)` };
  if (near === 0) return { level: "WARN", syy: `linjalla ${line} 0 vuoroa viikolla ${dNear}+6 pv, ${far} vuoroa ${dFar}: tauko (esim. koulujen loma), tarkista ettei syötteessä ole aukkoa` };
  if (far === 0) return { level: "WARN", syy: `linjalla ${line} 0 vuoroa viikolla ${dFar}+6 pv — kausivaihto tulossa, tarkista presetti` };
  return null;
}

// Viikkoikkuna (30.9.2026): osa presettien linjoista ajaa vain osan viikkoa (Lappeenrannan 12 on pe- ja
// la-iltojen linja), joten yksi tarkistuspäivä antoi väärän FAILin. Jos päivän vuorot ovat 0, katsotaan
// saman viikon muut kuusi päivää ennen FAILia tai WARNia. Tavallisessa tapauksessa kyselyjä ei tule lisää.
const weekRest = day => [1, 2, 3, 4, 5, 6].map(n =>
  compact(new Date(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8) + n)));

const results = [];
let fails = 0, warns = 0;
const log = (level, city, check, msg) => {
  results.push({ level, city, check, msg });
  if (level === "FAIL") fails++;
  if (level === "WARN") warns++;
  console.log(`${level} [${city}] ${check} — ${msg}`);
};

async function runCity(key, cfg, feedsByRouter, baseline, dNear, dFar) {
  // Ei-Waltti-kaupunki (CONFIG.router = "finland", esim. Inkoo 29.8.2026): feedilista ja kaikki
  // kyselyt haetaan oikeasta routerista, muuten feedMatch ei osu (1.9.2026 ajo kaatui tähän).
  const router = cfg.router || "waltti";
  if (!feedsByRouter[router]) {
    const fd = await gql(`{ feeds { feedId } }`, undefined, router);
    feedsByRouter[router] = (fd.feeds || []).map(f => f.feedId);
  }
  const feeds = feedsByRouter[router];
  const q = (query, variables) => gql(query, variables, router);
  // 5) hinnaston tarkistuspäivä (ei verkkokutsuja, ajetaan ennen feedihakuja)
  if (cfg.fares) {
    const nyt = new Date();
    const ymd = `${nyt.getFullYear()}-${String(nyt.getMonth() + 1).padStart(2, "0")}-${String(nyt.getDate()).padStart(2, "0")}`;
    const f = cfg.fares.next ? extractFaresInEffect()(cfg.fares, ymd) : cfg.fares;
    const h = hinnastoTulos(f.checked, nyt, cfg.fares.next && cfg.fares.next.from);
    log(h.level, key, "hinnasto", h.level === "WARN" && /lähestyy/.test(h.syy) && cfg.fares.url ? `${h.syy} ${cfg.fares.url}` : h.syy);
  }
  // 6) käsin tarkistetun poikkeuslistan tuoreus (ei verkkokutsuja)
  if (cfg.exceptions && (cfg.exceptions.days || []).length) {
    const p = poikkeusTulos(cfg.exceptions, new Date());
    if (p.level === "PASS") log("PASS", key, "poikkeuslista", `tarkistettu ${cfg.exceptions.checked}, lista kattaa tulevat pyhät`);
    else for (const syy of p.syyt) log("WARN", key, "poikkeuslista", syy);
  }
  const feed = feeds.find(f => cfg.feedMatch.test(f));
  if (!feed) { log("FAIL", key, "feed", `feedMatch ei osu yhteenkään feediin (router ${router}, ${feeds.length} feediä)`); return; }

  // 1) serviceId-inventaario (areaScoped: vain kunnan alueen linjat, ks. areaRouteIds)
  let inv;
  if (cfg.areaScoped) {
    const r = cfg.area?.rect;
    if (!r) { log("FAIL", key, "aluerajaus", "areaScoped ilman area.rect-rajausta"); return; }
    const box = await q(
      `query ($minLat: Float!, $minLon: Float!, $maxLat: Float!, $maxLon: Float!) {
         stopsByBbox(minLat: $minLat, minLon: $minLon, maxLat: $maxLat, maxLon: $maxLon) { lat lon routes { gtfsId } } }`,
      { minLat: r.minLat, minLon: r.minLon, maxLat: r.maxLat, maxLon: r.maxLon });
    const area = areaRouteIds(box.stopsByBbox, cfg, feed);
    if (area.fallback) log("WARN", key, "aluerajaus",
      `kunnan alueelta 0 linjaa (polygoni tai minStops ${cfg.area.minStops}) — sovellus palaa suorakaiteeseen, ${area.ids.length} linjaa`);
    if (!area.ids.length) { log("FAIL", key, "aluerajaus", "suorakaiteessakaan ei yhtään feedin linjaa"); return; }
    await sleep(QUERY_GAP_MS);
    inv = await q(`query ($ids: [String]) { routes(ids: $ids) { shortName trips { gtfsId serviceId } } }`, { ids: area.ids });
  } else {
    inv = await q(
      `query ($feeds: [String]) { routes(feeds: $feeds) { shortName trips { gtfsId serviceId } } }`,
      { feeds: [feed] });
  }
  const tripCount = (inv.routes || []).reduce((n, r) => n + (r.trips || []).length, 0);
  const sids = [...new Set((inv.routes || []).flatMap(r => (r.trips || []).map(tripServiceId)))]
    .filter(Boolean).sort();
  const known = new Set((baseline[key] || []).map(normSid));
  const fresh = sids.filter(s => !known.has(normSid(s)));
  const counts = { koul: 0, loma: 0, kausi: 0, viikonpaiva: 0, muu: 0 };
  sids.forEach(s => counts[classify(s) || "muu"]++);
  // Tyhjä inventaario ei ole "ei uusia": vuorot ovat olemassa, mutta niiden palvelua ei saada (rajapinta tai
  // trip_id:n muoto muuttui), ja koulu/loma-leimat katoavat tulosteista. FAIL, jos kaupungilla oli niitä.
  if (tripCount && !sids.length) {
    const hadSchool = (baseline[key] || []).some(s => ["koul", "loma"].includes(classify(s)));
    log(hadSchool ? "FAIL" : "WARN", key, "serviceId-inventaario",
      `${tripCount} vuoroa, 0 palvelutunnistetta (serviceId tyhjä eikä vuoro-ID:stä purettu)` +
      (hadSchool ? " → koulu/loma-lohkot puuttuvat tulosteista" : ""));
  } else if (!baseline[key]) {
    log("WARN", key, "serviceId-baseline", `puuttuu — ${sids.length} serviceId:tä kirjattu ehdotukseen`);
  } else if (fresh.length && fresh.every(classify)) {
    log("PASS", key, "serviceId-uudet", `${fresh.length} uutta serviceId:tä, kaikki luokiteltu: ` +
      fresh.slice(0, 6).map(s => `"${s}" (${classify(s)})`).join(", ") + (fresh.length > 6 ? " …" : "") +
      " → päivitä baseline kun katsottu");
  } else if (fresh.length) {
    const unclassified = fresh.filter(s => !classify(s));
    log("WARN", key, "serviceId-uudet",
      `${fresh.length} uutta serviceId:tä (${unclassified.length} ilman luokkaa): ` +
      fresh.slice(0, 6).map(s => `"${s}"`).join(", ") + (fresh.length > 6 ? " …" : "") +
      " → tarkista tunnistus ja päivitä baseline");
  } else {
    log("PASS", key, "serviceId-inventaario", `${sids.length} serviceId:tä, ei uusia (koul ${counts.koul} / loma ${counts.loma} / kausi ${counts.kausi} / viikonpaiva ${counts.viikonpaiva} / muu ${counts.muu})`);
  }
  baseline["__ehdotus_" + key] = sids; // ehdotus talteen raporttiin
  await sleep(QUERY_GAP_MS);

  // 2) käytäväpresetit. Presetin tunnus voi erota syötteestä vain erotinmerkillä ("192V" ja syötteessä "192_V",
  // Raasepori 6.-8.10.2026): sovellus tunnistaa molemmat, joten haku tehdään syötteen omalla muodolla.
  const invShorts = [...new Set((inv.routes || []).map(r => r.shortName).filter(Boolean))];
  const nrm = x => String(x).replace(/[\s_.\-]/g, "").toLowerCase();
  const rawOf = l => (invShorts.includes(l) ? l : (invShorts.find(x => nrm(x) === nrm(l)) || l));
  for (const corr of (cfg.corridors || [])) {
    const perLine = new Map(); // line -> {near, far, stops:Set}
    for (const cfgLine of corr.lines) {
      const line = rawOf(cfgLine);
      const d = await q(
        `query ($feeds: [String], $name: String) {
           routes(feeds: $feeds, name: $name) { shortName patterns {
             stops { gtfsId }
             near: tripsForDate(serviceDate: "${dNear}") { gtfsId }
             far: tripsForDate(serviceDate: "${dFar}") { gtfsId } } } }`,
        { feeds: [feed], name: line });
      // name-haku on osittainen → suodata täsmälliseen shortNameen
      const routes = (d.routes || []).filter(r => r.shortName === line);
      let near = 0, far = 0; const stops = new Set();
      for (const r of routes) for (const p of (r.patterns || [])) {
        near += (p.near || []).length; far += (p.far || []).length;
        if ((p.near || []).length) (p.stops || []).forEach(s => stops.add(s.gtfsId));
      }
      // Viikkoikkuna: vain jos tarkistuspäivänä 0 vuoroa (ks. weekRest)
      let nearWeek = false, farWeek = false;
      for (const which of ["near", "far"]) {
        if ((which === "near" ? near : far) > 0) continue;
        const days = weekRest(which === "near" ? dNear : dFar);
        await sleep(QUERY_GAP_MS);
        const w = await q(
          `query ($feeds: [String], $name: String) {
             routes(feeds: $feeds, name: $name) { shortName patterns {
               stops { gtfsId }
               ${days.map(x => `d${x}: tripsForDate(serviceDate: "${x}") { gtfsId }`).join("\n               ")} } } }`,
          { feeds: [feed], name: line });
        for (const r of (w.routes || []).filter(r => r.shortName === line)) for (const p of (r.patterns || [])) {
          const n = days.reduce((sum, x) => sum + (p["d" + x] || []).length, 0);
          if (which === "near") { near += n; if (n) (p.stops || []).forEach(s => stops.add(s.gtfsId)); }
          else far += n;
        }
        if (which === "near") nearWeek = near > 0; else farWeek = far > 0;
      }
      perLine.set(line, { near, far, stops, nearWeek });
      // Puuttuva tunnus erikseen (10.10.2026): Raaseporin "192V" muuttui syötteessä muotoon "192_V", ja
      // "0 vuoroa" olisi ohjannut etsimään aikataulua eikä tunnusta. Päivittäinen vahti: tests/datavahti.js.
      const pt = presettiTulos(routes.length > 0, near, far, line, dNear, dFar);
      if (pt) log(pt.level, key, `presetti ${corr.key}`, pt.syy);
      else if (nearWeek || farWeek) console.log(`  [${key}] presetti ${corr.key}: linja ${line} ajaa vain osan viikkoa (0 vuoroa ${nearWeek ? dNear : dFar}, viikolla ${nearWeek ? near : far})`);
      await sleep(QUERY_GAP_MS);
    }
    // parittainen yhteisten pysäkkien määrä (corridorNoShared-raja = 3)
    const lines = [...perLine.entries()].filter(([, v]) => v.near > 0);
    for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
      const shared = [...lines[a][1].stops].filter(s => lines[b][1].stops.has(s)).length;
      if (shared < 3) log("WARN", key, `presetti ${corr.key}`,
        `linjoilla ${lines[a][0]}+${lines[b][0]} vain ${shared} yhteistä pysäkkiä ${dNear} — käytävä ei koostu`);
    }
    const total = [...perLine.values()].reduce((n, v) => n + v.near, 0);
    if (total > 0 && ![...results.slice(-6)].some(r => r.city === key && r.check === `presetti ${corr.key}` && r.level !== "PASS"))
      log("PASS", key, `presetti ${corr.key}`, `${corr.lines.join("+")}: ${total} vuoroa ${dNear}` +
        `${[...perLine.entries()].filter(([, v]) => v.nearWeek).map(([l]) => ` (linja ${l} viikolta)`).join("")}, jaettu jakso OK`);
  }

  // 3) solmupysäkin pulssi. Viikkoikkuna kuten preseteillä: käsin sunnuntaina käynnistetty ajo osuu D+7:llä
  // sunnuntaihin, ja Kajaanin Kirkolla ei ole sunnuntailiikennettä (väärä FAIL 11.10.2026). Jos tarkistuspäivänä
  // on 0 lähtöä, verrataan koko viikkoja (D+7.. ja D+35..), ja FAIL vain jos koko viikko on tyhjä.
  const stopName = (cfg.centerStopNames || [])[0];
  if (stopName) {
    const stopCounts = async days => {
      const d = await q(
        `query ($name: String) { stops(name: $name) { gtfsId
           ${days.map(x => `d${x}: stoptimesForServiceDate(date: "${x}", omitNonPickups: true) { stoptimes { scheduledDeparture } }`).join("\n           ")} } }`,
        { name: stopName });
      // stops(name:) EI ole feed-scoped (PLAYBOOK) → suodata feed-prefiksillä
      const own = (d.stops || []).filter(s => s.gtfsId.startsWith(feed + ":"));
      return days.map(x => own.reduce((n, s) => n + (s["d" + x] || []).reduce((m, g) => m + (g.stoptimes || []).length, 0), 0));
    };
    // D+14 ja D+42 samassa kyselyssä: yksittäinen lomaviikko ei saa näyttää kausivaihdolta (pulssiTulos)
    const dNear14 = compact(plusDays(14)), dFar42 = compact(plusDays(42));
    let [n7, n14, f35, f42] = await stopCounts([dNear, dNear14, dFar, dFar42]);
    const week = Math.max(n7, n14) === 0;
    if (week) {
      await sleep(QUERY_GAP_MS);
      const rest = await stopCounts([...weekRest(dNear), ...weekRest(dFar)]);
      n7 += rest.slice(0, 6).reduce((a, b) => a + b, 0);
      f35 += rest.slice(6).reduce((a, b) => a + b, 0);
    }
    const when = d => week ? `viikolla ${d}-` : d;
    // Viikkotilassa n7 ja f35 ovat viikon summia ja n14 on 0, joten lomaviikko-merkintää ei näytetä (PR #170 katselmus 14.11.2026).
    const p = pulssiTulos(n7, n14, f35, f42);
    const near = Math.max(n7, n14), far = Math.max(f35, f42);
    if (p.level === "FAIL") log("FAIL", key, "solmupysäkki", `"${stopName}" 0 lähtöä ${when(dNear)}`);
    else if (p.level === "WARN")
      log("WARN", key, "solmupysäkki", `"${stopName}" ${near} lähtöä ${when(dNear)} → ${far} lähtöä ${when(dFar)} — kausivaihto tulossa`);
    else log("PASS", key, "solmupysäkki", `"${stopName}" ${near} → ${far} lähtöä${week ? ` viikolla (${dNear} ei lähtöjä)` : ""}, vakaa${p.lomaviikko && !week ? " (lomaviikko?)" : ""}`);
  }

  // 4) keskusterminaalien (#/laiturit) nimihaku elää. CONFIG.hubs[].name on ALKUOSAHAKU
  // feedin pysäkkinimiin, joten kausivaihto voi viedä terminaalin nimen alta ja
  // laiturinäkymä jäisi tyhjäksi ilman virhettä. FAIL jos 0 osumaa, WARN jos alle 2
  // (laiturinäkymä yhdestä pysäkistä ei kerro laitureista mitään).
  for (const hub of (cfg.hubs || [])) {
    await sleep(QUERY_GAP_MS);
    const d = await q(
      `query ($name: String!) { stops(name: $name) { gtfsId platformCode routes { gtfsId } } }`,
      { name: hub.name });
    const own = (d.stops || [])
      .filter(s => s.gtfsId.startsWith(feed + ":") && (s.routes || []).length);
    const plats = own.filter(s => s.platformCode).length;
    if (!own.length) log("FAIL", key, `laituriryhmä ${hub.key}`,
      `"${hub.name}" ei osu yhteenkään pysäkkiin jolla on linjoja — nimi muuttunut feedissä?`);
    else if (own.length < 2) log("WARN", key, `laituriryhmä ${hub.key}`,
      `"${hub.name}" vain ${own.length} pysäkki — laiturinäkymä ei enää näytä laitureita`);
    else log("PASS", key, `laituriryhmä ${hub.key}`,
      `"${hub.name}" ${own.length} pysäkkiä (${plats} platformCodea)`);
  }
}

if (require.main === module) (async () => {
  const configs = extractConfigs();
  const cityFilter = process.argv.slice(2);
  const cities = Object.keys(configs).filter(k => !cityFilter.length || cityFilter.includes(k));
  const unknown = cityFilter.filter(k => !configs[k]);
  if (unknown.length) { console.error("tuntematon kaupunki: " + unknown.join(", ")); process.exit(2); }

  const baseline = fs.existsSync(BASELINE_PATH) ? JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8")) : {};
  const feedsByRouter = {}; // täytetään laiskasti per router (waltti / finland)
  const dNear = compact(plusDays(7)), dFar = compact(plusDays(35));
  console.log(`kausivalidointi: ${cities.length} kaupunkia, päivät ${dNear} / ${dFar}, proxy ${PROXY}`);

  for (const key of cities) {
    try { await runCity(key, configs[key], feedsByRouter, baseline, dNear, dFar); }
    catch (e) { log("FAIL", key, "ajo", "keskeytyi: " + e.message); }
    await sleep(CITY_GAP_MS);
  }

  // Raportti + baseline-ehdotus (workflow lataa artefaktina; baseline päivitetään
  // käsin committina kun uudet serviceId:t on katsottu läpi — ei automaattisesti,
  // ettei vahti hyväksy omaa poikkeamaansa)
  const proposal = {};
  for (const k of Object.keys(baseline)) if (k.startsWith("__ehdotus_")) proposal[k.replace("__ehdotus_", "")] = baseline[k];
  fs.writeFileSync(REPORT_PATH, JSON.stringify({ ajettu: new Date().toISOString(), dNear, dFar, results, baselineEhdotus: proposal }, null, 2));
  console.log(`\nYHTEENVETO: ${results.filter(r => r.level === "PASS").length} PASS / ${warns} WARN / ${fails} FAIL`);
  console.log("raportti: " + REPORT_PATH);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error("kausivalidointi kaatui: " + e.message); process.exit(2); });

module.exports = { classify, pulssiTulos, hinnastoTulos, poikkeusTulos, presettiTulos, extractConfigs, extractFaresInEffect, areaRouteIds, tripServiceId };   // extractConfigs: myös tests/datavahti.js
