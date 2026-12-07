// Muutosvahdin luokittelun yksikkötestit (ei verkkoa): lähiviikkojen tulkinta, pysäkin muutospäivä,
// aluerajatun kaupungin (areaScoped) pysäkkijoukko ja peräkkäiset viikkoajot kuvitteellisella syötteellä.
// Ajo: node tests/muutosvahti-luokittelu.test.js   (osa npm testiä)
const fs = require("fs"), path = require("path");
// Ketjutestin raportit väliaikaiseen kansioon ilman taukoja; asetettava ennen vahdin lataamista.
Object.assign(process.env, { OUT_DIR: fs.mkdtempSync(path.join(require("os").tmpdir(), "muutosvahti-")), QUERY_GAP_MS: "0" });
const { classifyNear, firstChangeDay, addDays, areaSelection, inMunicipality, extractConfigs,
  onPyha, pyhapaivat, representativeDays, prevPyhaviikko, w1Valinta, poistuneetPysakit, massaTunnusvaihdos,
  jouluviikko, viikkoEnnenJoulua, puuttuvaKausi, nykytila, lahtojoukko, lomapaiva, puuttuvatVuorot, merkintaVoimassa,
  runCity } = require("./muutosvahti.js");

let ok = 0, fail = 0;
function tarkista(nimi, saatu, odotettu) {
  const hyva = JSON.stringify(saatu) === JSON.stringify(odotettu);
  hyva ? ok++ : fail++;
  console.log(`${hyva ? "OK  " : "FAIL"} ${nimi}${hyva ? "" : ` | saatu ${JSON.stringify(saatu)}, odotettu ${JSON.stringify(odotettu)}`}`);
}

// --- Lähiviikkojen tulkinta ---
const s = h => ({ hash: h, n: 1, lines: [] });
const tulkinta = (n1, n2, f1, f2, prev) => { const r = classifyNear(s(n1), s(n2), s(f1), s(f2), prev); return [r.base.hash, r.poikkeus]; };

// Joensuu 27.9.2026: W1 = nykytila (= edellinen ajo), W2 = syysloma, W5 = W6 = uusi aikataulu.
tarkista("Joensuu: W2 syysloma ja muutos myöhemmin -> nykytila W1, poikkeus W2", tulkinta("A", "X", "C", "C", "A"), ["A", "near2"]);
tarkista("Muutos alkaa W2:lla -> nykytila W1, ei poikkeusta", tulkinta("A", "C", "C", "C", "A"), ["A", ""]);
tarkista("W1 syysloma -> nykytila W2, poikkeus W1", tulkinta("X", "A", "A", "A", "A"), ["A", "near"]);
tarkista("W2 poikkeus ilman muutosta -> nykytila W1, poikkeus W2", tulkinta("A", "X", "A", "A", "A"), ["A", "near2"]);
tarkista("W1 = W2 -> nykytila W1", tulkinta("A", "A", "C", "C", "A"), ["A", ""]);
tarkista("Ei edellistä ajoa, W2 = kauko -> W2, poikkeus W1", tulkinta("X", "A", "A", "A", undefined), ["A", "near"]);
tarkista("Ei edellistä ajoa, W1 = kauko -> W1, poikkeus W2", tulkinta("A", "X", "A", "A", undefined), ["A", "near2"]);
tarkista("Ei edellistä ajoa eikä tukea -> W2, poikkeus W1", tulkinta("A", "X", "C", "C", undefined), ["X", "near"]);

// Ajo 25.10.2026: linja 28 alkaa ma 2.11. ja ajaa sunnuntaisin, su 8.11. isänpäivä -> W1:n su korvattu su 1.11. (vanha tila).
// W1 (korvattu) = A, W1 korvaus eteenpäin = B (uusi), W2 = B, W5 = W6 = B, edellinen ajo A.
const w1 = (n1, nAlt, n2, f, prev) => { const r = classifyNear(w1Valinta(s(n1), s(nAlt), s(n2)), s(n2), s(f), s(f), prev); return [r.base.hash, r.poikkeus, r.base.hash !== prev]; };
tarkista("Ajo 25.10.: pysyvä muutos ma 2.11., su 8.11. isänpäivä -> ei poikkeusviikkoa, muuttunut", w1("A", "B", "B", "B", "A"), ["B", "", true]);
tarkista("Aito W1-poikkeus (korvaus eteenpäin ei vastaa W2:ta) -> W1 ennallaan, poikkeusviikko säilyy", w1("X", "X", "A", "A", "A").slice(0, 2), ["A", "near"]);
tarkista("W1 = W2 ilman korvausta -> w1Valinta ei muuta W1:tä", w1Valinta(s("A"), s("B"), s("A")).hash, "A");
tarkista("Puuttuva W1 tai vaihtoehto -> w1Valinta palauttaa W1:n", [w1Valinta(undefined, s("B"), s("B")), w1Valinta(s("A"), undefined, s("B")).hash], [null, "A"]);

// --- Pysäkin muutospäivä viikonpäivittäin ---
// Ajo su 27.9.2026: nykytilan viikko ma 5.10., kaukoviikko ma 2.11., vahvistusviikko ma 9.11.
const VANHA = "2026-10-05", UUSI = "2026-11-02", UUSI2 = "2026-11-09";
const vkp = d => new Date(d + "T12:00:00").getDay(); // 0 su, 6 la
function paivat(f, alku = "2026-10-05", loppu = "2026-11-15") {
  const m = new Map();
  for (let d = alku; d <= loppu; d = addDays(d, 1)) m.set(d, f(d, vkp(d)));
  return m;
}
const laji = w => (w === 0 ? "su" : w === 6 ? "la" : "arki");
const muutos = (d, w) => (d >= "2026-11-02" ? "uusi-" : "vanha-") + laji(w);

tarkista("Lahti: uusi linja 28 alkaa ma 2.11. -> 2026-11-02",
  firstChangeDay(paivat((d, w) => muutos(d, w)), VANHA, UUSI, UUSI2), "2026-11-02");
tarkista("Lahti + syysloma 19.-23.10. ennen muutosta -> 2026-11-02",
  firstChangeDay(paivat((d, w) => (d >= "2026-10-19" && d <= "2026-10-23" ? "loma" : muutos(d, w))), VANHA, UUSI, UUSI2), "2026-11-02");
tarkista("Kuopio: lähdöt minuutin aiemmin ma 12.10. alkaen -> 2026-10-12",
  firstChangeDay(paivat((d, w) => (d >= "2026-10-12" ? "uusi-" : "vanha-") + laji(w)), VANHA, UUSI, UUSI2), "2026-10-12");
tarkista("Joensuu: syysloma 12.-18.10., muutos 19.10., pyhäinpäivä la 31.10. -> 2026-10-19",
  firstChangeDay(paivat((d, w) => (d === "2026-10-31" ? "pyha" : d >= "2026-10-12" && d <= "2026-10-18" ? "loma" : (d >= "2026-10-19" ? "uusi-" : "vanha-") + laji(w))), VANHA, UUSI, UUSI2), "2026-10-19");
tarkista("Oulu: syysloma näytti uudelta tilalta, 26.10. palasi vanhaan, muutos 2.11. -> 2026-11-02",
  firstChangeDay(paivat((d, w) => {
    if (w === 0) return "su";
    if (w === 6) return d === "2026-10-31" ? "la-poikkeus" : "la";
    return (d >= "2026-10-19" && d <= "2026-10-23") || d >= "2026-11-02" ? "arki-ilman-0712" : "arki";
  }), VANHA, UUSI, UUSI2), "2026-11-02");
tarkista("Pelkkä pyhäinpäivä la 31.10., ei muutosta -> null",
  firstChangeDay(paivat((d, w) => (d === "2026-10-31" ? "pyha" : "vanha-" + laji(w))), VANHA, UUSI, UUSI2), null);
tarkista("Viikonloppumuutos la 24.10. alkaen -> 2026-10-24",
  firstChangeDay(paivat((d, w) => (w === 6 && d >= "2026-10-24" ? "uusi-la" : "vanha-" + laji(w))), VANHA, UUSI, UUSI2), "2026-10-24");
tarkista("Viikonloppumuutos la 24.10., pyhäinpäivä la 31.10. välissä -> 2026-10-24",
  firstChangeDay(paivat((d, w) => (d === "2026-10-31" ? "pyha" : w === 6 && d >= "2026-10-24" ? "uusi-la" : "vanha-" + laji(w))), VANHA, UUSI, UUSI2), "2026-10-24");
tarkista("Nykytila W2 (W1 syysloma 5.-11.10.), muutos 26.10. -> 2026-10-26",
  firstChangeDay(paivat((d, w) => (d <= "2026-10-11" ? "loma" : (d >= "2026-10-26" ? "uusi-" : "vanha-") + laji(w))), "2026-10-12", UUSI, UUSI2), "2026-10-26");
tarkista("Kaukoviikko ei vakaa (2.11. eri kuin 9.11.) -> null",
  firstChangeDay(paivat((d, w) => (d >= "2026-11-09" ? "x-" : d >= "2026-11-02" ? "uusi-" : "vanha-") + laji(w)), VANHA, UUSI, UUSI2), null);
tarkista("Ei muutosta -> null",
  firstChangeDay(paivat((d, w) => "vanha-" + laji(w)), VANHA, UUSI, UUSI2), null);

// --- Pyhäpäivät (löydös 19.10.2026) ---
// Ajo su 18.10.2026: nykytilan viikko ma 26.10. (la 31.10. = pyhäinpäivä, sunnuntailiikenne), kaukoviikko ma 23.11.,
// vahvistusviikko ma 30.11. Ennen korjausta vahti antoi Kouvolassa, Mikkelissä, Kotkassa, Porissa ja Oulussa
// muutospäiväksi la 7.11., vaikka aikataulu ei muutu.
const pyhat2026 = pyhapaivat(2026), pyhat2027 = pyhapaivat(2027);
tarkista("Pyhät 2026: pyhäinpäivä la 31.10., pitkäperjantai 3.4., 2. pääsiäispäivä 6.4., helatorstai 14.5., juhannusaatto 19.6. ja -päivä 20.6.",
  ["2026-10-31", "2026-04-03", "2026-04-06", "2026-05-14", "2026-06-19", "2026-06-20"].map(d => pyhat2026.has(d)), [true, true, true, true, true, true]);
tarkista("Pyhät 2027: pääsiäispäivä 28.3., pyhäinpäivä la 6.11., juhannuspäivä la 26.6.; tavalliset päivät eivät ole pyhiä",
  [pyhat2027.has("2027-03-28"), onPyha("2027-11-06"), onPyha("2027-06-26"), onPyha("2026-11-07"), onPyha("2026-10-24")], [true, true, true, false, false]);
const iso2 = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const rep = (off, alku) => { const r = representativeDays(off, new Date(alku + "T12:00:00")); return [iso2(r.tue), iso2(r.sig.tue), iso2(r.sig.sat), iso2(r.sig.sun)]; };
tarkista("Edustavat päivät 18.10. W1: la 31.10. pyhä -> lähihorisontissa viikkoa aiemmin la 24.10., ankkuri ti 27.10. ennallaan",
  rep(7, "2026-10-18"), ["2026-10-27", "2026-10-27", "2026-10-24", "2026-11-01"]);
tarkista("Äitienpäivä su 10.5.2026 ja isänpäivä su 8.11.2026 ovat poikkeusliikennepäiviä, su 15.11. ei",
  [onPyha("2026-05-10"), onPyha("2026-11-08"), onPyha("2026-11-15")], [true, true, false]);
tarkista("Edustavat päivät 18.10. W2: su 8.11. isänpäivä -> W2 viikkoa myöhemmin su 15.11. (W2:lla alkava muutos jatkuu W3:lla)",
  rep(14, "2026-10-18"), ["2026-11-03", "2026-11-03", "2026-11-07", "2026-11-15"]);
tarkista("Kotka 18.10.: isänpäivän su 8.11. lisälähtö ei ole muutos 15.11. -> null",
  firstChangeDay(paivat((d, w) => (d === "2026-11-08" ? "su-lisalahto" : d === "2026-10-31" ? "su-liikenne" : "vanha-" + laji(w)), "2026-10-19", "2026-12-06"),
    "2026-11-02", "2026-11-23", "2026-11-30"), null);
tarkista("Edustavat päivät 25.10. W5: su 6.12. itsenäisyyspäivä -> kaukohorisontissa viikkoa myöhemmin su 13.12.",
  rep(35, "2026-10-25"), ["2026-12-01", "2026-12-01", "2026-12-05", "2026-12-13"]);

const VANHA18 = "2026-10-26", UUSI18 = "2026-11-23", UUSI2_18 = "2026-11-30";
const paivat18 = f => paivat(f, "2026-10-19", "2026-12-06");
const kouvola18 = paivat18((d, w) => (d === "2026-10-31" ? "su-liikenne" : "vanha-" + laji(w)));
tarkista("Kouvola 18.10.: nykytilan la 31.10. pyhäinpäivä, ei muutosta -> null (ei 7.11.)",
  firstChangeDay(kouvola18, VANHA18, UUSI18, UUSI2_18), null);
tarkista("Kouvola 18.10. ilman pyhäsääntöä (vanha toiminta) -> 2026-11-07 (vartijan oma kontrolli)",
  firstChangeDay(kouvola18, VANHA18, UUSI18, UUSI2_18, () => false), "2026-11-07");
tarkista("Lahti 18.10.: linja 28 alkaa ma 2.11., la 31.10. pyhä -> 2026-11-02 (aito muutos säilyy)",
  firstChangeDay(paivat18((d, w) => (d === "2026-10-31" ? "su-liikenne" : (d >= "2026-11-02" ? "uusi-" : "vanha-") + laji(w))), VANHA18, UUSI18, UUSI2_18), "2026-11-02");
tarkista("Kotka 18.10.: arkiajat siirtyvät ti 3.11. alkaen, la 31.10. pyhä -> 2026-11-03 (pieni aito muutos säilyy)",
  firstChangeDay(paivat18((d, w) => (d === "2026-10-31" ? "su-liikenne" : w >= 1 && w <= 5 && d >= "2026-11-03" ? "uusi-arki" : "vanha-" + laji(w))), VANHA18, UUSI18, UUSI2_18), "2026-11-03");
tarkista("Lauantaimuutos 7.11. alkaen, kun nykytilan la 31.10. on pyhä -> 2026-11-07 (vanha arvo viikkoa aiemmin la 24.10.)",
  firstChangeDay(paivat18((d, w) => (d === "2026-10-31" ? "su-liikenne" : w === 6 && d >= "2026-11-07" ? "uusi-la" : "vanha-" + laji(w))), VANHA18, UUSI18, UUSI2_18), "2026-11-07");
tarkista("Kaukoviikon su 6.12. pyhä ei estä muutosta: sunnuntaimuutos 15.11. alkaen -> 2026-11-15",
  firstChangeDay(paivat((d, w) => (d === "2026-12-06" ? "pyha" : w === 0 && d >= "2026-11-15" ? "uusi-su" : "vanha-" + laji(w)), "2026-10-26", "2026-12-13"),
    "2026-11-02", "2026-11-30", "2026-12-07"), "2026-11-15");

tarkista("Edellinen ajo 18.10. (W1 la 31.10., ilman pyhäsääntöä) -> tunnistetta ei käytetä",
  prevPyhaviikko({ paivat: { near: { tue: "2026-10-27", sat: "2026-10-31", sun: "2026-11-01" }, near2: "2026-11-03" } }), true);
tarkista("Edellinen ajo 11.10. (W2 la 31.10.) -> tunnistetta ei käytetä",
  prevPyhaviikko({ paivat: { near: { tue: "2026-10-20", sat: "2026-10-24", sun: "2026-10-25" }, near2: "2026-10-27" } }), true);
tarkista("Edellinen ajo 4.10. (ei pyhiä) ja pyhäsäännöllä tehty ajo -> tunniste käytössä",
  [prevPyhaviikko({ paivat: { near: { tue: "2026-10-13", sat: "2026-10-17", sun: "2026-10-18" }, near2: "2026-10-20" } }),
   prevPyhaviikko({ pyhasaanto: 1, paivat: { near: { tue: "2026-10-27", sat: "2026-10-24", sun: "2026-11-01" }, near2: "2026-11-03" } }),
   prevPyhaviikko(null)], [false, false, false]);

// --- Aluerajaus (areaScoped): kaikki kunnan alueen oman feedin ja lisäfeedin pysäkit (sovelluksen
// inMunicipality), joilla on CONFIG.modes-linja. Linjalistan minStops ei rajaa pysäkkejä (päätös 29.9.2026).
// Kunta = neliö lon 0-10, lat 0-10; suorakaide ulottuu sen yli kuten Inkoossa naapurikuntiin.
const alue = { rect: { minLat: -5, maxLat: 20, minLon: -5, maxLon: 20 },
  polygon: [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], minStops: 3 };
const alueCfg = { area: alue, extraFeeds: ["LOSSI"], modes: ["BUS", "FERRY"] };
const pys = (id, lat, lon, ...linjat) => ({ gtfsId: id, name: id, code: "", lat, lon,
  routes: linjat.map(l => ({ gtfsId: l.split("/")[0], mode: l.split("/")[1] || "BUS" })) });
const bbox = [
  pys("F:a", 5, 5, "F:1", "F:9"), pys("F:b", 6, 6, "F:1"), pys("F:c", 7, 7, "F:1", "X:2"),
  pys("F:g", 3, 3, "F:9"),                       // vain läpikulkulinja (2 pysäkkiä kunnassa < minStops): mukana
  pys("F:e", 15, 15, "F:1", "F:9"),              // suorakaiteessa mutta kunnan ulkopuolella
  pys("X:d", 4, 4, "X:2"), pys("X:k", 1, 1, "X:2"), // toisen feedin pysäkit
  pys("LOSSI:f", 8, 8, "LOSSI:1/FERRY"),         // lisäfeedin lossilaituri
  pys("F:h", 2, 2, "F:5/RAIL"), pys("F:i", 2, 3, "F:5/RAIL"), pys("F:j", 2, 4, "F:5/RAIL"), // junapysäkit
  pys("F:m", 2, 6),                              // ei linjoja
  pys("F:n", null, null, "F:1"),                 // ei koordinaatteja
];
const valinta = areaSelection(bbox, alueCfg, "F");
tarkista("Aluerajaus: pysäkit = kunnan alueella, oma feed tai lisäfeed, vähintään yksi bussi- tai lossilinja",
  valinta.stops.map(s => s.id), ["F:a", "F:b", "F:c", "F:g", "LOSSI:f"]);
tarkista("Aluerajaus: läpikulkulinjan pysäkki mukana, minStops ei rajaa (minStops 100 -> sama joukko)",
  areaSelection(bbox, { ...alueCfg, area: { ...alue, minStops: 100 } }, "F").stops.map(s => s.id), ["F:a", "F:b", "F:c", "F:g", "LOSSI:f"]);
tarkista("Aluerajaus: lokin linjat = valittujen pysäkkien bussi- ja lossilinjat",
  valinta.routeIds, ["F:1", "F:9", "LOSSI:1", "X:2"]);
tarkista("Aluerajaus: oletuskulkutapa BUS pudottaa lossilaiturin",
  areaSelection(bbox, { area: alue, extraFeeds: ["LOSSI"] }, "F").stops.map(s => s.id), ["F:a", "F:b", "F:c", "F:g"]);
tarkista("Aluerajaus: ilman polygonia pelkkä suorakaide (pysäkki e mukaan)",
  areaSelection(bbox, { area: { rect: alue.rect } }, "F").stops.map(s => s.id), ["F:a", "F:b", "F:c", "F:e", "F:g"]);

// Inkoon oikea CONFIG index.html:stä: rajaus ei saa kadota hiljaa (vahti laajenisi naapurikuntiin).
const inkoo = extractConfigs().inkoo;
tarkista("Inkoon CONFIG: areaScoped, rect ja polygon",
  [!!inkoo?.areaScoped, !!inkoo?.area?.rect, (inkoo?.area?.polygon || []).length > 100], [true, true, true]);
const r = inkoo.area.rect;
const suorakaiteessa = (lat, lon) => lat >= r.minLat && lat <= r.maxLat && lon >= r.minLon && lon <= r.maxLon;
tarkista("Inkoo: pysäkki Inkoo (MATKA:FSR:Quay:22917) on kunnassa", inMunicipality(60.042697, 24.006211, inkoo.area), true);
tarkista("Inkoo: Siuntio matkahuolto on suorakaiteessa mutta ei kunnassa",
  [suorakaiteessa(60.1385451, 24.2252726), inMunicipality(60.1385451, 24.2252726, inkoo.area)], [true, false]);
tarkista("Inkoo: Kamppi (Helsinki) ei ole kunnassa", inMunicipality(60.1690, 24.9316, inkoo.area), false);
tarkista("Inkoo: tien 25 pysäkit Svartå vs V ja Salo-Inkoo-liittymä L ovat kunnassa",
  [inMunicipality(60.134422, 23.8682159, inkoo.area), inMunicipality(60.132644, 23.853085, inkoo.area)], [true, true]);

// --- Poistuneet pysäkit ---
const AJO = "2026-11-22T06:00:00.000Z";
const rivi = (id, name) => ({ id, name, code: "", lines: ["4"] });
const prevR = { pysakit: [rivi("A", "Alku"), rivi("B", "Beeta")], poistuneet: [] };
tarkista("Poistuneet: pysäkki edellisessä, ei uudessa -> listalla",
  poistuneetPysakit(prevR, [rivi("A", "Alku")], AJO).map(r => [r.id, r.poistui]), [["B", AJO]]);
tarkista("Poistuneet: palannut pysäkki -> ei listalla",
  poistuneetPysakit({ pysakit: [rivi("A", "Alku")], poistuneet: [{ ...rivi("B", "Beeta"), poistui: "2026-11-15T06:00:00.000Z" }] },
    [rivi("A", "Alku"), rivi("B", "Beeta")], AJO), []);
tarkista("Poistuneet: 27 vrk sitten poistunut säilyy alkuperäisellä päivällä, 29 vrk sitten poistunut pois",
  poistuneetPysakit({ pysakit: [], poistuneet: [{ ...rivi("C", "Ceeta"), poistui: "2026-10-26T06:00:00.000Z" },
    { ...rivi("D", "Deeta"), poistui: "2026-10-24T06:00:00.000Z" }] }, [], AJO).map(r => [r.id, r.poistui]),
  [["C", "2026-10-26T06:00:00.000Z"]]);
tarkista("Poistuneet: edellinen raportti puuttuu -> tyhjä lista", poistuneetPysakit(null, [rivi("A", "Alku")], AJO), []);
tarkista("Poistuneet: vanha raportti ilman poistuneet-kenttää ei kaada", poistuneetPysakit({ pysakit: [rivi("A", "Alku")] }, [], AJO).length, 1);
tarkista("Poistuneet: pysäkki, jolla oli edellisessä raportissa vain kaukoviikon lähtöjä -> ei listalla",
  poistuneetPysakit({ pysakit: [{ ...rivi("A", "Alku"), depsNear: 0 }, { ...rivi("B", "Beeta"), depsNear: 3 }] }, [], AJO).map(r => r.id), ["B"]);
// Syötteen tunnusvaihdos (MATKA 1.12.2026): sama nimi, koodi ja linjat uudella tunnuksella ei ole poistuma.
tarkista("Poistuneet: tunnusvaihdos (MATKA:358159 -> MATKA:FSR:Quay:22917) -> ei listalla",
  poistuneetPysakit({ pysakit: [rivi("MATKA:358159", "Inkoo"), rivi("MATKA:1", "Alku")] },
    [rivi("MATKA:FSR:Quay:22917", "Inkoo"), rivi("MATKA:FSR:Quay:1", "Alku")], AJO), []);
tarkista("Poistuneet: parin toinen puoli poistuu ilman uutta tunnusta -> listalla",
  poistuneetPysakit({ pysakit: [rivi("P1", "Apteekki"), rivi("P2", "Apteekki")] }, [rivi("P1", "Apteekki")], AJO).map(r => r.id), ["P2"]);
tarkista("Poistuneet: kaksi vanhaa, yksi uusi samalla avaimella -> toinen listalla",
  poistuneetPysakit({ pysakit: [rivi("P1", "Apteekki"), rivi("P2", "Apteekki")] }, [rivi("Q1", "Apteekki")], AJO).length, 1);
tarkista("Poistuneet: uusi tunnus eri linjoilla ei kuittaa poistumaa",
  poistuneetPysakit({ pysakit: [rivi("B", "Beeta")] }, [{ ...rivi("B2", "Beeta"), lines: ["5"] }], AJO).map(r => r.id), ["B"]);

// Koko syötteen tunnusvaihdos, jossa nimetkin muuttuivat (MATKA 1.12.2026: "Bergkulla I" -> "Bergkulla"): ei poistumia.
const vanhat12 = Array.from({ length: 12 }, (_, i) => rivi("MATKA:" + (100 + i), "Pysäkki " + i + " I"));
const uudet12 = Array.from({ length: 12 }, (_, i) => rivi("MATKA:FSR:Quay:" + (200 + i), "Pysäkki " + i));
tarkista("Tunnusvaihdos: 12/12 vaihtui nimineen -> tunnistetaan",
  massaTunnusvaihdos({ pysakit: vanhat12 }, uudet12), { kadonneet: 12, uudet: 12, vanhat: 12 });
tarkista("Tunnusvaihdos: uusia poistuneita ei kirjata, aiempi poistunut säilyy",
  poistuneetPysakit({ pysakit: vanhat12, poistuneet: [{ ...rivi("X", "Xeta"), poistui: "2026-11-15T06:00:00.000Z" }] }, uudet12, AJO).map(r => r.id), ["X"]);
tarkista("Tunnusvaihdos: 10/12 katosi ilman uusia (syöte vajaa) -> kaikki 10 poistuneina",
  poistuneetPysakit({ pysakit: vanhat12 }, vanhat12.slice(0, 2), AJO).length, 10);
tarkista("Tunnusvaihdos: 5/12 katosi ja 5 uutta (alle puolet) -> ei massavaihdos, 5 poistuneina",
  [massaTunnusvaihdos({ pysakit: vanhat12 }, [...vanhat12.slice(0, 7), ...uudet12.slice(0, 5)]),
   poistuneetPysakit({ pysakit: vanhat12 }, [...vanhat12.slice(0, 7), ...uudet12.slice(0, 5)], AJO).length], [null, 5]);
tarkista("Tunnusvaihdos: alle 10 pysäkin raportti -> ei massavaihdosta",
  massaTunnusvaihdos({ pysakit: vanhat12.slice(0, 9) }, uudet12.slice(0, 9)), null);

// --- Puuttuva kausi (ajo 6.12.2026: Salo 859/859 ja Kotka 802/802 "tulossa", Kotkassa 178 väärää poistumaa) ---
tarkista("Kausi puuttuu: W5 ja W6 tyhjiä koko kaupungissa (Salo) -> W5 alkaen", puuttuvaKausi([859, 859, 0, 0], 859), 2);
tarkista("Kausi puuttuu: vain W6 tyhjä (Kotka 29.11.) -> W6", puuttuvaKausi([977, 977, 700, 0], 977), 3);
tarkista("Kausi puuttuu: koko syöte tyhjä -> W1", puuttuvaKausi([0, 0, 0, 0], 859), 0);
tarkista("Kausi ei puutu: yhdelläkin pysäkillä kaukolähtöjä", puuttuvaKausi([859, 859, 0, 1], 859), -1);
tarkista("Kausi ei puutu: kaikilla viikoilla lähtöjä", puuttuvaKausi([554, 554, 546, 546], 554), -1);
tarkista("Kausi ei puutu: tyhjä viikko keskellä ei ole puuttuva kausi", puuttuvaKausi([500, 0, 480, 490], 500), -1);
tarkista("Kausi ei puutu: alle 10 pysäkkiä", puuttuvaKausi([9, 9, 0, 0], 9), -1);

const t0 = { hash: "TYHJA", n: 0, lines: [] };
const R0 = { depsNear: 7, lines: ["79U"] };
const tila = (v, o) => { const r = nykytila(v, o); return [r.base && r.base.hash, r.base && r.base.n, r.poikkeus]; };
tarkista("Kotka: W2 tyhjä ja W1 muuttunut, kausi puuttuu -> edellinen tila säilyy, pysäkki ei poistu",
  tila({ n0: s("A"), n1: s("B"), n2: t0 }, { prev: "A", rivi: R0, loma: { n2: true }, puuttuu: true }), ["A", 7, "near"]);
tarkista("Sama ilman puuttuvan kauden sääntöä -> tyhjä tila (väärä poistuma, juurisyy)",
  (r => [r.base.hash, r.base.n])(classifyNear(s("B"), t0, t0, t0, "A")), ["TYHJA", 0]);
tarkista("Kausi puuttuu: W1 = edellinen tila -> nykytila W1, jouluviikko W2 poikkeuksena",
  tila({ n0: s("A"), n1: s("A"), n2: s("L") }, { prev: "A", rivi: R0, loma: { n2: true }, puuttuu: true }), ["A", 1, "near2"]);
tarkista("Kausi puuttuu: W1 = edellinen tila, W2 tyhjä -> ei poikkeusviikkoa",
  tila({ n0: s("A"), n1: s("A"), n2: t0 }, { prev: "A", rivi: R0, loma: { n2: true }, puuttuu: true }), ["A", 1, ""]);
tarkista("Kausi puuttuu: tämä ja ensi viikko samat ja eroavat edellisestä -> uusi nykytila (muuttunut)",
  tila({ n0: s("B"), n1: s("B"), n2: t0 }, { prev: "A", rivi: R0, loma: { n2: true }, puuttuu: true }), ["B", 1, ""]);
tarkista("Kausi puuttuu: kaksi poikkeavaa viikkoa, sitten edellinen tila palaa -> edellinen säilyy",
  tila({ n0: s("B"), n1: s("B"), n2: s("A") }, { prev: "A", rivi: R0, puuttuu: true }), ["A", 1, "near"]);
tarkista("Kausi puuttuu: kaksi samaa jouluviikkoa -> edellinen tila säilyy",
  tila({ n0: s("L"), n1: s("L"), n2: undefined }, { prev: "A", rivi: R0, loma: { n0: true, n1: true, n2: true }, puuttuu: true }), ["A", 7, "near"]);
tarkista("Kausi puuttuu: ei lähtöjä tällä eikä ensi viikolla -> tyhjä tila (oikea poistuma)",
  tila({ n0: t0, n1: t0, n2: t0 }, { prev: "A", rivi: R0, loma: { n2: true }, puuttuu: true }), ["TYHJA", 0, ""]);
tarkista("Kausi puuttuu: koko syöte tyhjä -> edellinen tila säilyy",
  tila({}, { prev: "A", rivi: R0, puuttuu: true }), ["A", 7, ""]);
tarkista("Kausi puuttuu: ei edellistä ajoa -> ensimmäinen viikko, jolla on lähtöjä",
  tila({ n0: t0, n1: s("B"), n2: s("C") }, { puuttuu: true }), ["B", 1, "near2"]);
tarkista("Kausi puuttuu: ei edellistä ajoa eikä lähtöjä -> ei tilaa", tila({}, { puuttuu: true }), [null, null, ""]);

// --- Jouluviikot (simuloitu ajo 13.12.2026: Pori 703/1074 "tulosta nyt" joululoman takia) ---
tarkista("Jouluviikko: tiistait 15.12., 22.12., 29.12., 5.1., 12.1.",
  ["2026-12-15", "2026-12-22", "2026-12-29", "2027-01-05", "2027-01-12"].map(jouluviikko), [false, true, true, true, false]);
tarkista("Viikko ennen joulua: ajoissa 13.12. ja 20.12. viikko 14.12., muulloin viikko itse",
  ["2026-12-21", "2026-12-28", "2026-12-14", "2027-01-11"].map(viikkoEnnenJoulua), ["2026-12-14", "2026-12-14", "2026-12-14", "2027-01-11"]);
// Lahti 71 -> 71B ma 21.12.2026 (pysäkki 140061), koulupäivinä lisäksi lomavuorot 21.12.-6.1.: muutospäivä luetaan viikosta 14.12.
const joulu = new Map();
for (let d = new Date("2026-12-14T12:00:00Z"); d < new Date("2027-01-25T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) {
  const p = d.toISOString().slice(0, 10), vkl = [0, 6].includes(d.getUTCDay());
  joulu.set(p, vkl ? (p < "2026-12-21" ? "VL" : "UL") : p < "2026-12-21" ? "VA" : p <= "2027-01-06" ? "LOMA" : "UA");
}
tarkista("Säilytetty nykytila: muutospäivä viikosta ennen joulua (viikonloppu vaihtui 21.12. viikolla)",
  firstChangeDay(joulu, viikkoEnnenJoulua("2026-12-21"), "2027-01-11", "2027-01-18", () => false), "2026-12-26");
tarkista("Sama lomaviikosta luettuna antaisi myöhemmän päivän (juurisyy)",
  firstChangeDay(joulu, "2026-12-28", "2027-01-11", "2027-01-18", () => false), "2027-01-07");
const JL = { n1: true, n2: true };
tarkista("Pori 13.12.: W1 = W2 = loma, kauko = edellinen tila -> edellinen säilyy, poikkeusviikko",
  tila({ n1: s("L"), n2: s("L"), f1: s("A"), f2: s("A") }, { prev: "A", rivi: R0, loma: JL }), ["A", 7, "near"]);
tarkista("Jouluviikot ja uusi aikataulu tammikuussa -> edellinen säilyy (kauko näyttää muutoksen)",
  tila({ n1: s("L"), n2: s("L"), f1: s("C"), f2: s("C") }, { prev: "A", rivi: R0, loma: JL }), ["A", 7, "near"]);
tarkista("Uusi aikataulu alkoi ennen joulua ja jatkuu tammikuussa -> uusi nykytila",
  tila({ n1: s("C"), n2: s("C"), f1: s("C"), f2: s("C") }, { prev: "A", rivi: R0, loma: JL }), ["C", 1, ""]);
tarkista("Sama ero muulloin kuin jouluna -> uusi nykytila kuten ennen",
  tila({ n1: s("L"), n2: s("L"), f1: s("A"), f2: s("A") }, { prev: "A", rivi: R0, loma: {} }), ["L", 1, ""]);
tarkista("Jouluviikot ilman edellistä ajoa -> kuten ennen",
  tila({ n1: s("L"), n2: s("L"), f1: s("A"), f2: s("A") }, { loma: JL }), ["L", 1, ""]);

// --- Puuttuvat vuorot (Joensuu 6.12.2026: kevään kouluvuorot puuttuivat aineistosta, 726/1599 pysäkkiä "tulossa") ---
const J = (...xs) => new Set(xs);
const vuorot = (nyt, kauko, loma, lakanneet = J()) => { const r = puuttuvatVuorot(nyt, kauko, loma, lakanneet); return [[...r.puuttuvat.keys()], r.vain]; };
tarkista("Lähdöt joukoksi: määränpään pilkku ei katkaise lähtöä",
  [...lahtojoukko("tue:1|Keskusta, Tori|07:30,1|Satama|08:00\nsat:\nsun:2|Asema|24:10")], ["tue 1|Keskusta, Tori|07:30", "tue 1|Satama|08:00", "sun 2|Asema|24:10"]);
tarkista("Lomapäivä: tiistai 29.12.2026 ja 28.12.2027; tiistait pyhiä 2024 -> pe 27.12.; ei joulua välissä -> null; loppu 29.12. -> ma 28.12.",
  [lomapaiva("2026-12-14", "2027-01-12"), lomapaiva("2027-12-13", "2028-01-11"), lomapaiva("2024-12-09", "2025-01-14"), lomapaiva("2027-01-11", "2027-02-16"), lomapaiva("2026-11-30", "2026-12-29")],
  ["2026-12-29", "2027-12-28", "2024-12-27", null, "2026-12-28"]);
tarkista("Kouluvuoro katoaa, muu ennallaan -> puuttuu",
  vuorot(J("tue 4|A|07:30", "tue 4|A|09:00"), J("tue 4|A|09:00"), J("4|A|09:00")), [["4"], true]);
tarkista("Sama ilman joulua välissä -> tavallinen muutos", vuorot(J("tue 4|A|07:30", "tue 4|A|09:00"), J("tue 4|A|09:00"), null), [[], false]);
tarkista("Vuoro, joka ajaa myös lomalla, katoaa -> tavallinen muutos",
  vuorot(J("tue 4|A|20:30", "tue 4|A|09:00"), J("tue 4|A|09:00"), J("4|A|09:00", "4|A|20:30")), [[], false]);
tarkista("Yksi kolmesta kadonneesta ajaa samaan aikaan myös lomalla (Joensuu linja 203) -> puuttuu",
  vuorot(J("tue 203|A|08:42", "tue 203|A|09:42", "tue 203|A|12:42"), J(), J("203|A|08:42")), [["203"], true]);
tarkista("Viikonloppuvuoro katoaa -> tavallinen muutos", vuorot(J("tue 4|A|07:30", "sat 4|A|10:00"), J(), J()), [[], false]);
tarkista("Kouluvuoron kellonaika muuttuu -> tavallinen muutos", vuorot(J("tue 4|A|07:30"), J("tue 4|A|07:35"), J()), [[], false]);
tarkista("Koko linja katoaa kaupungista -> puuttuu (myös viikonloput, myös ilman joulua)",
  vuorot(J("tue 9|A|07:30", "sat 9|A|10:00", "tue 1|B|08:00"), J("tue 1|B|08:00"), null, J("9")), [["9"], true]);
tarkista("Linjalta puuttuu kouluvuoroja ja toinen linja muuttuu -> merkintä ja muutos",
  vuorot(J("tue 4|A|07:30", "tue 2|B|08:00"), J("tue 2|B|08:05"), J("2|B|08:00")), [["4"], false]);
tarkista("Linjalta puuttuu kouluvuoroja ja pysäkille tulee uusi linja -> merkintä ja muutos",
  vuorot(J("tue 4|A|07:30", "tue 4|A|09:00"), J("tue 4|A|09:00", "tue 7|B|10:00"), J("4|A|09:00")), [["4"], false]);
tarkista("Merkintä on voimassa 28 vrk viimeisestä ajopäivästä",
  [["2027-01-19"], ["2027-01-20"]].map(([pv]) => merkintaVoimassa({ puuttuvat: ["9"], tiedossa: "2026-12-22" }, pv)), [true, false]);

// Koko ajo (runCity) kuvitteellisella syötteellä viikosta toiseen. Kouluvuorot ja linja 9 loppuvat aineistossa 22.12.
const OikeaDate = Date;
// palaa = ajopäivä, josta alkaen kevään kouluvuorot ovat aineistossa (alkaa = niiden ensimmäinen päivä); katoaa = ajopäivä, johon asti.
function syote({ palaa = "", katoaa = "", alkaa = "2027-01-07", pysakitKatoavat = false, linja6 = false, tanaan }) {
  const keva = (palaa && tanaan >= palaa) || (katoaa && tanaan < katoaa);
  const koulu = d => d <= "2026-12-22" || (keva && d >= alkaa);
  const L = { // linja -> lähdöt päivänä d (w = viikonpäivä)
    1: () => ["1|Tori|08:00", "1|Tori|12:00"],
    9: (d, w) => (w > 0 && w < 6 && koulu(d) ? ["9|Koulu|07:30"] : []),
    4: (d, w) => ["4|Asema|09:00", ...(w > 0 && w < 6 && koulu(d) ? ["4|Asema, koulu|07:45", "4|Asema|14:15"] : []),
      ...(w > 0 && w < 6 && d > "2026-12-22" && d < "2027-01-06" ? ["4|Asema|14:15"] : [])], // lomalla eri vuoro samaan aikaan (Joensuu 203)
    2: d => [d < "2027-01-02" ? "2|Satama|10:00" : "2|Satama|10:10"],
    5: (d, w) => ["5|Lahti|11:00", ...(w > 0 && w < 6 && d < "2027-01-04" ? ["5|Lahti|21:00"] : [])],
    3: (d, w) => ["3|Ranta|13:00", ...(w > 0 && w < 6 && (d <= "2026-12-18" || d >= "2027-01-07") ? ["3|Ranta|07:50"] : [])],
    6: d => (d <= "2026-12-31" ? ["6|Kylä|15:00"] : []),
  };
  const P = { A: [1, 9], B: [9], C: [4], D: [2], E: [4, 2], F: linja6 ? [1, 6] : [1], G: [5], H: [3] };
  return async (url, o) => {
    const { query, variables } = JSON.parse(o.body), data = {};
    if (query.includes("feeds {")) data.feeds = [{ feedId: "T" }];
    else if (query.includes("routes(feeds")) data.routes = Object.keys(L).map(l => ({ shortName: l, patterns: [{ stops: Object.keys(P)
      .filter(p => P[p].includes(+l) && !(pysakitKatoavat && p === "B" && tanaan > "2026-12-22")).map(p => ({ gtfsId: "T:" + p, name: p, code: "" })) }] }));
    else for (const [, alias, i, d] of query.matchAll(/(\w+): stop\(id: \$i(\d+)\) \{ stoptimesForServiceDate\(date: "(\d{8})"\)/g)) {
      const p = variables["i" + i].slice(2), pv = d.replace(/(\d{4})(\d\d)(\d\d)/, "$1-$2-$3"), w = new OikeaDate(pv + "T12:00:00Z").getUTCDay();
      data[alias] = { stoptimesForServiceDate: P[p].flatMap(l => L[l](pv, w)).map(x => { const [r, h, a] = x.split("|"), [t, m] = a.split(":");
        return { pattern: { stops: [] }, stoptimes: [{ scheduledDeparture: t * 3600 + m * 60, headsign: h, trip: { route: { shortName: r } } }] }; }) };
    }
    return { ok: true, status: 200, json: async () => ({ data }) };
  };
}
async function ketju(asetukset, ajot) {
  const oikeaFetch = globalThis.fetch, loki = console.log, tulos = {};
  fs.rmSync(path.join(process.env.OUT_DIR, "testi.json"), { force: true });
  try {
    console.log = () => {};
    for (const aika of ajot) {
      globalThis.Date = class extends OikeaDate { constructor(...a) { if (a.length) super(...a); else super(aika + "T09:00:00Z"); } static now() { return new OikeaDate(aika + "T09:00:00Z").getTime(); } };
      globalThis.fetch = syote({ ...asetukset, tanaan: aika });
      const y = await runCity("testi", { feedMatch: /^T$/ }, {});
      const j = JSON.parse(fs.readFileSync(path.join(process.env.OUT_DIR, "testi.json"), "utf8"));
      const nimet = f => j.pysakit.filter(f).map(p => p.name).sort().join("");
      tulos[aika] = { tulossa: nimet(p => p.tulossa), muuttunut: nimet(p => p.muuttunut), tarkista: nimet(p => p.puuttuvat), poistuneet: j.poistuneet.map(p => p.name).join(""),
        puuttuvat: y.puuttuvat, rivit: Object.fromEntries(j.pysakit.map(p => [p.name, p])) };
    }
  } finally { globalThis.Date = OikeaDate; globalThis.fetch = oikeaFetch; console.log = loki; }
  return tulos;
}
const tiivis = t => Object.fromEntries(Object.entries(t).map(([k, x]) => [k.slice(5), [x.tulossa, x.muuttunut, x.tarkista, x.poistuneet].join("/")]));
(async () => {
  const AJOT = ["2026-11-29", "2026-12-06", "2026-12-13", "2026-12-20", "2026-12-27", "2027-01-03", "2027-01-10", "2027-01-17", "2027-01-24", "2027-01-31"];
  // Sarakkeet: tulossa / muuttunut / tarkista / poistuneet. A = linjat 1 ja 9, B = vain 9, C = 4 (osa kouluvuoroja), D = 2 (aika muuttuu 2.1.),
  // E = 4 ja 2, F = 1, G = 5 (iltavuoro, joka ajaa myös lomalla, lakkaa 4.1.), H = 3 (kouluvuoro jatkuu 7.1.).
  // Ajo 29.11.: W5 on 5.1. eli lomaa, joten linjan 4 puute (C, E) näkyy vasta 6.12. Ajo 20.12.: W1 ja W2 ovat lomaa, joten E muuttuu vasta 27.12.
  const a = await ketju({}, AJOT);
  tarkista("Ketju: puuttuvat kouluvuorot ja linja ovat tarkistettavia 28 vrk, sitten muuttuneita ja poistuneita; muut muutokset kuten ennen",
    tiivis(a), { "11-29": "DG//AB/", "12-06": "DEG//ABCE/", "12-13": "DEG//ABCE/", "12-20": "EG/D/ABCE/", "12-27": "/EG/ABCE/", "01-03": "//ABCE/",
      "01-10": "//ABCE/", "01-17": "//ABCE/", "01-24": "/AC//B", "01-31": "///B" });
  tarkista("Ketju 6.12.: linjat ja viimeinen ajopäivä yhteenvedossa ja riveillä",
    [a["2026-12-06"].puuttuvat, a["2026-12-06"].rivit.A.puuttuvat, a["2026-12-06"].rivit.A.tiedossa, a["2026-12-06"].rivit.E.puuttuvat, a["2026-12-06"].rivit.E.voimaan],
    [[{ pvm: "2026-12-22", linjat: ["4", "9"] }], ["9"], "2026-12-22", ["4"], "2027-01-02"]);
  tarkista("Ketju 10.1.: merkintä ja päivä säilyvät edellisestä raportista", [a["2027-01-10"].puuttuvat, a["2027-01-10"].rivit.B.depsNear], [[{ pvm: "2026-12-22", linjat: ["4", "9"] }], 1]);
  const b = await ketju({ palaa: "2027-01-03" }, AJOT);
  tarkista("Ketju: vuorot palaavat aineistoon 3.1. samoilla ajoilla -> merkintä poistuu; vain E, jonka juliste uusittiin ilman kouluvuoroja, on muuttunut",
    tiivis(b), { "11-29": "DG//AB/", "12-06": "DEG//ABCE/", "12-13": "DEG//ABCE/", "12-20": "EG/D/ABCE/", "12-27": "/EG/ABCE/", "01-03": "/E//",
      "01-10": "///", "01-17": "///", "01-24": "///", "01-31": "///" });
  const c = await ketju({ pysakitKatoavat: true }, AJOT);
  tarkista("Ketju: pysäkki B katoaa syötteestä linjan mukana -> sama tulos kuin pysäkin jäädessä", tiivis(c), tiivis(a));

  const f6 = (await ketju({ linja6: true }, ["2026-12-06"]))["2026-12-06"];
  tarkista("Ketju: koko linja loppuu 31.12. ja ajaa myös lomalla -> päivä on linjan viimeinen ajopäivä (Vaasa 44)",
    [f6.puuttuvat, f6.rivit.F.puuttuvat, f6.rivit.F.tiedossa], [[{ pvm: "2026-12-22", linjat: ["4", "9"] }, { pvm: "2026-12-31", linjat: ["6"] }], ["6"], "2026-12-31"]);

  const d = await ketju({ palaa: "2026-12-06", alkaa: "2027-01-18" }, AJOT.slice(0, 3));
  tarkista("Ketju: vuorot palaavat W6:lla (ajo 6.12.) -> merkintä poistuu heti", tiivis(d), { "11-29": "DG//AB/", "12-06": "DG///", "12-13": "DEG///" });
  const katoavat = async pv => tiivis(await ketju({ katoaa: pv }, AJOT));
  tarkista("Ketju: vuorot katoavat aineistosta 20.12. -> tarkistettavia, ei tulostuskehotusta", await katoavat("2026-12-20"),
    { "11-29": "DG///", "12-06": "DEG///", "12-13": "DEG///", "12-20": "EG/D/ABCE/", "12-27": "/EG/ABCE/", "01-03": "//ABCE/",
      "01-10": "//ABCE/", "01-17": "//ABCE/", "01-24": "/AC//B", "01-31": "///B" });
  // E muuttui jo loman aikana (2.1.), joten sen tilaa ei löydy viikolta ennen joulua: pysäkki on muuttunut ilman merkintää (tunnettu raja).
  tarkista("Ketju: vuorot katoavat aineistosta 3.1. -> tarkistettavia, ei tulostuskehotusta", await katoavat("2027-01-03"),
    { "11-29": "DG///", "12-06": "DEG///", "12-13": "DEG///", "12-20": "EG/D//", "12-27": "/EG//", "01-03": "/E/ABC/",
      "01-10": "//ABC/", "01-17": "//ABC/", "01-24": "/AC//B", "01-31": "///B" });

  fs.rmSync(process.env.OUT_DIR, { recursive: true, force: true });
  console.log(`\nmuutosvahdin luokittelu: ${ok} OK, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
