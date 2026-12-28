// Tilasivun päätökset (tools/tila.js). Aja: node --test tools/tila.test.js
const test = require("node:test");
const assert = require("node:assert");
const { PALVELUT, SYKE_RAJA_H, DATAVAHTI_RAJA_H, DATAVAHTI_VALI_H, edellinenAjo, sivunTila, reittarinTila, luvatTila, datavahtiTila, haeDatavahti, kokoa } = require("./tila.js");

const [REITTARI, LUVAT, JATE] = PALVELUT;
const OK = { ok: true };
const NYT = new Date("2026-10-06T06:00:00Z");

test("sivu ei vastaa: häiriö ja syy näkyy", () => {
  const t = sivunTila(JATE, { ok: false, syy: "HTTP 503" });
  assert.strictEqual(t.tila, "hairio");
  assert.match(t.kuvaus, /HTTP 503/);
});

test("sivun puuttuva mittaus ei ole koskaan toimii", () => {
  assert.strictEqual(sivunTila(JATE, null).tila, "hairio");
  assert.strictEqual(reittarinTila(REITTARI, null, { conclusion: "success", run_started_at: NYT.toISOString() }, []).tila, "hairio");
  assert.strictEqual(luvatTila(LUVAT, null, NYT.toISOString(), NYT).tila, "hairio");
});

test("reittari: sivu vastaa ja smoke läpi", () => {
  const t = reittarinTila(REITTARI, OK, { status: "completed", conclusion: "success", run_started_at: "2026-10-05T11:01:57Z" }, []);
  assert.strictEqual(t.tila, "toimii");
  assert.match(t.kuvaus, /5\.10\.2026 klo 14\.01 meni läpi/);
});

test("reittari: punainen smoke ilman triagen issueta (kuorma) ei ole häiriö", () => {
  const smoke = { status: "completed", conclusion: "failure", run_started_at: "2026-10-05T11:00:00Z" };
  const vanha = [{ created_at: "2026-09-27T10:52:57Z" }]; // pitkään auki ollut, vanhempi kuin ajo
  const t = reittarinTila(REITTARI, OK, smoke, vanha);
  assert.strictEqual(t.tila, "toimii");
  assert.match(t.kuvaus, /ei mennyt läpi/);
});

test("reittari: punainen smoke ja triagen uusi issue on häiriö", () => {
  const smoke = { status: "completed", conclusion: "failure", run_started_at: "2026-10-05T11:00:00Z" };
  const t = reittarinTila(REITTARI, OK, smoke, [{ created_at: "2026-10-05T11:40:00Z" }]);
  assert.strictEqual(t.tila, "hairio");
});

test("reittari: smoken lukuvirhe ei kaada sivun mittausta", () => {
  const t = reittarinTila(REITTARI, OK, null, []);
  assert.strictEqual(t.tila, "toimii");
  assert.match(t.kuvaus, /ei saatu luettua/);
});

test("luvat: tuore syke toimii, raja ylittyy häiriöksi", () => {
  const tuore = new Date(NYT.getTime() - (SYKE_RAJA_H - 1) * 3600000).toISOString();
  const vanha = new Date(NYT.getTime() - (SYKE_RAJA_H + 1) * 3600000).toISOString();
  assert.strictEqual(luvatTila(LUVAT, OK, tuore, NYT).tila, "toimii");
  const t = luvatTila(LUVAT, OK, vanha, NYT);
  assert.strictEqual(t.tila, "hairio");
  assert.match(t.kuvaus, /yli 36 tuntiin/);
});

test("luvat: lukematon tai virheellinen syke on häiriö", () => {
  assert.strictEqual(luvatTila(LUVAT, OK, null, NYT).tila, "hairio");
  assert.strictEqual(luvatTila(LUVAT, OK, "ei aika", NYT).tila, "hairio");
});

const palvelu = (id, tila) => ({ id, nimi: id, tila, kuvaus: "k", lahde: "l" });

test("kokoa: ensimmäinen ajo ei keksi tapahtumia", () => {
  const d = kokoa(null, [palvelu("reittari", "hairio")], NYT);
  assert.deepStrictEqual(d.tapahtumat, []);
  assert.strictEqual(d.paivitetty, NYT.toISOString());
  assert.strictEqual(d.palvelut[0].viimeisin_tarkistus, NYT.toISOString());
  assert.ok(d.vanhenee_tuntia > 0);
  assert.strictEqual(d.esimerkki, undefined);
});

test("kokoa: tilan muutos kirjaa tapahtuman, sama tila ei", () => {
  const ed = kokoa(null, [palvelu("reittari", "toimii"), palvelu("jate", "toimii")], new Date("2026-10-06T05:00:00Z"));
  const d = kokoa(ed, [palvelu("reittari", "hairio"), palvelu("jate", "toimii")], NYT);
  assert.strictEqual(d.tapahtumat.length, 1);
  assert.strictEqual(d.tapahtumat[0].palvelu, "reittari");
  assert.match(d.tapahtumat[0].teksti, /häiriö \(aiemmin toimii\)/);
  const palautui = kokoa(d, [palvelu("reittari", "toimii"), palvelu("jate", "toimii")], new Date("2026-10-06T07:00:00Z"));
  assert.strictEqual(palautui.tapahtumat.length, 2);
  assert.match(palautui.tapahtumat[0].teksti, /toimii \(aiemmin häiriö\)/);
});

test("kokoa: edellisen tiedoston tarkistettavana kirjataan kuvauksineen, ja paluu toimivaksi on tavallinen tilamuutos", () => {
  const ed = kokoa(null, [palvelu("kesatyosetelit", "toimii")], new Date("2026-10-06T05:00:00Z"));
  const d = kokoa(ed, [{ ...palvelu("kesatyosetelit", "tarkistettavana"), kuvaus: "Datavahti huomasi muutoksen." }], NYT);
  assert.strictEqual(d.tapahtumat.length, 1);
  assert.strictEqual(d.tapahtumat[0].teksti, "kesatyosetelit: tarkistettavana (aiemmin toimii). Datavahti huomasi muutoksen.");
  const palautui = kokoa(d, [palvelu("kesatyosetelit", "toimii")], new Date("2026-10-06T07:00:00Z"));
  assert.strictEqual(palautui.tapahtumat[0].teksti, "kesatyosetelit: toimii (aiemmin tarkistettavana).");
  const hairioksi = kokoa(d, [palvelu("kesatyosetelit", "hairio")], new Date("2026-10-06T07:00:00Z"));
  assert.match(hairioksi.tapahtumat[0].teksti, /häiriö \(aiemmin tarkistettavana\)/);
});

test("kokoa: vanhat tapahtumat karsitaan ja määrä rajataan", () => {
  const vanha = { aika: "2026-06-01T00:00:00Z", palvelu: "x", teksti: "vanha" };
  const tuoreet = Array.from({ length: 12 }, (_, i) => ({ aika: "2026-10-0" + (1 + (i % 5)) + "T00:00:00Z", palvelu: "x", teksti: "t" + i }));
  const d = kokoa({ palvelut: [], tapahtumat: tuoreet.concat([vanha]) }, [palvelu("reittari", "toimii")], NYT);
  assert.strictEqual(d.tapahtumat.length, 10);
  assert.ok(!d.tapahtumat.some(t => t.teksti === "vanha"));
});

// ── Datavahdin palvelut (10.10.2026) ─────────────────────────────────────────

const DATAVAHDIT = PALVELUT.filter(p => p.datavahti);
const DM = DATAVAHDIT.find(p => !p.url);
const ajo = (conclusion, tuntiaSitten = 3, edellinen = null) => ({ conclusion, run_started_at: new Date(NYT.getTime() - tuntiaSitten * 3600000).toISOString(), edellinen });

test("datavahti: viisi ilman julkista sivua, kaksi julkaistua demoa sivun kanssa, yksilöivät tunnukset ja repot", () => {
  assert.deepStrictEqual(DATAVAHDIT.filter(p => !p.url).map(p => p.id), ["de-minimis-rekisteri", "tapahtumaluvat", "uimavesitiedotus", "kulttuurivierailut", "elinvoimapaketti"]);
  assert.deepStrictEqual(DATAVAHDIT.filter(p => p.url).map(p => p.id), ["tyonantajatuet", "kesatyosetelit"]);
  assert.strictEqual(new Set(PALVELUT.map(p => p.id)).size, PALVELUT.length);
  for (const p of DATAVAHDIT) {
    assert.match(p.datavahti, /^Veikkoville\/[a-z-]+$/);
    assert.match(p.nimi, /^Savikurki /);
  }
  for (const p of PALVELUT.filter(p => p.url && /pages\.dev/.test(p.url) && p.id !== "jatehuollon-asiointi")) {
    assert.match(p.url, /^https:\/\/savikurki-[a-z]+\.pages\.dev\/$/);
    assert.ok(p.otsikko && p.nimi.includes(p.otsikko.replace(/^Savikurki /, "")), p.id);
    assert.strictEqual(p.esittely, p.url.replace(/^https:\/\//, "").replace(/\/$/, ""));
  }
});

test("datavahti: tuore vihreä ajo toimii; yksi punainen vihreän jälkeen toimii, kaksi peräkkäistä on häiriö (16.12.2026)", () => {
  const ok = datavahtiTila(DM, null, ajo("success"), NYT);
  assert.strictEqual(ok.tila, "toimii");
  assert.match(ok.kuvaus, /esitellään pyynnöstä/);
  assert.match(ok.kuvaus, /: demo toimi\.$/);
  const vihrea = ajo("success", 27);
  const yksi = datavahtiTila(DM, null, ajo("failure", 3, vihrea), NYT);
  assert.strictEqual(yksi.tila, "toimii");
  assert.match(yksi.kuvaus, /Datavahti 5\.10\.2026 klo \d\d\.\d\d: demo toimi\. Uusin ajo 6\.10\.2026 .* ei mennyt läpi\. Häiriö kirjataan, jos sama toistuu seuraavassa ajossa\./);
  assert.strictEqual(datavahtiTila(DM, null, ajo("timed_out", 3, vihrea), NYT).tila, "toimii");
  const kaksi = datavahtiTila(DM, null, ajo("failure", 3, ajo("failure", 27)), NYT);
  assert.strictEqual(kaksi.tila, "hairio");
  assert.match(kaksi.kuvaus, /löysi demosta vian kahdessa peräkkäisessä ajossa \(viimeksi 6\.10\.2026 klo \d\d\.\d\d\), ja korjaus on kesken\./);
  assert.strictEqual(datavahtiTila(DM, null, ajo("failure", 3, ajo("timed_out", 27)), NYT).tila, "hairio");
  assert.strictEqual(datavahtiTila(DM, null, ajo("timed_out", 3, ajo("failure", 27)), NYT).tila, "hairio");
  // Vihreä ajo punaisten jälkeen palauttaa toimivaksi.
  assert.strictEqual(datavahtiTila(DM, null, ajo("success", 3, ajo("failure", 27)), NYT).tila, "toimii");
  // Tarkistettavana-tilaa ei enää tuoteta millään ajoyhdistelmällä.
  for (const a of ["success", "failure", "timed_out", "cancelled"]) for (const b of [null, "success", "failure", "timed_out", "cancelled"]) {
    assert.notStrictEqual(datavahtiTila(DM, null, ajo(a, 3, b && ajo(b, 27)), NYT).tila, "tarkistettavana", a + "/" + b);
  }
});

test("datavahti: punainen ajo ilman edeltävää onnistunutta ajoa on ei_tietoa ilman julkista sivua", () => {
  const ilman = datavahtiTila(DM, null, ajo("failure"), NYT);
  assert.strictEqual(ilman.tila, "ei_tietoa");
  assert.match(ilman.kuvaus, /ei mennyt läpi, eikä sitä edeltävää onnistunutta ajoa ole\./);
  assert.strictEqual(datavahtiTila(DM, null, ajo("failure", 3, ajo("cancelled", 27)), NYT).tila, "ei_tietoa");
});

test("datavahti: lukematon, puuttuva, vanha tai keskeytynyt ajo ei ole koskaan toimii ilman julkista sivua", () => {
  assert.strictEqual(datavahtiTila(DM, null, null, NYT).tila, "ei_tietoa");
  assert.strictEqual(datavahtiTila(DM, null, { puuttuu: true }, NYT).tila, "ei_tietoa");
  const vanha = datavahtiTila(DM, null, ajo("success", DATAVAHTI_RAJA_H + 1), NYT);
  assert.strictEqual(vanha.tila, "ei_tietoa");
  assert.match(vanha.kuvaus, /yli 50 tuntia/);
  assert.strictEqual(datavahtiTila(DM, null, ajo("success", DATAVAHTI_RAJA_H - 1), NYT).tila, "toimii");
  assert.strictEqual(datavahtiTila(DM, null, ajo("cancelled"), NYT).tila, "ei_tietoa");
  assert.strictEqual(datavahtiTila(DM, null, { conclusion: "success", run_started_at: "ei aika" }, NYT).tila, "ei_tietoa");
});

test("datavahti: julkaistun demon sivu on perusehto", () => {
  const julkaistu = { ...DM, url: "https://demo.test/", otsikko: "De minimis", esittely: "demo.test" };
  assert.strictEqual(datavahtiTila(julkaistu, { ok: false, syy: "HTTP 500" }, ajo("success"), NYT).tila, "hairio");
  const lukematon = datavahtiTila(julkaistu, OK, null, NYT);
  assert.strictEqual(lukematon.tila, "toimii");
  assert.match(lukematon.kuvaus, /ei saatu luettua/);
  assert.strictEqual(datavahtiTila(julkaistu, OK, ajo("failure", 3, ajo("success", 27)), NYT).tila, "toimii");
  // Julkinen sivu vastaa, mutta datavahdin punainen ajo ilman edeltävää vihreää: sivu on mitattu, joten toimii.
  assert.strictEqual(datavahtiTila(julkaistu, OK, ajo("failure"), NYT).tila, "toimii");
  assert.strictEqual(datavahtiTila(julkaistu, OK, ajo("failure", 3, ajo("failure", 27)), NYT).tila, "hairio");
  // Sivu, joka ei vastaa, on häiriö datavahdin tuloksesta riippumatta.
  assert.strictEqual(datavahtiTila(julkaistu, { ok: false, syy: "HTTP 500" }, ajo("failure"), NYT).tila, "hairio");
});

test("datavahti: GitHubin vastaus luetaan oikein (404 = ei näkyvyyttä, tyhjä = ei ajoja)", async () => {
  const alkup = global.fetch;
  const kutsut = [];
  const vastaa = (status, body) => async (url, valinnat) => {
    if (/\/jobs\?/.test(url)) return new Response(JSON.stringify({ jobs: [{ steps: [{ name: "Set up job" }] }] }), { status: 200 });
    kutsut.push({ url, auth: valinnat.headers.authorization });
    return new Response(JSON.stringify(body), { status });
  };
  const ymp = { DATAVAHTI_TOKEN: process.env.DATAVAHTI_TOKEN, GH_TOKEN: process.env.GH_TOKEN };
  try {
    process.env.GH_TOKEN = "oma";
    delete process.env.DATAVAHTI_TOKEN;
    global.fetch = vastaa(404, { message: "Not Found" });
    const virhe = console.error;
    console.error = () => {};
    try { assert.strictEqual(await haeDatavahti("Veikkoville/uimavesi"), null); } finally { console.error = virhe; }
    assert.match(kutsut[0].url, /\/repos\/Veikkoville\/uimavesi\/actions\/workflows\/datavahti\.yml\/runs\?branch=master&per_page=20&/);
    assert.ok(!/status=/.test(kutsut[0].url), "status-suodatin jättää tuoreita ajoja pois (16.12.2026)");
    assert.strictEqual(kutsut[0].auth, "Bearer oma", "ilman lukutokenia käytetään GITHUB_TOKENia");
    process.env.DATAVAHTI_TOKEN = "luku";
    global.fetch = vastaa(200, { total_count: 0, workflow_runs: [] });
    assert.deepStrictEqual(await haeDatavahti("Veikkoville/uimavesi"), { puuttuu: true });
    assert.strictEqual(kutsut[1].auth, "Bearer luku");
    global.fetch = vastaa(200, { workflow_runs: [{ status: "completed", conclusion: "failure", run_started_at: "2026-10-06T09:41:00Z", html_url: "https://github.com/x" }] });
    assert.deepStrictEqual(await haeDatavahti("Veikkoville/uimavesi"), { conclusion: "failure", run_started_at: "2026-10-06T09:41:00Z", edellinen: null });
    global.fetch = vastaa(200, { workflow_runs: [
      { status: "completed", conclusion: "failure", run_started_at: "2026-10-06T09:41:00Z" },
      { status: "completed", conclusion: "success", run_started_at: "2026-10-05T00:23:00Z" },
    ] });
    assert.deepStrictEqual(await haeDatavahti("Veikkoville/uimavesi"), {
      conclusion: "failure", run_started_at: "2026-10-06T09:41:00Z",
      edellinen: { conclusion: "success", run_started_at: "2026-10-05T00:23:00Z" },
    });
    // Käynnissä oleva ajo ohitetaan (valmiit poimitaan vastauksesta, ei status-suodattimella).
    global.fetch = vastaa(200, { workflow_runs: [
      { status: "in_progress", conclusion: null, run_started_at: "2026-10-06T10:00:00Z" },
      { status: "completed", conclusion: "success", run_started_at: "2026-10-06T09:41:00Z" },
    ] });
    assert.deepStrictEqual(await haeDatavahti("Veikkoville/uimavesi"), { conclusion: "success", run_started_at: "2026-10-06T09:41:00Z", edellinen: null });
    // Saman yön varakopioajo ja käsin käynnistetty uusinta ohitetaan, ja keskeytynyt ajo ohitetaan.
    global.fetch = vastaa(200, { workflow_runs: [
      { status: "completed", conclusion: "failure", run_started_at: "2026-10-06T00:47:00Z" },
      { status: "completed", conclusion: "failure", run_started_at: "2026-10-06T00:23:00Z" },
      { status: "completed", conclusion: "cancelled", run_started_at: "2026-10-05T12:00:00Z" },
      { status: "completed", conclusion: "success", run_started_at: "2026-10-05T00:23:00Z" },
    ] });
    assert.deepStrictEqual((await haeDatavahti("Veikkoville/uimavesi")).edellinen, { conclusion: "success", run_started_at: "2026-10-05T00:23:00Z" });
  } finally {
    global.fetch = alkup;
    for (const [k, v] of Object.entries(ymp)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test("datavahti: ajo, jota GitHub ei käynnistänyt (0 vaihetta), ei ole vika eikä edeltävä ajo (28.12.2026)", async () => {
  const alkup = global.fetch;
  const a = (id, conclusion, iso) => ({ id, status: "completed", conclusion, run_started_at: iso });
  // vaiheet: ajon id -> vaiheiden määrä
  const github = (ajot, vaiheet) => async url => {
    const m = /\/actions\/runs\/(\d+)\/jobs/.exec(url);
    const body = m ? { jobs: [{ steps: Array.from({ length: vaiheet[m[1]] }, () => ({ name: "x" })) }] } : { workflow_runs: ajot };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const PUN = [a(3, "failure", "2026-10-06T00:23:00Z"), a(2, "failure", "2026-10-05T00:23:00Z")];
  try {
    // Kaikki käynnistymättä: ei koskaan häiriö. Ilman julkista sivua ei_tietoa.
    global.fetch = github(PUN, { 3: 0, 2: 0 });
    const ei = await haeDatavahti("Veikkoville/uimavesi");
    assert.deepStrictEqual(ei, { kaynnistymatta: true });
    assert.strictEqual(datavahtiTila(DM, null, ei, NYT).tila, "ei_tietoa");
    assert.match(datavahtiTila(DM, null, ei, NYT).kuvaus, /eivät ole käynnistyneet/);
    assert.strictEqual(datavahtiTila(DATAVAHDIT.find(p => p.url), OK, ei, NYT).tila, "toimii");
    // Kaksi oikeasti ajettua punaista on yhä häiriö.
    global.fetch = github(PUN, { 3: 9, 2: 9 });
    assert.strictEqual(datavahtiTila(DM, null, await haeDatavahti("Veikkoville/uimavesi"), NYT).tila, "hairio");
    // Käynnistymätön uusin ohitetaan: viimeisin mitattu tulos on sitä edeltävä vihreä.
    global.fetch = github([PUN[0], a(1, "success", "2026-10-05T00:23:00Z")], { 3: 0 });
    assert.deepStrictEqual(await haeDatavahti("Veikkoville/uimavesi"), { conclusion: "success", run_started_at: "2026-10-05T00:23:00Z", edellinen: null });
    // Käynnistymätön välissä ei tee yhdestä oikeasta punaisesta häiriötä.
    global.fetch = github([...PUN, a(1, "success", "2026-10-04T06:23:00Z")], { 3: 9, 2: 0 });
    assert.strictEqual(datavahtiTila(DM, null, await haeDatavahti("Veikkoville/uimavesi"), NYT).tila, "toimii");
  } finally {
    global.fetch = alkup;
  }
});

test("datavahti: edellinen ajo on 6-50 tuntia vanhempi; muuten sitä ei ole", () => {
  const a = (conclusion, iso) => ({ conclusion, run_started_at: iso });
  assert.strictEqual(DATAVAHTI_VALI_H, 6);
  assert.deepStrictEqual(edellinenAjo([a("failure", "2026-10-06T00:47:00Z"), a("failure", "2026-10-06T00:23:00Z")]), null, "25 min ero ei ole kaksi ajoa");
  assert.deepStrictEqual(edellinenAjo([a("failure", "2026-10-06T06:23:00Z"), a("failure", "2026-10-06T00:23:00Z")]), a("failure", "2026-10-06T00:23:00Z"));
  assert.deepStrictEqual(edellinenAjo([a("failure", "2026-10-06T00:23:00Z"), a("success", "2026-10-03T00:23:00Z")]), null, "72 h vanha vihreä ei kerro tilasta");
  assert.deepStrictEqual(edellinenAjo([a("failure", "2026-10-06T00:23:00Z")]), null);
  // Edellisen puuttuessa yksi punainen ajo on mittaamaton, ei toimii.
  assert.strictEqual(datavahtiTila(DM, null, ajo("failure", 3, null), NYT).tila, "ei_tietoa");
});
