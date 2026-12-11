// Datavahdin päätöslogiikan yksikkötesti (ei verkkoa). Jokainen rikottu viittaus fixturessa on kaadettava
// FAILiksi, ja ehjä fixture ei saa FAILata. Ajo: node tests/datavahti.test.js
const { evaluate, lineRefs, smokePins, dayList, HORIZON_DAYS } = require("./datavahti.js");

let ok = 0, fail = 0;
function tarkista(nimi, ehto, lisa) {
  ehto ? ok++ : fail++;
  console.log(`${ehto ? "OK  " : "FAIL"} ${nimi}${ehto ? "" : " | " + JSON.stringify(lisa)}`);
}

const days = dayList(HORIZON_DAYS, new Date(2026, 9, 12));
const ajaa = (alku = 0) => days.map((_, i) => (i >= alku ? 10 : 0));
const cfg = () => ({
  feedMatch: /^Testi$/,
  corridors: [{ key: "keskusta", lines: ["1", "192V"] }],
  vihko: { sections: [{ key: "a", lines: ["1"] }], combos: [{ key: "c", lines: ["1", "192V"] }] },
  deskHomeStop: { id: "Testi:100", name: "Tori" },
  centerStopNames: ["Tori"],
  hubs: [{ key: "asema", name: "Asema", allow: ["A", "B"] }],
  rail: "TST",
});
const snap = () => ({
  router: "waltti", feeds: ["Testi"], feed: "Testi", days,
  routes: [{ gtfsId: "Testi:1", shortName: "1", mode: "BUS" }, { gtfsId: "Testi:192V", shortName: "192V", mode: "BUS" }],
  service: { "Testi:1": ajaa(), "Testi:192V": ajaa() },
  stops: { "Testi:100": { found: true, name: "Tori A", deps: 120 }, "Testi:200": { found: true, name: "Asema", deps: 50 } },
  names: { Tori: [{ gtfsId: "Testi:100", name: "Tori A", routes: [{ gtfsId: "Testi:1" }] }] },
  hubs: { asema: [{ gtfsId: "Testi:300", name: "Asema", platformCode: "A", routes: [{ gtfsId: "Testi:1" }] },
    { gtfsId: "Testi:301", name: "Asema", platformCode: "B", routes: [{ gtfsId: "Testi:1" }] }] },
});
const ctx = () => ({ pins: { testi: [{ field: "posterStopId", id: "Testi:200" }] },
  stations: new Map([["TST", { stationShortCode: "TST", stationName: "Testilä", passengerTraffic: true }]]) });
const fails = res => res.filter(r => r.level === "FAIL");
const has = (res, level, re) => res.some(r => r.level === level && re.test(r.check + " " + r.msg));

// 0) Ehjä tilanne: ei FAILia eikä WARNia
{
  const r = evaluate("testi", cfg(), snap(), ctx());
  tarkista("ehjä fixture: 0 FAIL, 0 WARN", !fails(r).length && !r.some(x => x.level === "WARN"), r.filter(x => x.level !== "PASS"));
}
// 1) Raaseporin tapaus: syöte muutti "192V" -> "192_V". Sovellus tunnistaa ja näyttää molemmat muodot (10.10.2026),
//    joten muotoero hyväksytään ja kerrotaan, mutta erotinmerkkiä vaille erilainen tunnus on yhä FAIL.
{
  const s = snap(); s.routes[1] = { gtfsId: "Testi:192V", shortName: "192_V", mode: "BUS" };
  const r = evaluate("testi", cfg(), s, ctx());
  tarkista("tunnuksen muotoero 192V / 192_V hyväksytään ja kerrotaan", !fails(r).length && has(r, "PASS", /linja 192V \(käytäväpreset keskusta\).*"192_V"/), r.filter(x => x.level !== "PASS"));
  const s2 = snap(); s2.routes[1] = { gtfsId: "Testi:192X", shortName: "192X", mode: "BUS" };
  const r2 = evaluate("testi", cfg(), s2, ctx());
  tarkista("eri tunnus 192X ei kelpaa presetin 192V:ksi = FAIL", has(r2, "FAIL", /linja 192V \(käytäväpreset keskusta\).*puuttuu/), fails(r2));
  tarkista("sama linja vihkon yhdistelmässä = FAIL", has(r2, "FAIL", /linja 192V \(vihkon yhdistelmä c\)/), fails(r2));
}
// 2) Linja poistunut kokonaan
{
  const s = snap(); s.routes.pop();
  tarkista("poistunut presetin linja = FAIL", has(evaluate("testi", cfg(), s, ctx()), "FAIL", /linja 192V.*puuttuu syötteestä/));
}
// 3) Linjalla ei vuoroja tulostusjaksolla
{
  const s = snap(); s.service["Testi:192V"] = days.map(() => 0);
  tarkista(`presetin linja ilman vuoroja ${HORIZON_DAYS} pv = FAIL`, has(evaluate("testi", cfg(), s, ctx()), "FAIL", /linja 192V \(käytäväpreset.*ei vuoroja 84/));
}
// 3b) Kesätauko (10.10.2026): koulupäivälinja ilman vuoroja koko ikkunassa kesäkuussa = WARN, ei FAIL.
//     Sama vuorottomuus lokakuussa on FAIL (yllä), ja toukokuun alussa (ennen taukoa) myös FAIL.
{
  const kesa = dayList(HORIZON_DAYS, new Date(2027, 5, 7));
  const s = { ...snap(), days: kesa, service: { "Testi:1": kesa.map(() => 10), "Testi:192V": kesa.map(() => 0) } };
  const r = evaluate("testi", cfg(), s, ctx());
  tarkista("kesätauko: vuoroton presetin linja = WARN eikä FAIL", has(r, "WARN", /linja 192V \(käytäväpreset.*kesäloma/) && !fails(r).length, r.filter(x => x.level !== "PASS"));
  const touko = dayList(HORIZON_DAYS, new Date(2027, 4, 3));
  const s2 = { ...snap(), days: touko, service: { "Testi:1": touko.map(() => 10), "Testi:192V": touko.map(() => 0) } };
  tarkista("ennen kesätaukoa vuoroton presetin linja = FAIL", has(evaluate("testi", cfg(), s2, ctx()), "FAIL", /linja 192V \(käytäväpreset.*ei vuoroja 84/));
}
// 4) Tauko lähimmän viikon aikana (Kajaanin syysloma): WARN, ei FAIL
{
  const s = snap(); s.service["Testi:192V"] = ajaa(7 + 2);
  const r = evaluate("testi", cfg(), s, ctx());
  tarkista("tauko lähipäivinä = WARN eikä FAIL", has(r, "WARN", /linja 192V.*tauko/) && !fails(r).length, r.filter(x => x.level !== "PASS"));
}
// 5) Tiskin oletuspysäkki
{
  const s = snap(); delete s.stops["Testi:100"];
  tarkista("tiskin oletuspysäkki puuttuu = FAIL", has(evaluate("testi", cfg(), s, ctx()), "FAIL", /tiskin oletuspysäkki Testi:100/));
  const s2 = snap(); s2.stops["Testi:100"] = { found: true, name: "Tori A", deps: 0 };
  tarkista("tiskin oletuspysäkillä 0 lähtöä = FAIL", has(evaluate("testi", cfg(), s2, ctx()), "FAIL", /tiskin oletuspysäkki.*0 lähtöä/));
  const c3 = cfg(); c3.deskHomeStop = { ids: ["Testi:100", "Testi:999"], name: "Asema", terminal: true };
  tarkista("terminaalin ids-listan puuttuva tunnus = FAIL", has(evaluate("testi", c3, snap(), ctx()), "FAIL", /Testi:999/));
  // Varapysäkkilista (ei terminal): FAIL vain, kun millään ei ole lähtöjä.
  const alt = () => { const c = cfg(); c.deskHomeStop = { ids: ["Testi:100", "Testi:101"], name: "Tori" }; return c; };
  const s4 = snap(); s4.stops["Testi:100"] = { found: true, name: "Tori A", deps: 0 }; s4.stops["Testi:101"] = { found: true, name: "Tori X", deps: 90 };
  const r4 = evaluate("testi", alt(), s4, ctx());
  tarkista("varapysäkki käytössä = WARN eikä FAIL", has(r4, "WARN", /tiski käyttää varapysäkkiä Testi:101/) && !fails(r4).length, r4.filter(x => x.level !== "PASS"));
  const s5 = snap(); s5.stops["Testi:101"] = { found: false };
  const r5 = evaluate("testi", alt(), s5, ctx());
  tarkista("siirto ohi: varapysäkki poistunut = WARN eikä FAIL", has(r5, "WARN", /tiskin varapysäkki Testi:101.*poista/) && !fails(r5).length, r5.filter(x => x.level !== "PASS"));
  const s6 = snap(); s6.stops["Testi:100"] = { found: true, name: "Tori A", deps: 0 }; s6.stops["Testi:101"] = { found: false };
  tarkista("varapysäkkilistan kaikilla 0 lähtöä = FAIL", has(evaluate("testi", alt(), s6, ctx()), "FAIL", /millään varapysäkkilistan/));
}
// 6) Smoken pinnattu pysäkki
{
  const s = snap(); s.stops["Testi:200"] = { found: false };
  tarkista("prod-smoken posterStopId puuttuu = FAIL", has(evaluate("testi", cfg(), s, ctx()), "FAIL", /prod-smoke posterStopId Testi:200/));
}
// 7) Solmupysäkin nimi
{
  const s = snap(); s.names.Tori = [];
  tarkista("centerStopNames ei osu = FAIL", has(evaluate("testi", cfg(), s, ctx()), "FAIL", /centerStopNames "Tori"/));
}
// 8) Laiturit
{
  const s = snap(); s.hubs.asema = [{ gtfsId: "Testi:300", name: "Asema", platformCode: "X", routes: [{ gtfsId: "Testi:1" }] }];
  tarkista("allow-suodatus jättää 0 laituria = FAIL", has(evaluate("testi", cfg(), s, ctx()), "FAIL", /laiturit asema/));
  const s2 = snap(); s2.hubs.asema.pop();
  tarkista("yksi allow-tunnus puuttuu = WARN", has(evaluate("testi", cfg(), s2, ctx()), "WARN", /laiturit asema.*B/));
}
// 9) Juna-asema
{
  const c = cfg(); c.rail = ["TST", "XXX"];
  tarkista("tuntematon asemakoodi = FAIL", has(evaluate("testi", c, snap(), ctx()), "FAIL", /juna-asema XXX/));
}
// 10) Feed
{
  const s = snap(); s.feed = null;
  tarkista("feedMatch ei osu = FAIL", has(evaluate("testi", cfg(), s, ctx()), "FAIL", /feedMatch/));
}
// 11) Viittausten keruu ja smoken pinnat oikeasta tiedostosta
{
  const refs = lineRefs(cfg()).map(r => r.line + "@" + r.kind);
  tarkista("lineRefs kerää presetin ja vihkon linjat", refs.includes("192V@preset") && refs.includes("1@vihko"), refs);
  const pins = smokePins();
  tarkista("smokePins lukee prod-smoken pinnat", (pins.lahti || []).some(p => p.id === "Lahti:85811")
    && (pins.kouvola || []).some(p => p.field === "posterStopId"), pins);
}
// 12) Rajapinnan vanhentuvat kentät (tarkistus 9)
{
  const { queryWords } = require("./datavahti.js");
  const words = queryWords("const q = `query ($ids: [String]) { trips { gtfsId serviceId name } }`; const h = `<b>${x} { serviceId }</b>`;");
  tarkista("queryWords poimii kyselyn sanat ja ohittaa HTML-pohjan", words.has("serviceId") && words.has("trips") && !words.has("b"), [...words]);
  const sk = () => ({ deprecated: [{ type: "Trip", field: "serviceId", reason: "Use x" }, { type: "Cluster", field: "name", reason: "Not implemented" }],
    live: ["name", "gtfsId"] });
  const c9 = (schema, known) => ({ ...ctx(), queryWords: words, knownDeprecated: known || [] });
  const sn = schema => ({ ...snap(), schema });
  const r1 = evaluate("testi", cfg(), sn(sk()), c9());
  tarkista("käytössä oleva vanhentunut kenttä ilman listamerkintää = WARN, ei FAIL", has(r1, "WARN", /Trip\.serviceId.*vanhentunut/) && !fails(r1).length, r1.filter(x => x.level !== "PASS"));
  tarkista("kenttä, jonka nimi on voimassa toisella tyypillä (Cluster.name), ei laukaise", !has(r1, "WARN", /Cluster\.name/), r1);
  const r2 = evaluate("testi", cfg(), sn(sk()), c9(null, [{ kentta: "Trip.serviceId", syy: "tunnettu" }]));
  tarkista("tunnettu vanhentunut kenttä listalla = ei WARNia", !r2.some(x => x.level === "WARN"), r2.filter(x => x.level !== "PASS"));
  const r3 = evaluate("testi", cfg(), sn({ error: "HTTP 500" }), c9());
  tarkista("introspektion virhe = WARN, ei hiljainen OK", has(r3, "WARN", /kuvausta ei saatu: HTTP 500/), r3);
  const c = c9(); evaluate("testi", cfg(), sn(sk()), c);
  tarkista("sama router raportoidaan vain kerran", !evaluate("toinen", cfg(), sn(sk()), c).some(x => /vanhentuvat/.test(x.check)));
  const kaikki = JSON.parse(require("fs").readFileSync(__dirname + "/datavahti-vanhentuneet.json", "utf8"));
  tarkista("vanhentuneet.json: jokaisella tyyppi.kenttä ja syy", kaikki.length > 0 && kaikki.every(k => /^\w+\.\w+$/.test(k.kentta) && k.syy), kaikki);
}

console.log(`\n${ok} OK / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
