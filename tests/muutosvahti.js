#!/usr/bin/env node
// Muutosvahti: mitkä pysäkkijulisteet pitää tulostaa uudelleen.
//
// Reittiopas vastaa kysymykseen "miten pääsen A:sta B:hen". Tämä vastaa kaupungin omaan
// kysymykseen "mitkä katoksissa roikkuvat julisteet ovat vanhentuneet tai vanhenemassa".
// Nykyinen toimintatapa kaupungeissa on, että joku päättelee sen käsin kausivaihdoksen
// alla. Vahti laskee jokaiselle kaupungin pysäkille julisteen sisällön tunnisteen
// (lähdöt edustavana arkipäivänä, lauantaina ja sunnuntaina) kahdelle horisontille:
//   near = ensi viikko (D+7..)  = se aikataulu jonka juliste tänään tulostettuna näyttää
//   far  = neljä viikkoa myöhemmin (D+35..) = tuleeko muutos
// ja vertaa lisäksi near-tunnistetta edellisen ajon tunnisteeseen:
//   tulossa   = near != far        → juliste vanhenee ennen far-päivää (tulosta far-päivän jälkeen)
//   muuttunut = near != edellinen  → viime ajon jälkeen julisteen sisältö vaihtui (tulosta nyt)
//
// Yksi viikko ei riitä kummassakaan päässä: ensimmäinen koeajo (Vaasa 2.9.2026) osoitti 274/545
// pysäkin "muuttuvan" 13.10., joka on syyslomaviikko, eli yhden viikon poikkeus jonka juliste jo
// hoitaa koulupäivälohkoillaan. Siksi kumpikin horisontti mitataan KAHDELTA peräkkäiseltä viikolta:
// tila on vakaa vasta kun kaksi viikkoa ovat samat, ja muutos on "tulossa" vain kun vakaa uusi
// tila eroaa vakaasta nykytilasta. Yhden viikon poikkeamat raportoidaan erikseen (poikkeusviikko).
// Kaksi poikkeusta (7.12.2026): jouluviikot eivät todista uutta tilaa (jouluviikko), ja kun syötteestä puuttuu uusi
// kausi, tyhjät viikot ovat tuntemattomia eivätkä muutos (puuttuvaKausi, raportissa kausiPuuttuu ja kausiLoppuu).
// Kun vain osa vuoroista puuttuu (kevään kouluvuorot tai kokonainen linja), pysäkki on tarkistettava eikä muuttuva
// (puuttuvatVuorot, raportissa tarkista ja puuttuvat).
//
// Tulos kirjoitetaan docs/muutosvahti/<city>.json (sovellus lukee sen tulostekeskuksen
// Muutosvahti-välilehdelle ja etusivun nostoon) ja docs/muutosvahti/index.json (yhteenveto).
// Edellisen ajon tunnisteet luetaan samasta tiedostosta, joten historia kulkee repossa mukana.
//
// Ajo: node tests/muutosvahti.js [cityKey ...]   (oletus: kaikki CONFIGS-kaupungit)
// Kiintiökuri: aliasniputus 40 pysäkkiä per kysely, tauot kyselyjen ja kaupunkien välissä,
// 429 → jäähdytys. Lahti (~1 000 pysäkkiä) on noin 80 kyselyä.
//
// Sama lähtöjen poimintasääntö kuin julisteessa (stopPosterBlocks): pelkkä jättö
// (pickupType NONE) ja vuoron viimeinen pysäkki eivät ole lähtöjä.
//
// Aluerajatut kaupungit (CONFIG.areaScoped, Inkoo): feed on koko maan syöte, joten pysäkit
// rajataan kunnan alueeseen (ks. areaSelection). Muiden kaupunkien pysäkkijoukko on ennallaan:
// feedin linjojen patternien pysäkit.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PROXY = process.env.PROXY || "https://lsl-aikataulut-proxy.veikkoville.workers.dev/";
const CITY_GAP_MS = +(process.env.CITY_GAP_MS || 8000);
const QUERY_GAP_MS = +(process.env.QUERY_GAP_MS || 1200);
const CHUNK = +(process.env.CHUNK || 40);
const OUT_DIR = process.env.OUT_DIR || path.join(__dirname, "..", "docs", "muutosvahti");

const sleep = ms => new Promise(r => setTimeout(r, ms));

// --- CONFIGS luetaan index.html:stä (sama totuus kuin tuotteessa; kopio kausivalidointi.js:stä) ---
function extractConfigs() {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const start = html.indexOf("const CONFIGS = {");
  if (start < 0) throw new Error("CONFIGS-lohkoa ei löytynyt index.html:stä");
  const open = html.indexOf("{", start);
  let depth = 0, i = open, mode = null;
  for (; i < html.length; i++) {
    const c = html[i], n = html[i + 1];
    if (mode === "line") { if (c === "\n") mode = null; continue; }
    if (mode === "block") { if (c === "*" && n === "/") { mode = null; i++; } continue; }
    if (mode) { if (c === "\\") { i++; continue; } if (c === mode) mode = null; continue; }
    if (c === "/" && n === "/") { mode = "line"; i++; continue; }
    if (c === "/" && n === "*") { mode = "block"; i++; continue; }
    if (c === '"' || c === "'" || c === "`") { mode = c; continue; }
    if (c === "{") depth++;
    if (c === "}") { depth--; if (depth === 0) break; }
  }
  if (depth !== 0) throw new Error("CONFIGS-lohkon sulut eivät täsmää");
  const configs = new Function("return (" + html.slice(open, i + 1) + ")")();
  if (Object.keys(configs).length < 10 || !configs.lahti) throw new Error("CONFIGS-poiminta epäilyttävä");
  return configs;
}

async function gql(query, variables, router) {
  const target = router && router !== "waltti"
    ? PROXY + (PROXY.includes("?") ? "&" : "?") + "router=" + encodeURIComponent(router) : PROXY;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(target, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Origin": "https://demo.reittari.fi" },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 429) {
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

const compact = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// --- Juhlapyhät ja aattopäivät, joina ajetaan poikkeusliikennettä ---
// Pyhäpäivä ei kelpaa edustavaksi päiväksi eikä muutospäiväksi. Löydös 19.10.2026: 18.10. ajon nykytilan viikon
// lauantai oli pyhäinpäivä la 31.10. (sunnuntailiikenne), ja vahti tulkitsi paluun tavalliseen lauantaihin
// muutokseksi "7.11. alkaen" noin 1 370 pysäkillä (Kouvola, Mikkeli, Kotka, Pori, Oulu).
function easter(y) { // gregoriaaninen pääsiäispäivä (anonyymi algoritmi)
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
const pyhaVuodet = new Map();
function pyhapaivat(y) {
  if (pyhaVuodet.has(y)) return pyhaVuodet.get(y);
  const p = new Set([`${y}-01-01`, `${y}-01-06`, `${y}-05-01`, `${y}-12-06`, `${y}-12-24`, `${y}-12-25`, `${y}-12-26`, `${y}-12-31`]);
  const e = easter(y);
  for (const n of [-2, 0, 1, 39]) p.add(addDays(e, n)); // pitkäperjantai, pääsiäispäivä, 2. pääsiäispäivä, helatorstai
  const viikonpaiva = (alku, loppu, w) => { for (let d = alku; d <= loppu; d = addDays(d, 1)) if (new Date(d + "T12:00:00").getDay() === w) return d; };
  p.add(viikonpaiva(`${y}-06-19`, `${y}-06-25`, 5)); // juhannusaatto
  p.add(viikonpaiva(`${y}-06-20`, `${y}-06-26`, 6)); // juhannuspäivä
  p.add(viikonpaiva(`${y}-10-31`, `${y}-11-06`, 6)); // pyhäinpäivä
  // Äitienpäivä ja isänpäivä (toinen sunnuntai toukokuussa ja marraskuussa) eivät ole pyhiä, mutta feedit ajavat niinä
  // lisävuoroja: Kotkassa su 8.11.2026 linjan 19 lisälähtö, joka teki 61 pysäkin "muutoksen 15.11." 18.10. ajossa.
  p.add(viikonpaiva(`${y}-05-08`, `${y}-05-14`, 0));
  p.add(viikonpaiva(`${y}-11-08`, `${y}-11-14`, 0));
  pyhaVuodet.set(y, p);
  return p;
}
const onPyha = isoPvm => pyhapaivat(+String(isoPvm).slice(0, 4)).has(String(isoPvm).slice(0, 10));

// Edustavat päivät: ensimmäinen tiistai joka on vähintään D+7 päässä, ja saman viikon la/su.
// Tiistai, koska maanantai ja perjantai kantavat useimmin poikkeuksia (feedit koodaavat
// perjantain yövuorot ja maanantain päättyvät palvelut erikseen, ks. 23.8.2026 löydös).
// Pyhäpäivälle osuva edustava päivä korvataan saman viikonpäivän pyhättömällä päivällä: nykytilan viikolla (W1)
// viikkoa aiemmin, muilla viikoilla viikkoa myöhemmin. W2 eteenpäin, koska W2:lla alkava muutos jatkuu W3:lla:
// taaksepäin korvattu W2 sekoittaisi vanhan ja uuden (Lahti linja 28 alkaa ma 2.11., isänpäivä su 8.11. -> su 1.11.
// olisi tehnyt 54 pysäkistä poikkeusviikon). Viikon ankkuri (tue) ei muutu, joten voimaantulopäivän laskenta
// (changeDates) käyttää edelleen oikeaa viikkoa; korvatut päivät ovat kentässä korvattu.
function representativeDays(offsetDays, alusta = new Date()) {
  const d = new Date(alusta); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + offsetDays);
  while (d.getDay() !== 2) d.setDate(d.getDate() + 1);
  const tue = new Date(d), sat = new Date(d), sun = new Date(d);
  sat.setDate(sat.getDate() + 4); sun.setDate(sun.getDate() + 5);
  const suunta = offsetDays < 14 ? -7 : 7;
  const korvattu = {};
  const days = { tue, sat, sun };
  for (const k of ["tue", "sat", "sun"]) {
    const alku = iso(days[k]);
    let x = new Date(days[k]);
    for (let n = 0; n < 3 && onPyha(iso(x)); n++) x.setDate(x.getDate() + suunta);
    if (iso(x) !== alku) { korvattu[k] = { pyha: alku, tilalla: iso(x) }; days[k] = x; }
  }
  return { tue, sig: days, korvattu };
}

const hm = s => `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;

// Pysäkin lähdöt yhdelle palvelupäivälle: sama poimintasääntö kuin julisteessa.
function departuresOf(stopNode) {
  const out = [];
  for (const sp of (stopNode?.stoptimesForServiceDate || [])) {
    const nStops = (sp.pattern?.stops || []).length;
    for (const st of (sp.stoptimes || [])) {
      if (st.pickupType === "NONE") continue;
      if (nStops && st.stopPositionInPattern === nStops - 1) continue;
      const r = st.trip?.route?.shortName || "";
      out.push(`${r}|${st.headsign || st.trip?.tripHeadsign || ""}|${hm(st.scheduledDeparture)}`);
    }
  }
  return [...new Set(out)].sort();
}

const tiiviste = s => crypto.createHash("sha1").update(s).digest("hex").slice(0, 12);

// Aliasniputettu haku: 40 pysäkkiä × 3 päivää yhdessä kyselyssä per horisontti.
async function signaturesFor(stopIds, days, router) {
  const sigs = new Map(); // id -> { hash, n, lines, teksti }
  for (let i = 0; i < stopIds.length; i += CHUNK) {
    const ids = stopIds.slice(i, i + CHUNK);
    const vars = {};
    const parts = ids.map((id, k) => {
      vars["i" + k] = id;
      return ["tue", "sat", "sun"].map(dk =>
        `s${k}${dk}: stop(id: $i${k}) { stoptimesForServiceDate(date: "${compact(days[dk])}") {
           pattern { stops { gtfsId } }
           stoptimes { scheduledDeparture pickupType stopPositionInPattern headsign trip { tripHeadsign route { shortName } } } } }`).join("\n");
    }).join("\n");
    const varDefs = ids.map((_, k) => `$i${k}: String!`).join(", ");
    const data = await gql(`query (${varDefs}) { ${parts} }`, vars, router);
    ids.forEach((id, k) => {
      const lines = new Set();
      let n = 0;
      const text = ["tue", "sat", "sun"].map(dk => {
        const deps = departuresOf(data[`s${k}${dk}`]);
        n += deps.length;
        deps.forEach(d => { const r = d.split("|")[0]; if (r) lines.add(r); });
        return dk + ":" + deps.join(",");
      }).join("\n");
      sigs.set(id, { hash: tiiviste(text), n, lines: [...lines].sort(), teksti: text });
    });
    await sleep(QUERY_GAP_MS);
  }
  return sigs;
}

const addDays = (isoPvm, n) => { const d = new Date(isoPvm + "T12:00:00"); d.setDate(d.getDate() + n); return iso(d); };

// Pysäkin ensimmäinen muutospäivä viikonpäivittäin. Jokaiselle viikonpäivälle: vanha arvo = nykytilan viikko,
// uusi arvo = kaukoviikko (vahvistettu seuraavalta viikolta). Muutospäivä = ensimmäinen saman viikonpäivän päivä,
// jonka lähdöt ovat uusi arvo ja jonka jälkeen vanha arvo ei enää palaa. Päivä, joka ei ole kumpikaan (syysloma,
// pyhäpäivä, poikkeuslauantai), ei ratkaise mitään. Todennetut tapaukset 27.9.2026: Lahti linja 28 alkaa ma 2.11.;
// Kuopio ma 12.10. (lähdöt minuutin aiemmin); Joensuu syysloma 12.-18.10. ja muutos 19.10.; Oulu syysloma 19.-23.10.
// näytti uudelta tilalta, mutta 26.10. palasi vanhaan (muutos 2.11.); pyhäinpäivä la 31.10. ei ole muutos.
// Palauttaa aikaisimman muutospäivän (iso) tai null, jos yhtäkään viikonpäivää ei voitu todentaa.
// Pyhäpäivä (onPyha) ei ole vanha eikä uusi arvo eikä muutospäivä: jos nykytilan viikon päivä on pyhä, vanha arvo
// luetaan viikkoa aiemmin (changeDates hakee sen), muuten viikkoa myöhemmin; pyhänä kaukopäivänä uusi arvo luetaan
// pelkästä pyhättömästä kaukopäivästä. Todennettu 19.10.2026: nykytilan la 31.10. pyhäinpäivä ei saa tuottaa muutosta 7.11.
function firstChangeDay(lahdot, vanhaMa, uusiMa, uusi2Ma, pyha = onPyha) {
  let paras = null;
  const arvo = d => (d && !pyha(d) ? lahdot.get(d) : undefined);
  for (let i = 0; i < 7; i++) {
    const v0 = addDays(vanhaMa, i);
    const vanhaPvm = !pyha(v0) ? v0 : [addDays(v0, -7), addDays(v0, 7)].find(d => !pyha(d) && lahdot.get(d) !== undefined);
    const u1 = addDays(uusiMa, i), u2 = addDays(uusi2Ma, i);
    const vanha = arvo(vanhaPvm);
    let uusi = arvo(u1), uusi2 = arvo(u2);
    if (pyha(u1)) uusi = uusi2; else if (pyha(u2)) uusi2 = uusi;
    if (vanha === undefined || uusi === undefined || uusi !== uusi2 || uusi === vanha) continue;
    const paivat = [];
    for (let d = addDays(v0, 7); d <= u1; d = addDays(d, 7)) if (!pyha(d)) paivat.push(d);
    for (let k = 0; k < paivat.length; k++) {
      if (lahdot.get(paivat[k]) !== uusi) continue;
      if (paivat.slice(k + 1).some(d => lahdot.get(d) === vanha)) continue;
      if (!paras || paivat[k] < paras) paras = paivat[k];
      break;
    }
  }
  return paras;
}

// Lähdöt päivittäin (sama poimintasääntö kuin julisteessa), aliasniputettuna: enintään CHUNK pysäkkiä ja
// noin 3 x CHUNK aliasta kyselyä kohden, kuten signaturesFor.
async function dailyDepartures(stopIds, dates, router) {
  const out = new Map(stopIds.map(id => [id, new Map()]));
  for (let a = 0; a < stopIds.length; a += CHUNK) {
    const ids = stopIds.slice(a, a + CHUNK);
    const PER = Math.max(1, Math.floor((CHUNK * 3) / ids.length));
    for (let i = 0; i < dates.length; i += PER) {
      const ds = dates.slice(i, i + PER);
      const vars = {};
      const parts = ids.map((id, k) => {
        vars["i" + k] = id;
        return ds.map((d, j) => `s${k}_${j}: stop(id: $i${k}) { stoptimesForServiceDate(date: "${d.replace(/-/g, "")}") {
             pattern { stops { gtfsId } }
             stoptimes { scheduledDeparture pickupType stopPositionInPattern headsign trip { tripHeadsign route { shortName } } } } }`).join("\n");
      }).join("\n");
      const varDefs = ids.map((_, k) => `$i${k}: String!`).join(", ");
      const data = await gql(`query (${varDefs}) { ${parts} }`, vars, router);
      ids.forEach((id, k) => ds.forEach((d, j) => out.get(id).set(d, departuresOf(data[`s${k}_${j}`]).join(","))));
      await sleep(QUERY_GAP_MS);
    }
  }
  return out;
}

// Voimaantulopäivä jokaiselle muuttuvalle pysäkille (otanta ei riitä: Kuopiossa 27.9. osa pysäkeistä muuttui ma 12.10.
// ja osa 19.10.). Lähdöt haetaan päivittäin nykytilan viikon maanantaista kaukoviikkoa seuraavan viikon sunnuntaihin.
// Nykytilan viikko on W2, jos W1 on poikkeusviikko (poikkeus "near"), muuten W1. Jouluviikkojen yli säilytetyn nykytilan
// (sailytetyt) viikko on viimeinen viikko ennen jouluviikkoja: W1 ja W2 ovat silloin loma-ajan vuoroja.
async function changeDates(changed, near, near2, far, router, sailytetyt = new Set()) {
  const ma = tue => addDays(iso(tue), -1);
  const nearMa = ma(near.tue), near2Ma = ma(near2.tue), farMa = ma(far.tue), far2Ma = addDays(farMa, 7);
  const ennenJoulua = changed.some(r => sailytetyt.has(r.id)) ? viikkoEnnenJoulua(nearMa) : nearMa;
  const dates = [];
  // Viikko ennen nykytilan viikkoa mukaan vain pyhäpäivien takia: pyhän vanha arvo luetaan viikkoa aiemmin.
  for (let d = addDays(ennenJoulua, -7); d <= addDays(far2Ma, 6); d = addDays(d, 1))
    if (d >= ennenJoulua || onPyha(addDays(d, 7))) dates.push(d);
  const lahdot = await dailyDepartures(changed.map(r => r.id), dates, router);
  for (const r of changed) {
    const d = firstChangeDay(lahdot.get(r.id), sailytetyt.has(r.id) ? ennenJoulua : r.poikkeus === "near" ? near2Ma : nearMa, farMa, far2Ma);
    if (d) { r.voimaan = d; r.voimaanTarkka = true; }
    else { r.voimaan = iso(far.tue); r.voimaanTarkka = false; }
  }
}

// Vakaa nykytila ja poikkeusviikko lähiviikoista W1 (n1) ja W2 (n2), kaukoviikoista W5 (f1) ja W6 (f2)
// sekä edellisen ajon nykytilasta (prev = tunniste). Palauttaa { base, poikkeus }.
function classifyNear(n1, n2, f1, f2, prev) {
  const same = (a, b) => !!(a && b && a.hash === b.hash);
  if (same(n1, n2)) return { base: n1, poikkeus: "" };
  // W1 ja W2 eroavat. Edellisen ajon nykytila ratkaisee ensin, kumpi on voimassa: viime viikon ajon
  // W2 on tämän ajon W1. Todennettu 27.9.2026 Joensuussa: W1 = nykytila, W2 13.10. = syysloma,
  // uusi aikataulu 19.10. alkaen; vanha sääntö oletti W1:n poikkeukseksi ja käski tulostaa heti.
  if (prev && n1 && n1.hash === prev) {
    // W2 on joko pysyvän muutoksen alku (W2 = vakaa kaukotila) tai poikkeusviikko.
    return { base: n1, poikkeus: same(f1, f2) && same(n2, f1) ? "" : "near2" };
  }
  if (prev && n2 && n2.hash === prev) return { base: n2, poikkeus: "near" };
  // Ilman edellistä ajoa: nykytila on se joka toistuu kaukopäässä; toinen on poikkeusviikko.
  // Ilman kaukopään tukea oletetaan W1 poikkeavaksi (kuten ennen).
  if (same(n2, f1) || same(n2, f2)) return { base: n2, poikkeus: "near" };
  if (same(n1, f1) || same(n1, f2)) return { base: n1, poikkeus: "near2" };
  return { base: n2, poikkeus: "near" };
}

// Jouluviikko: viikko, jonka tiistai on 21.12.-6.1. Koulujen joululoma kestää 2-3 viikkoa, joten kaksi samanlaista
// viikkoa ei silloin todista uutta aikataulua. Ajo 22.11.2026 (W5 29.12., W6 5.1.) näytti Porissa 677/1074 ja Raaseporissa
// 422/424 pysäkkiä "tulossa", ja viikkoa myöhemmin luvut olivat 0. Simuloitu ajo 13.12.2026 (W1 22.12., W2 29.12.):
// Porissa 703 pysäkkiä "tulosta nyt". Loma-ajan vuorot ovat julisteessa omana lohkonaan.
const jouluviikko = ti => { const kkpv = String(ti).slice(5, 10); return kkpv >= "12-21" || kkpv <= "01-06"; };

// Viimeisen jouluviikkoja edeltävän viikon maanantai. ma = viikon W1 maanantai.
function viikkoEnnenJoulua(ma) {
  let d = ma;
  while (jouluviikko(addDays(d, 1))) d = addDays(d, -7);
  return d;
}

// Puuttuva kausi: syötteessä ei ole vielä uuden kauden vuoroja, joten loppupään viikot ovat tyhjiä koko kaupungissa.
// lahtopysakit = montako pysäkkiä, jolla on lähtöjä, viikoilla [W1, W2, W5, W6]; edellisia = edellisen raportin pysäkkimäärä.
// Palauttaa ensimmäisen puuttuvan viikon indeksin (sen jälkeen kaikki tyhjiä) tai -1. Yksikin lähtö viikolla riittää
// siihen, ettei viikko puutu. Ajo 6.12.2026: Salo 859/859 ja Kotka 802/802 pysäkkiä "tulossa", koska tyhjä W5 = tyhjä W6.
function puuttuvaKausi(lahtopysakit, edellisia = 0) {
  if (Math.max(edellisia, ...lahtopysakit) < 10) return -1;
  let i = lahtopysakit.length;
  while (i && !lahtopysakit[i - 1]) i--;
  return i < lahtopysakit.length ? i : -1;
}

// Nykytila ja poikkeusviikko. v = viikkojen tunnisteet { n0 (tämä viikko, vain kun kausi puuttuu), n1, n2, f1, f2 },
// prev = edellisen ajon tunniste, rivi = edellisen raportin pysäkkirivi, loma = { n0, n1, n2 } jouluviikot,
// puuttuu = puuttuvaKausi löysi puuttuvan viikon. Säilytetty nykytila = edellisen raportin tila: ei "muuttunut".
function nykytila({ n0, n1, n2, f1, f2 }, { prev, rivi, loma = {}, puuttuu = false } = {}) {
  const same = (a, b) => !!(a && b && a.hash === b.hash), on = x => !!(x && x.n);
  const vanha = prev && rivi ? { hash: prev, n: rivi.depsNear || 0, lines: rivi.lines || [] } : null;
  if (!puuttuu) {
    const r = classifyNear(n1, n2, f1, f2, prev), b = r.base;
    // Jouluviikon tila on uusi nykytila vain, jos se jatkuu kaukoviikoilla.
    if (vanha && b && b.hash !== prev && loma[b === n1 ? "n1" : "n2"] && !same(b, f1) && !same(b, f2)) return { base: vanha, poikkeus: "near", sailytetty: true };
    return r;
  }
  // Kausi puuttuu: tyhjä viikko on tuntematon, ei tila. Kotkassa 6.12.2026 tyhjä W2 täsmäsi tyhjiin kaukoviikkoihin, ja 178
  // pysäkkiä merkittiin poistuneiksi, vaikka niillä oli lähtöjä 15.12. Uusi nykytila hyväksytään vain kahdesta samanlaisesta
  // viikosta, joista kumpikaan ei ole jouluviikko; tyhjä tila vain tästä ja ensi viikosta (pysäkki ei ole enää käytössä).
  const poikkeus = base => (on(n1) && !same(n1, base) ? "near" : on(n2) && !same(n2, base) ? "near2" : "");
  const tulos = base => ({ base, poikkeus: poikkeus(base) });
  const ennallaan = [n1, n2].find(x => on(x) && x.hash === prev);
  if (ennallaan) return tulos(ennallaan);
  if (same(n0, n1) && !loma.n0 && !loma.n1) return tulos(n1);
  if (on(n1) && same(n1, n2) && !loma.n1 && !loma.n2) return tulos(n1);
  const base = vanha || [n0, n1, n2].find(on) || null;
  return base ? tulos(base) : { base: null, poikkeus: "" };
}

// --- Puuttuvat vuorot ---
// Aineistosta voi puuttua osa uuden kauden vuoroista. Silloin kaukoviikot eivät ole tyhjiä, eikä puuttuvaKausi huomaa mitään.
// Joensuu 6.12.2026: kevätlukukauden kouluvuorot puuttuivat (viimeinen ajopäivä 22.12.), vaikka kaupungin talvikausi jatkuu
// kesäkuuhun, ja vahti ilmoitti 726/1599 pysäkin muuttuvan. Aineistosta ei näe, lakkaako vuoro vai puuttuuko se vielä. Siksi pysäkki,
// jolta vain katoaa tällaisia vuoroja eikä mitään tule tilalle, ei ole "tulossa" eikä "muuttunut", vaan rivi saa kentän
// puuttuvat (linjat) ja kehotuksen tarkistaa. Merkintä on voimassa 28 vrk viimeisestä ajopäivästä (rivi.tiedossa). Sen jälkeen
// vuorot katsotaan lakanneiksi, ja pysäkki on "muuttunut" tai "poistunut" kuten muutkin.
const PUUTTUVA_SAILYY_PV = 28;
const TYHJA = tiiviste("tue:\nsat:\nsun:"); // pysäkki ilman lähtöjä

// Päivän lähdöt listaksi. Määränpäässä voi olla pilkku, joten jako tehdään vain kellonajan jälkeen.
const lahtolista = s => (s ? s.split(/(?<=\|\d\d:\d\d),/) : []);
// Tunnisteen teksti joukoksi, jossa lähtö on muotoa "tue 9|Utra|07:45".
const lahtojoukko = teksti => new Set(teksti.split("\n").flatMap(r => lahtolista(r.slice(4)).map(d => r.slice(0, 3) + " " + d)));
const linjat = xs => [...new Set(xs)].sort((a, b) => a.localeCompare(b, "fi", { numeric: true }));

// Arkipäivä koulujen joululomalta (27.12.-5.1.) päivien alku ja loppu välistä, mieluiten tiistai. Ei joululomaa välissä -> null.
function lomapaiva(alku, loppu) {
  const paivat = [];
  for (let d = alku.slice(0, 4) + "-12-27", n = 0; n < 10; n++, d = addDays(d, 1)) {
    const vp = new Date(d + "T12:00:00").getDay();
    if (d > alku && d < loppu && vp > 0 && vp < 6 && !onPyha(d)) paivat.push({ d, vp });
  }
  return (paivat.find(x => x.vp === 2) || paivat[0])?.d || null;
}

// Vertaa nykytilan ja kaukoviikon lähtöjä linjoittain. Linjalta puuttuu vuoroja, kun siltä vain katoaa lähtöjä ja joko koko linja
// katoaa kaupungista (lakanneet) tai kadonneet ovat kouluvuoroja: pelkkiä tiistain lähtöjä, joista vähintään puolet ei aja
// joululoman arkena (loma = lomapäivän lähdöt, null = ei joulua välissä). Kaikilta sitä ei vaadita, koska lomalla voi ajaa eri vuoro
// samaan aikaan (Joensuu linja 203, 1/3 lähdöistä). Kaukoviikko on silloin koulujen kevätlukukautta.
// Palauttaa { puuttuvat: Map linja -> kadonneet lähdöt ilman viikonpäivää, vain: muuta eroa ei ole }.
function puuttuvatVuorot(nyt, kauko, loma, lakanneet) {
  const linja = d => d.slice(4, d.indexOf("|")), pois = new Map(), uudet = new Set();
  for (const d of nyt) if (!kauko.has(d)) pois.set(linja(d), [...(pois.get(linja(d)) || []), d]);
  for (const d of kauko) if (!nyt.has(d)) uudet.add(linja(d));
  const koulu = ds => !!loma && ds.every(d => d.startsWith("tue ")) && ds.filter(d => !loma.has(d.slice(4))).length * 2 >= ds.length;
  const puuttuvat = new Map([...pois].filter(([l, ds]) => l && !uudet.has(l) && (lakanneet.has(l) || koulu(ds))).map(([l, ds]) => [l, new Set(ds.map(d => d.slice(4)))]));
  return { puuttuvat, vain: !uudet.size && puuttuvat.size > 0 && puuttuvat.size === pois.size };
}

// Onko edellisen raportin rivin merkintä puuttuvista vuoroista vielä voimassa?
const merkintaVoimassa = (rivi, tanaan) => !!(rivi?.puuttuvat?.length && rivi.tiedossa && addDays(rivi.tiedossa, PUUTTUVA_SAILYY_PV) >= tanaan);

// W1:n pyhäkorvaus menee viikkoa taaksepäin, joten viikon alussa alkava pysyvä muutos näkyy vain W2:ssa ja
// luokittuisi poikkeusviikoksi (ajo 25.10.2026: Lahti linja 28 alkaa ma 2.11., su 8.11. -> su 1.11., 54 pysäkkiä).
// nAlt = W1 korvatut päivät viikkoa eteenpäin (= W2:n vastaavat päivät). Jos W1 ja W2 eroavat vain korvatun päivän
// takia (nAlt = W2), W1:ksi otetaan nAlt; muuten W1 ennallaan, joten aito yhden viikon poikkeus säilyy.
function w1Valinta(n1, nAlt, n2) {
  if (n1 && n2 && nAlt && n1.hash !== n2.hash && nAlt.hash === n2.hash) return nAlt;
  return n1;
}

// Onko edellinen ajo tehty ilman pyhäsääntöä niin, että sen lähiviikkojen (W1, W2) edustavissa päivissä oli pyhä?
// Silloin sen nykytila voi olla pyhäviikon tunniste, ja runCity kääntää sen pyhättömäksi tai jättää pois.
function prevPyhaviikko(prev) {
  if (!prev || prev.pyhasaanto || !prev.paivat) return false;
  const p = prev.paivat;
  const n2 = p.near2;
  const paivat = [p.near?.tue, p.near?.sat, p.near?.sun, n2, n2 && addDays(n2, 4), n2 && addDays(n2, 5)].filter(Boolean);
  return paivat.some(onPyha);
}

// --- Aluerajaus (CONFIG.areaScoped) ---
// Valtakunnallinen feed (Inkoossa MATKA, koko Suomi) ei rajaa kuntaa: "feedin linjojen pysäkit" olisi koko
// maa. Pysäkkijoukko = kaikki kunnan alueen (index.html: inMunicipality, area.rect + area.polygon) oman feedin
// tai lisäfeedin (extraFeeds, esim. lossi) pysäkit, joilla on vähintään yksi CONFIG.modes-kulkutavan linja;
// lähdöttömät putoavat myöhemmin kuten muissakin kaupungeissa. Julisteen voi tulostaa jokaiselle kunnan
// pysäkille, joten linjalistan vähimmäispysäkkisääntö (area.minStops, sovelluksen areaRouteIds) EI rajaa tätä
// joukkoa: Inkoossa se pudottaisi tien 25 kuusi pysäkkiä (linjat 112, 115, 291), joilla on lähtöjä (päätös
// 29.9.2026: ylimääräinen pysäkki maksaa vähemmän kuin puuttuva). Junapysäkit eivät ole mukana (junat eivät
// ole pysäkkijulisteella), eivätkä kunnan ulkopuoliset pysäkit (linjan 192 pysäkit Helsingissä). Toisin kuin
// sovellus, tyhjä joukko ei palaa pelkkään suorakaiteeseen vaan heittää: vahti ei saa raportoida väärää
// pysäkkijoukkoa ehjänä.

// Ray casting, kopio index.html:n pointInRing-funktiosta. ring = [[lon, lat], ...].
function pointInRing(lat, lon, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Sovelluksen inMunicipality: suorakaide (area.rect) ja kunnan raja (area.polygon).
function inMunicipality(lat, lon, area) {
  if (lat == null || lon == null) return false;
  const r = area?.rect;
  if (r && !(lat >= r.minLat && lat <= r.maxLat && lon >= r.minLon && lon <= r.maxLon)) return false;
  return !area?.polygon || pointInRing(lat, lon, area.polygon);
}

// bboxStops = stopsByBbox-vastaus (gtfsId name code lat lon routes { gtfsId mode }), feed = oma feedId.
// Palauttaa { routeIds, stops }: stops = [{ id, name, code }] id-järjestyksessä, routeIds = valittujen pysäkkien
// linjat (vain lokiin). Puhdas funktio (yksikkötesti).
function areaSelection(bboxStops, cfg, feed) {
  const area = cfg.area || {};
  const inCityFeed = id => String(id).startsWith(feed + ":") || (cfg.extraFeeds || []).some(f => String(id).startsWith(f + ":"));
  const modes = cfg.modes || ["BUS"];
  const chosen = (bboxStops || []).filter(s => inCityFeed(s.gtfsId) && inMunicipality(s.lat, s.lon, area) &&
    (s.routes || []).some(x => modes.includes(x.mode)));
  const routeIds = [...new Set(chosen.flatMap(s => (s.routes || []).filter(x => modes.includes(x.mode)).map(x => x.gtfsId)))].sort();
  const stops = chosen.map(s => ({ id: s.gtfsId, name: s.name, code: s.code || "" }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { routeIds, stops };
}

// Kunnan pysäkit yhdellä bbox-kyselyllä (Inkoo 29.9.2026: 360 pysäkkiä suorakaiteessa, 169 kt linjoineen, 1,3 s).
async function areaStops(key, cfg, feed, router) {
  const r = cfg.area?.rect;
  if (!r) throw new Error("areaScoped ilman area.rect-rajausta");
  const box = await gql(`query ($minLat: Float!, $minLon: Float!, $maxLat: Float!, $maxLon: Float!) {
      stopsByBbox(minLat: $minLat, minLon: $minLon, maxLat: $maxLat, maxLon: $maxLon) {
        gtfsId name code lat lon routes { gtfsId mode } } }`,
    { minLat: r.minLat, minLon: r.minLon, maxLat: r.maxLat, maxLon: r.maxLon }, router);
  const sel = areaSelection(box.stopsByBbox, cfg, feed);
  if (!sel.stops.length) throw new Error(`aluerajaus tyhjä: ${(box.stopsByBbox || []).length} pysäkkiä suorakaiteessa, 0 kunnan alueella`);
  console.log(`INFO [${key}] aluerajaus: ${sel.stops.length} pysäkkiä kunnan alueella, ${sel.routeIds.length} linjaobjektia (${(box.stopsByBbox || []).length} pysäkkiä suorakaiteessa)`);
  return new Map(sel.stops.map(s => [s.id, s]));
}

// Pysäkit, jotka olivat edellisessä raportissa (lähtöjä) mutta eivät ole nyt: pysäkin ainoa linja tai linjaversio
// lakkasi, jolloin rivi katoaisi raportista ilman mainintaa vaikka katoksessa on yhä juliste. Edellisen raportin
// `poistuneet`-rivit säilyvät 28 vrk (kunnes palaavat riveihin). ajettu = ISO-aikaleima.
// Syötteen tunnusvaihdos ei ole poistuma: kun kadonneen tunnuksen tilalle tulee uusi tunnus samalla nimellä,
// koodilla ja linjoilla, pysäkki on sama (MATKA 1.12.2026: MATKA:358159 -> MATKA:FSR:Quay:22917, koko Inkoo;
// CAR_FERRIES 22.11.2026). Jokainen uusi tunnus kuittaa yhden kadonneen, joten parin toisen puolen
// oikea poistuma näkyy yhä, jos sen tilalle ei tullut uutta tunnusta.
// Koko syötteen tunnusvaihdos ei myöskään ole poistuma, vaikka nimet muuttuisivat samalla (MATKA ja CAR_FERRIES
// 1.12.2026 -> FSR:Quay, ja osa nimistä menetti suuntakirjaimen: "Bergkulla I" -> "Bergkulla", 130/154 ei pariutunut
// nimellä): jos yli puolet edellisen raportin tunnuksista katoaa kerralla ja tilalle tulee vähintään 80 % yhtä
// monta uutta, tämän ajon uusia poistumia ei kirjata. Aiemmat poistuneet säilyvät 28 vrk kuten ennenkin.
const POISTUNUT_SAILYY_MS = 28 * 86400000;
const pysakkiAvain = r => `${r.name}|${r.code || ""}|${[...(r.lines || [])].sort().join(",")}`;
function massaTunnusvaihdos(prev, rows) {
  const vanhat = (prev && prev.pysakit) || [];
  if (vanhat.length < 10) return null;
  const nyt = new Set((rows || []).map(r => r.id)), ennen = new Set(vanhat.map(r => r.id));
  const kadonneet = vanhat.filter(r => !nyt.has(r.id)).length;
  const uudet = (rows || []).filter(r => !ennen.has(r.id)).length;
  return kadonneet > vanhat.length / 2 && uudet >= kadonneet * 0.8 ? { kadonneet, uudet, vanhat: vanhat.length } : null;
}
function poistuneetPysakit(prev, rows, ajettu) {
  if (!prev) return [];
  const nyt = new Set((rows || []).map(r => r.id));
  const ennen = new Set((prev.pysakit || []).map(r => r.id));
  const massa = !!massaTunnusvaihdos(prev, rows);
  const uudet = new Map();
  for (const r of rows || []) if (!ennen.has(r.id)) uudet.set(pysakkiAvain(r), (uudet.get(pysakkiAvain(r)) || 0) + 1);
  const tunnusVaihtui = r => {
    const k = pysakkiAvain(r), n = uudet.get(k) || 0;
    if (!n) return false;
    uudet.set(k, n - 1);
    return true;
  };
  const out = new Map();
  // depsNear 0 = pysäkillä ei ollut lähtöjä edellisessäkään nykytilassa (vain kaukoviikolla), joten julistetta ei ollut (Kotka, 14 pysäkkiä).
  for (const r of prev.pysakit || [])
    if (!massa && r.depsNear !== 0 && !nyt.has(r.id) && !tunnusVaihtui(r)) out.set(r.id, { id: r.id, name: r.name, code: r.code || "", lines: r.lines || [], poistui: ajettu });
  const raja = new Date(ajettu).getTime() - POISTUNUT_SAILYY_MS;
  for (const r of prev.poistuneet || []) {
    const t = new Date(r.poistui).getTime();
    if (!nyt.has(r.id) && !out.has(r.id) && t > raja) out.set(r.id, { id: r.id, name: r.name, code: r.code || "", lines: r.lines || [], poistui: r.poistui });
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, "fi") || a.id.localeCompare(b.id));
}

async function runCity(key, cfg, feedsByRouter) {
  const router = cfg.router || "waltti";
  if (!feedsByRouter[router]) {
    const fd = await gql(`{ feeds { feedId } }`, undefined, router);
    feedsByRouter[router] = (fd.feeds || []).map(f => f.feedId);
  }
  const feed = feedsByRouter[router].find(f => cfg.feedMatch.test(f));
  if (!feed) throw new Error(`feedMatch ei osu (router ${router})`);

  // Kaupungin pysäkit = linjojen patternien pysäkit (juuri ne joilla on juliste).
  // areaScoped: feed on koko maan syöte, joten pysäkit rajataan kuntaan (areaStops).
  const stops = cfg.areaScoped ? await areaStops(key, cfg, feed, router) : new Map();
  if (!cfg.areaScoped) {
    const rd = await gql(`query ($feeds: [String]) { routes(feeds: $feeds) { shortName patterns { stops { gtfsId name code } } } }`, { feeds: [feed] });
    for (const r of (rd.routes || [])) for (const p of (r.patterns || [])) for (const s of (p.stops || []))
      if (!stops.has(s.gtfsId)) stops.set(s.gtfsId, { id: s.gtfsId, name: s.name, code: s.code || "" });
  }
  const ids = [...stops.keys()].sort();
  await sleep(QUERY_GAP_MS);

  const near = representativeDays(7), near2 = representativeDays(14);
  const far = representativeDays(35), far2 = representativeDays(42);
  for (const [nimi, h] of Object.entries({ near, near2, far, far2 }))
    for (const [k, v] of Object.entries(h.korvattu)) console.log(`INFO [${key}] ${nimi} ${k} ${v.pyha} on pyhäpäivä -> ${v.tilalla}`);
  const sigNear = await signaturesFor(ids, near.sig, router);
  const sigNear2 = await signaturesFor(ids, near2.sig, router);
  // W1:n korvatut päivät viikkoa eteenpäin: erottaa korvauksesta johtuvan eron aidosta poikkeusviikosta (ks. w1Valinta).
  let sigNearAlt = null;
  if (Object.keys(near.korvattu).length) {
    const alt = { ...near.sig };
    for (const k of Object.keys(near.korvattu)) { alt[k] = new Date(near.korvattu[k].pyha + "T12:00:00"); alt[k].setDate(alt[k].getDate() + 7); }
    sigNearAlt = await signaturesFor(ids, alt, router);
  }
  const sigFar = await signaturesFor(ids, far.sig, router);
  const sigFar2 = await signaturesFor(ids, far2.sig, router);

  const outFile = path.join(OUT_DIR, key + ".json");
  const prev = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : null;
  const prevRivi = new Map((prev?.pysakit || []).map(r => [r.id, r]));
  // Puuttuva kausi: puuttuvat viikot eivät ole tyhjiä tiloja vaan tuntemattomia (undefined). Tämä viikko (W0) haetaan vain silloin.
  const lahtopysakkeja = m => ids.filter(id => m.get(id)?.n).length;
  const puuttuvaAlku = puuttuvaKausi([sigNear, sigNear2, sigFar, sigFar2].map(lahtopysakkeja), prevRivi.size);
  const puuttuu = puuttuvaAlku >= 0;
  const tama = representativeDays(0);
  let sigTama = null;
  if (puuttuu) {
    sigTama = await signaturesFor(ids, tama.sig, router);
    if (!lahtopysakkeja(sigTama)) sigTama = null;
    console.log(`WARN [${key}] syötteessä ei ole lähtöjä viikosta ${iso([near, near2, far, far2][puuttuvaAlku].tue)} alkaen: uusi kausi puuttuu`);
  }
  const viikko = (i, sig, id) => (puuttuu && i >= puuttuvaAlku ? undefined : sig.get(id));
  const loma = { n0: jouluviikko(iso(tama.tue)), n1: jouluviikko(iso(near.tue)), n2: jouluviikko(iso(near2.tue)) };
  const kaukoLoma = jouluviikko(iso(far.tue)) && jouluviikko(iso(far2.tue));
  const prevHash = new Map(Object.entries(prev?.hashes || {}));
  // Siirtymä: ennen pyhäsääntöä tallennettu nykytila voi olla pyhäviikon tunniste (11.10.2026 ajo tallensi la 31.10.
  // viikon nykytilaksi, ja 18.10. ajo luotti siihen). Se ei osu tämän ajon pyhättömiin tunnisteisiin, joten se käännetään:
  // jos edellinen tunniste = saman viikon tunniste pyhäpäivän kanssa (raakatunniste), sitä vastaa saman viikon pyhätön
  // tunniste. Ilman käännöstä aito W2:lla alkava muutos (Kotka P004 ti 3.11.) luokittuisi poikkeusviikoksi. Tunniste,
  // jota ei voi kääntää, jätetään pois (ei poikkeusviikon ratkaisuun eikä "muuttunut viime ajosta" -tietoon).
  const prevEpaluotettava = prevPyhaviikko(prev);
  if (prevEpaluotettava) {
    const kaannos = new Map();
    for (const [h, sig] of [[near, sigNear], [near2, sigNear2]]) {
      if (!Object.keys(h.korvattu).length) { for (const id of ids) if (!kaannos.has(id) && prevHash.get(id) === sig.get(id)?.hash) kaannos.set(id, sig.get(id).hash); continue; }
      const raaka = Object.fromEntries(["tue", "sat", "sun"].map(k => [k, h.korvattu[k] ? new Date(h.korvattu[k].pyha + "T12:00:00") : h.sig[k]]));
      const sigRaaka = await signaturesFor(ids, raaka, router);
      for (const id of ids) if (!kaannos.has(id) && prevHash.get(id) === sigRaaka.get(id)?.hash) kaannos.set(id, sig.get(id).hash);
    }
    console.log(`INFO [${key}] edellisen ajon (${String(prev.ajettu).slice(0, 10)}) lähiviikoilla oli pyhä ilman pyhäsääntöä: ` +
      `${kaannos.size}/${prevHash.size} tunnistetta käännetty pyhättömiksi, loput jätetään pois`);
    prevHash.clear();
    for (const [id, h] of kaannos) prevHash.set(id, h);
  }

  const baseSig = new Map(); // vakaa nykytila per pysäkki
  const sailytetyt = new Set(); // edellisen raportin nykytila säilytetty (jouluviikot tai puuttuvat vuorot, ks. changeDates)
  const same = (a, b) => !!(a && b && a.hash === b.hash);
  const tanaan = iso(new Date());
  const jalkeen = new Map(); // id -> tunniste, jossa pysäkiltä puuttuvat merkityt vuorot
  const tilat = new Map();
  for (const id of ids) {
    const w1 = viikko(0, sigNear, id), n2 = viikko(1, sigNear2, id), f1 = viikko(2, sigFar, id), f2 = viikko(3, sigFar2, id);
    const n1 = sigNearAlt && w1 ? w1Valinta(w1, sigNearAlt.get(id), n2) : w1;
    const prevH = prevHash.get(id), rivi = prevRivi.get(id), vajaa = prevH && merkintaVoimassa(rivi, tanaan) ? prev.jalkeen?.[id] : null;
    const x = { n1, n2, f1, f2, ...nykytila({ n0: sigTama?.get(id), n1, n2, f1, f2 }, { prev: prevH, rivi, loma, puuttuu }) };
    // Pysäkillä on merkinnän lisäksi oikea muutos: kun se tulee voimaan, pysäkki on muuttunut ja merkintä säilyy uudessa tilassa.
    const muutos = vajaa && (rivi.tulossa || vajaa === prevH);
    // Viime ajossa merkityt vuorot puuttuvat nyt myös nykytilasta: juliste on yhä tarkistettava, ei vanhentunut.
    if (vajaa && !puuttuu && !muutos && x.base?.hash === vajaa)
      Object.assign(x, { base: { hash: prevH, n: rivi.depsNear || 0, lines: rivi.lines || [] }, poikkeus: "", sailytetty: true });
    // Merkintä säilyy, kunnes vuorot palaavat aineistoon tai kaukoviikolle tulee jokin muu tila.
    const kauko = h => [f1, f2].some(f => f?.hash === h);
    if (vajaa && !puuttuu && kauko(vajaa) && x.base?.hash === (muutos ? vajaa : prevH) && (muutos || !kauko(prevH))) {
      jalkeen.set(id, vajaa);
      x.merkinta = { vain: true, puuttuvat: rivi.puuttuvat, tiedossa: rivi.tiedossa };
    }
    // Nykytila vaihtui joululoman aikana: uusi aikataulu tai aineistosta vasta nyt kadonneet vuorot (uuden vuoden aineistopäivitys).
    x.vaihtui = !!(!puuttuu && !x.merkinta && rivi && prevH && x.base && x.base.hash !== prevH && (loma.n0 || loma.n1));
    tilat.set(id, x);
  }

  // Kaukoviikko eroaa nykytilasta: puuttuuko vain vuoroja, joiden kuuluisi jatkua (ks. puuttuvatVuorot)?
  const ennenJoulua = viikkoEnnenJoulua(addDays(iso(loma.n0 ? tama.tue : near.tue), -1));
  const erot = puuttuu || kaukoLoma ? [] : ids.filter(id => { const x = tilat.get(id); return x.base && !x.merkinta && same(x.f1, x.f2) && (x.vaihtui || !same(x.f1, x.base)); });
  // Edellisen raportin nykytilasta tunnetaan vain tunniste: lähdöt luetaan viimeiseltä viikolta ennen joulua, jos tunniste täsmää.
  const ilmanLahtoja = erot.filter(id => tilat.get(id).vaihtui || tilat.get(id).base.teksti === undefined);
  if (ilmanLahtoja.length) {
    const pv = n => new Date(addDays(ennenJoulua, n) + "T12:00:00");
    const ennen = await signaturesFor(ilmanLahtoja, { tue: pv(1), sat: pv(5), sun: pv(6) }, router);
    for (const id of ilmanLahtoja) {
      const x = tilat.get(id), e = ennen.get(id);
      if (e.hash !== prevHash.get(id)) continue;
      if (x.vaihtui) x.vanha = e; else x.base = { ...x.base, teksti: e.teksti };
    }
  }
  const kaukoLinjat = new Set([...sigFar.values(), ...sigFar2.values()].flatMap(s => s.lines));
  const lakanneet = new Set([...tilat.values()].flatMap(x => [...(x.base?.lines || []), ...(x.vanha?.lines || [])]).filter(l => !kaukoLinjat.has(l)));
  const vertailtavat = erot.filter(id => (tilat.get(id).vanha || tilat.get(id).base).teksti !== undefined);
  const lomaPv = lomapaiva(ennenJoulua, iso(far.tue));
  const lomaLahdot = lomaPv && vertailtavat.length ? await dailyDepartures(vertailtavat, [lomaPv], router) : null;
  const epaillyt = new Map();
  for (const id of vertailtavat) {
    const x = tilat.get(id);
    const v = puuttuvatVuorot(lahtojoukko((x.vanha || x.base).teksti), lahtojoukko(x.f1.teksti), lomaLahdot && new Set(lahtolista(lomaLahdot.get(id).get(lomaPv))), lakanneet);
    // Vaihtunut nykytila: jos siitä vain puuttuu vuoroja, edellinen tila säilyy; muuten pysäkki on muuttunut ja saa lisäksi merkinnän.
    if (x.vanha && v.vain) Object.assign(x, { base: x.vanha, poikkeus: "", sailytetty: true });
    if (v.puuttuvat.size) epaillyt.set(id, v);
  }
  // Viimeinen ajopäivä linjoittain: viimeinen päivä, jona jokin kadonneista lähdöistä ajetaan. Jos se ajetaan vielä kaukoviikolla
  // (toisena viikonpäivänä), vuoro ei puutu vaan sen ajopäivät muuttuvat. Kouluvuorojen päivä luetaan lähdöistä, jotka eivät aja
  // lomalla: muuten päivä tulisi samaan aikaan ajavasta lomavuorosta (Joensuu 203: 5.1., kouluvuorot päättyvät 22.12.).
  const linjanLoppu = new Map();
  if (epaillyt.size) {
    const paivat = [];
    for (let d = ennenJoulua; d <= addDays(iso(far.tue), 5); d = addDays(d, 1)) paivat.push(d);
    const lahdot = await dailyDepartures([...epaillyt.keys()], paivat, router);
    for (const [id, v] of epaillyt) {
      const loput = new Map();
      for (const [l, ds] of v.puuttuvat) {
        const viimeinen = ehto => paivat.filter(d => lahtolista(lahdot.get(id).get(d)).some(x => ds.has(x) && ehto(x))).pop();
        const viim = viimeinen(() => true), lomalla = lakanneet.has(l) ? "" : lahdot.get(id).get(lomaPv);
        if (viim && viim < addDays(iso(far.tue), -1)) loput.set(l, viimeinen(x => !lahtolista(lomalla).includes(x))); else v.vain = false;
      }
      if (!loput.size) continue;
      const x = tilat.get(id);
      x.merkinta = { vain: v.vain, puuttuvat: linjat(loput.keys()), tiedossa: [...loput.values()].sort()[0] };
      jalkeen.set(id, x.f1.hash);
      for (const [l, d] of loput) if (!(linjanLoppu.get(l) >= d)) linjanLoppu.set(l, d);
    }
  }

  const rows = ids.map(id => {
    const { f1, f2, base, sailytetty, merkinta } = tilat.get(id);
    let { poikkeus } = tilat.get(id);
    const farStable = same(f1, f2);
    if (base) baseSig.set(id, base);
    if (sailytetty) sailytetyt.add(id);
    // Kaksi jouluviikkoa kaukopäässä ei todista muutosta: ero näytetään poikkeusviikkona.
    const eroaa = !!(base && !puuttuu && farStable && f1.hash !== base.hash && !merkinta?.vain);
    const tulossa = eroaa && !kaukoLoma;
    if (eroaa && kaukoLoma) poikkeus = poikkeus || "far";
    // Kaukopään poikkeusviikko: kumpi W5/W6 eroaa nykytilasta. Todennettu 2.9.2026 Lahdessa: vahti
    // nimesi 13.10. poikkeusviikoksi, vaikka poikkeava viikko oli 20.10. (syysloma vk 43, serviceId "LP").
    if (base && !farStable && !puuttuu) {
      if (same(f1, base) || (f1 && f1.hash === jalkeen.get(id))) poikkeus = poikkeus || "far2";
      else poikkeus = poikkeus || "far"; // W5 eroaa (tai molemmat eroavat, ei vakaata uutta tilaa)
    }
    const farShown = farStable ? f1 : (poikkeus === "far2" ? f2 : f1); // poikkeusviikon oma lähtömäärä
    const muuttunut = !!(base && prevHash.has(id) && prevHash.get(id) !== base.hash);
    return { id, name: stops.get(id).name, code: stops.get(id).code, lines: base?.lines || [],
      depsNear: base?.n ?? 0, depsFar: farShown?.n ?? 0, tulossa, muuttunut, poikkeus,
      ...(merkinta ? { puuttuvat: merkinta.puuttuvat, tiedossa: merkinta.tiedossa } : {}) };
  }).filter(r => r.depsNear || r.depsFar); // pysäkit joilla ei ole lähtöjä kummallakaan → ei julistetta

  // Pysäkki voi kadota syötteestä viimeisen linjansa mukana: rivi säilyy yhtä kauan kuin merkintä puuttuvista vuoroista.
  if (!puuttuu) for (const r of prevRivi.values()) {
    if (stops.has(r.id) || !prevHash.has(r.id) || prev.jalkeen?.[r.id] !== TYHJA || !merkintaVoimassa(r, tanaan)) continue;
    rows.push({ id: r.id, name: r.name, code: r.code || "", lines: r.lines || [], depsNear: r.depsNear || 0, depsFar: 0, tulossa: false, muuttunut: false, poikkeus: "",
      puuttuvat: r.puuttuvat, tiedossa: r.tiedossa });
    baseSig.set(r.id, { hash: prevHash.get(r.id) });
    jalkeen.set(r.id, TYHJA);
  }
  // Yhteenveto päivittäin: [{ pvm, linjat }]. Säilyneen merkinnän linjan päivä luetaan edellisestä yhteenvedosta.
  const tarkista = rows.filter(r => r.puuttuvat).length;
  for (const l of rows.flatMap(r => r.puuttuvat || [])) if (!linjanLoppu.has(l)) {
    const ennen = (prev?.yhteenveto?.puuttuvat || []).find(x => x.linjat.includes(l));
    linjanLoppu.set(l, ennen ? ennen.pvm : rows.filter(r => r.puuttuvat?.includes(l)).map(r => r.tiedossa).sort().pop());
  }
  const puuttuvat = [...new Set(linjanLoppu.values())].sort().map(pvm => ({ pvm, linjat: linjat([...linjanLoppu].filter(([, d]) => d === pvm).map(([l]) => l)) }));
  if (tarkista) console.log(`WARN [${key}] vuoroja puuttuu aineistosta: ${puuttuvat.map(x => `linjat ${x.linjat.join(", ")} ${x.pvm} jälkeen`).join("; ")}. Tarkistettavia pysäkkejä ${tarkista}`);

  // Myös ensi viikko puuttuu: syötteestä voivat kadota linjat ja pysäkitkin. Edellisen raportin pysäkit säilyvät, ettei vahti
  // kehota poistamaan koko kaupungin julisteita.
  if (puuttuvaAlku === 0) {
    const mukana = new Set(rows.map(r => r.id));
    for (const r of prevRivi.values()) if (!mukana.has(r.id)) {
      rows.push({ id: r.id, name: r.name, code: r.code || "", lines: r.lines || [], depsNear: r.depsNear || 0, depsFar: 0, tulossa: false, muuttunut: false, poikkeus: "" });
      if (prevHash.has(r.id)) baseSig.set(r.id, { hash: prevHash.get(r.id) });
    }
  }

  const changedIds = rows.filter(r => r.tulossa).map(r => r.id);
  let voimaan = null, voimaanTarkka = false;
  if (changedIds.length) {
    const changed = rows.filter(r => r.tulossa);
    try {
      await changeDates(changed, near, near2, far, router, sailytetyt);
      // Kaupungin päivä = aikaisin pysäkkikohtainen päivä (sitä ennen ensimmäinen juliste on uusittava).
      const ens = changed.filter(r => r.voimaan).sort((a, b) => a.voimaan.localeCompare(b.voimaan))[0];
      if (ens) { voimaan = ens.voimaan; voimaanTarkka = !!ens.voimaanTarkka; }
    } catch (e) {
      console.log(`WARN [${key}] voimaantulopäivää ei saatu: ${e.message}`);
      for (const r of changed) { delete r.voimaan; delete r.voimaanTarkka; }
    }
  }

  // Puuttuvan kauden viimeinen tunnettu lähtöpäivä pysäkeittäin (rivi.tiedossa) ja koko kaupungissa (kausiLoppuu). Linjat voivat
  // loppua eri päivinä (Kotka 2026: osa linjoista 19.12., osa tammikuussa), joten kaupungin päivä on viimeinen niistä.
  let kausiLoppuu = null;
  if (puuttuu && rows.length) {
    const paivat = [];
    for (let d = iso(new Date()); d <= addDays(iso(far2.tue), 5); d = addDays(d, 1)) paivat.push(d);
    try {
      const lahdot = await dailyDepartures(rows.map(r => r.id), paivat, router);
      for (const r of rows) {
        const viim = paivat.filter(d => lahdot.get(r.id).get(d)).pop();
        if (viim) r.tiedossa = viim;
        if (viim && (!kausiLoppuu || viim > kausiLoppuu)) kausiLoppuu = viim;
      }
    } catch (e) { console.log(`WARN [${key}] viimeistä tunnettua lähtöpäivää ei saatu: ${e.message}`); }
    if (!kausiLoppuu) kausiLoppuu = prev?.yhteenveto?.kausiLoppuu || null;
  }

  const hashes = {};
  for (const [id, b] of baseSig) hashes[id] = b.hash;
  const ajettu = new Date().toISOString();
  const vaihdos = massaTunnusvaihdos(prev, rows);
  if (vaihdos) console.log(`WARN [${key}] syötteen tunnusvaihdos: ${vaihdos.kadonneet}/${vaihdos.vanhat} edellisen ajon tunnusta katosi ja ${vaihdos.uudet} uutta tuli; uusia poistuneita ei kirjata`);
  const poistuneet = poistuneetPysakit(prev, rows, ajettu);
  const report = {
    city: key, ajettu, edellinen: prev?.ajettu || null, pyhasaanto: 1,
    paivat: { near: { tue: iso(near.sig.tue), sat: iso(near.sig.sat), sun: iso(near.sig.sun) }, near2: iso(near2.tue),
      far: { tue: iso(far.sig.tue), sat: iso(far.sig.sat), sun: iso(far.sig.sun) }, far2: iso(far2.tue),
      korvattu: Object.fromEntries(Object.entries({ near, near2, far, far2 }).filter(([, h]) => Object.keys(h.korvattu).length).map(([n, h]) => [n, h.korvattu])) },
    yhteenveto: { pysakkeja: rows.length, tulossa: changedIds.length, muuttunut: rows.filter(r => r.muuttunut).length,
      poikkeus: rows.filter(r => r.poikkeus).length, poistuneet: poistuneet.length,
      poikkeusviikot: { near: { pvm: iso(near.tue), n: rows.filter(r => r.poikkeus === "near").length },
                        near2: { pvm: iso(near2.tue), n: rows.filter(r => r.poikkeus === "near2").length },
                        far: { pvm: iso(far.tue), n: rows.filter(r => r.poikkeus === "far").length },
                        far2: { pvm: iso(far2.tue), n: rows.filter(r => r.poikkeus === "far2").length } },
      voimaan, voimaanTarkka, ...(puuttuu ? { kausiPuuttuu: true, kausiLoppuu } : {}), ...(tarkista ? { tarkista, puuttuvat } : {}) },
    pysakit: rows,
    poistuneet,
    hashes,
    ...(jalkeen.size ? { jalkeen: Object.fromEntries(jalkeen) } : {}),
  };
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(report));
  return { key, ...report.yhteenveto };
}

module.exports = { classifyNear, firstChangeDay, addDays, pointInRing, inMunicipality, areaSelection, extractConfigs,
  onPyha, pyhapaivat, representativeDays, prevPyhaviikko, w1Valinta, poistuneetPysakit, massaTunnusvaihdos,
  jouluviikko, viikkoEnnenJoulua, puuttuvaKausi, nykytila, lahtolista, lahtojoukko, lomapaiva, puuttuvatVuorot, merkintaVoimassa, runCity };

if (require.main === module) (async () => {
  const configs = extractConfigs();
  const filter = process.argv.slice(2);
  const cities = Object.keys(configs).filter(k => !filter.length || filter.includes(k));
  const unknown = filter.filter(k => !configs[k]);
  if (unknown.length) { console.error("tuntematon kaupunki: " + unknown.join(", ")); process.exit(2); }
  const feedsByRouter = {};
  const index = fs.existsSync(path.join(OUT_DIR, "index.json"))
    ? JSON.parse(fs.readFileSync(path.join(OUT_DIR, "index.json"), "utf8")) : { kaupungit: {} };
  let fails = 0;
  for (const key of cities) {
    const t0 = Date.now();
    try {
      const r = await runCity(key, configs[key], feedsByRouter);
      if (r.skipped) { console.log(`INFO [${key}] ohitettu: ${r.skipped}`); continue; }
      index.kaupungit[key] = { ajettu: new Date().toISOString(), pysakkeja: r.pysakkeja, tulossa: r.tulossa, muuttunut: r.muuttunut, poikkeus: r.poikkeus, voimaan: r.voimaan,
        ...(r.kausiPuuttuu ? { kausiPuuttuu: true, kausiLoppuu: r.kausiLoppuu } : {}), ...(r.tarkista ? { tarkista: r.tarkista, puuttuvat: r.puuttuvat } : {}) };
      console.log(`OK   [${key}] ${r.pysakkeja} pysäkkiä · tulossa ${r.tulossa}${r.voimaan ? " (voimaan ~" + r.voimaan + ")" : ""} · muuttunut viime ajosta ${r.muuttunut} · poikkeusviikko ${r.poikkeus}${r.kausiPuuttuu ? " · KAUSI PUUTTUU, lähtöjä " + (r.kausiLoppuu || "?") + " asti" : ""} · ${Math.round((Date.now() - t0) / 1000)} s`);
    } catch (e) {
      fails++;
      console.log(`FAIL [${key}] ${e.message}`);
    }
    await sleep(CITY_GAP_MS);
  }
  index.ajettu = new Date().toISOString();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "index.json"), JSON.stringify(index, null, 1));
  console.log(`\nYHTEENVETO: ${cities.length - fails} OK / ${fails} FAIL → ${OUT_DIR}`);
  process.exit(fails ? 1 : 0);
})();
