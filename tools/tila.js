// Tilasivun tiedosto tila.json (savikurki.fi/tila).
//
// .github/workflows/tila.yml ajaa tämän tunnin välein ja jokaisen Tuotanto-smoken jälkeen ja vie
// tuloksen orpohaaraan `tila`. savikurki.fi/tila/tila.php hakee tiedoston palvelimelta käsin, jotta
// kävijän selain ei ota yhteyttä GitHubiin (savikurki.fi:n tietosuojaseloste: ei kolmansia osapuolia).
//
// Tila johdetaan vain mitatusta. Palvelun julkinen sivu vastaa (HTTP 200 ja odotettu otsikko),
// Reittarilla lisäksi viimeisin Tuotanto-smoke ja Luvat ja kuulutukset -palvelulla aineiston haun
// syke. Mittaamaton on ei_tietoa, ei koskaan oletuksena toimii.
//
// Datavahdin palvelut (10.10.2026): viidellä palvelulla demo esitellään pyynnöstä, joten julkista sivua ei
// ole. Niiden tila tulee tuoterepon päivittäisen datavahdin (.github/workflows/datavahti.yml) viimeisimmästä
// ajoista: datavahti tarkistaa demon ja sen omat tiedot. Kunnan sivun muutos, ulkoinen linkki tai lähteen
// ohimenevä katko ei punasta ajoa (16.12.2026), vaan siitä tulee tarkistettava rivi ylläpidolle. Repot ovat yksityisiä, eikä tämän repon
// GITHUB_TOKEN näe niitä (token rajautuu omaan repoonsa). Lukemiseen tarvitaan secret TILA_LUKU_TOKEN
// (fine-grained, vain Actions: read ja Metadata: read datavahtien repoihin), jonka tila.yml välittää
// ympäristömuuttujana DATAVAHTI_TOKEN. Ilman sitä tila on ei_tietoa. Kun demo julkaistaan, palvelulle
// lisätään url ja otsikko, ja julkisen sivun vastaus on silloin perusehto kuten muilla.
//
// Aja:  GH_TOKEN=... [DATAVAHTI_TOKEN=...] GITHUB_REPOSITORY=Veikkoville/lsl-aikataulut node tools/tila.js --ulos tila.json [--edellinen vanha.json]
const fs = require("fs");

const SYKE_RAJA_H = 36;        // sama raja kuin kuulutusvahdin workerin valvonnassa (wrangler.toml)
const DATAVAHTI_RAJA_H = 50;   // datavahti ajaa kerran vuorokaudessa; GitHubin ajastus voi myöhästyä tunteja
const DATAVAHTI_VALI_H = 6;    // edellinen ajo on vähintään näin paljon vanhempi: saman yön ajastin- ja varakopioajo tai käsin
                               // käynnistetyt uusinnat eivät ole kaksi peräkkäistä ajoa (16.12.2026)
const VANHENEE_TUNTIA = 12;    // sivu näyttää tätä vanhemman tiedoston vanhentuneena (GitHubin ajastus voi viivästyä)
const TAPAHTUMIA_ENINTAAN = 10;
const TAPAHTUMA_IKA_PV = 90;

const PALVELUT = [
  {
    id: "reittari",
    nimi: "Reittari",
    url: "https://demo.reittari.fi/",
    otsikko: "Reittari",
    esittely: "demo.reittari.fi",
  },
  {
    id: "luvat-ja-kuulutukset",
    nimi: "Savikurki Luvat ja kuulutukset",
    url: "https://demo.savikurki.fi/luvat/?city=lahti",
    otsikko: "Luvat ja kuulutukset",
    esittely: "demo.savikurki.fi/luvat",
    syke: "https://demo.savikurki.fi/luvat/data/haku.json",
  },
  {
    id: "jatehuollon-asiointi",
    nimi: "Savikurki Jätehuollon asiointi",
    url: "https://demo.savikurki.fi/jatehuolto/?kunta=lahti",
    otsikko: "Jätehuollon asiointi",
    esittely: "demo.savikurki.fi/jatehuolto",
  },
  // Julkaistut demot (22.10.2026; osoitteet demo.savikurki.fi:n alle 4.11.2026). Työnantajatuilla ja Kesätyöseteleillä on myös datavahti, Avustuksilla vain sivu.
  { id: "tyonantajatuet", nimi: "Savikurki Työnantajatuet", url: "https://demo.savikurki.fi/tyonantajatuet/", otsikko: "Savikurki Työnantajatuet", esittely: "demo.savikurki.fi/tyonantajatuet", datavahti: "Veikkoville/tyonantajatuet" },
  { id: "kesatyosetelit", nimi: "Savikurki Kesätyösetelit", url: "https://demo.savikurki.fi/kesatyosetelit/", otsikko: "Savikurki Kesätyösetelit", esittely: "demo.savikurki.fi/kesatyosetelit", datavahti: "Veikkoville/kesaseteli" },
  { id: "avustukset", nimi: "Savikurki Avustukset", url: "https://demo.savikurki.fi/avustukset/", otsikko: "Savikurki Avustukset", esittely: "demo.savikurki.fi/avustukset" },
  // Demo esitellään pyynnöstä (url null): tila datavahdista. id = savikurki.fi:n palvelusivun polku.
  { id: "de-minimis-rekisteri", nimi: "Savikurki De minimis -rekisteri", url: null, datavahti: "Veikkoville/deminimis-vahti" },
  { id: "tapahtumaluvat", nimi: "Savikurki Tapahtumaluvat", url: null, datavahti: "Veikkoville/tapahtumaluvat" },
  { id: "uimavesitiedotus", nimi: "Savikurki Uimavesitiedotus", url: null, datavahti: "Veikkoville/uimavesi" },
  { id: "kulttuurivierailut", nimi: "Savikurki Kulttuurivierailut", url: null, datavahti: "Veikkoville/kulttuurivierailut" },
  { id: "elinvoimapaketti", nimi: "Savikurki Elinvoimapaketti", url: null, datavahti: "Veikkoville/elinvoimapaketti" },
];

// Datavahti (16.12.2026, Ville: "meidän sivut ilmoittaa julkisesti, että joku ei toimi, vaikka se toimiikin"): punainen ajo tarkoittaa
// nyt vikaa demossa tai sen omissa tiedoissa, koska ulkoiset muutokset eivät enää punasta ajoa. Yksi punainen ajo voi silti olla
// ohimenevä, joten häiriö kirjataan vasta, kun kaksi peräkkäistä ajoa on punaisia. Tilaa tarkistettavana ei enää tuoteta. Se jää
// tähän, jotta edellisen tiedoston tarkistettavana-tila tulkitaan tapahtumissa oikein.
const TILATEKSTI = { toimii: "toimii", tarkistettavana: "tarkistettavana", hairio: "häiriö", ei_tietoa: "ei tietoa" };

function aika(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "tuntematon aika";
  const pvm = d.toLocaleDateString("fi-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "numeric", year: "numeric" });
  const klo = d.toLocaleTimeString("fi-FI", { timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit" });
  return pvm + " klo " + klo;
}

// ── Puhtaat päätökset (tools/tila.test.js) ────────────────────────────────────

// sivu = { ok, syy }. Sivun vastaus on jokaisen palvelun perusehto.
function sivunTila(p, sivu) {
  if (!sivu || !sivu.ok) {
    return { tila: "hairio", kuvaus: "Esittelysivu " + p.esittely + " ei vastannut (" + ((sivu && sivu.syy) || "tuntematon syy") + ")." };
  }
  return { tila: "toimii", kuvaus: "Esittelysivu " + p.esittely + " vastasi." };
}

// smoke = viimeisin valmis Tuotanto-smoke { conclusion, run_started_at } tai null, jos sitä ei saatu luettua.
// smokeIssuet = avoimet "smoke:"-issuet { created_at }. Punainen ajo on häiriö vain, jos smoke-triage
// avasi siitä issuen (se ei avaa issueta rajapinnan kuormasta). Vanha avoin issue ei koske uutta ajoa.
function reittarinTila(p, sivu, smoke, smokeIssuet) {
  const perus = sivunTila(p, sivu);
  if (perus.tila !== "toimii") return perus;
  if (!smoke) return { tila: "toimii", kuvaus: perus.kuvaus + " Tuotanto-smoken tulosta ei saatu luettua." };
  const milloin = aika(smoke.run_started_at);
  if (smoke.conclusion === "success") return { tila: "toimii", kuvaus: perus.kuvaus + " Viimeisin tuotanto-smoke " + milloin + " meni läpi." };
  if (smoke.conclusion === "failure" || smoke.conclusion === "timed_out") {
    const alku = new Date(smoke.run_started_at).getTime();
    const vika = (smokeIssuet || []).some(i => new Date(i.created_at).getTime() >= alku);
    if (vika) return { tila: "hairio", kuvaus: perus.kuvaus + " Viimeisin tuotanto-smoke " + milloin + " löysi vian, ja sen selvitys on kesken." };
    return { tila: "toimii", kuvaus: perus.kuvaus + " Viimeisin tuotanto-smoke " + milloin + " ei mennyt läpi, mutta vikailmoitusta siitä ei ole avattu." };
  }
  return { tila: "toimii", kuvaus: perus.kuvaus + " Viimeisin tuotanto-smoke " + milloin + " keskeytyi." };
}

// syke = aineiston haun aikaleima (data/haku.json "haettu") tai null, jos sykettä ei saatu luettua.
// Sovellus lukee aineistonsa samasta kansiosta, joten lukematon syke on häiriö eikä tuntematon.
function luvatTila(p, sivu, syke, nyt) {
  const perus = sivunTila(p, sivu);
  if (perus.tila !== "toimii") return perus;
  if (!syke) return { tila: "hairio", kuvaus: perus.kuvaus + " Aineiston haun tietoa ei saatu luettua." };
  const ika = (nyt.getTime() - new Date(syke).getTime()) / 3600000;
  if (!(ika >= -1)) return { tila: "hairio", kuvaus: perus.kuvaus + " Aineiston haun aikaleima on virheellinen." };
  if (ika > SYKE_RAJA_H) {
    return { tila: "hairio", kuvaus: perus.kuvaus + " Aineistoa ei ole saatu haettua yli " + SYKE_RAJA_H + " tuntiin (viimeksi " + aika(syke) + "). Sivu näyttää viimeksi haetut tiedot." };
  }
  return { tila: "toimii", kuvaus: perus.kuvaus + " Aineisto haettu viimeksi " + aika(syke) + "." };
}

// ajo = datavahdin viimeisin valmis ajo { conclusion, run_started_at, edellinen }, { puuttuu: true } (ei vielä ajoja)
// { kaynnistymatta: true } (yksikään luettu ajo ei käynnistynyt) tai null (ei saatu luettua, esimerkiksi ilman lukutokenia). edellinen = sitä edeltävä valmis ajo { conclusion, run_started_at }
// tai null. sivu = julkisen sivun mittaus, jos palvelulla on url.
// Ilman julkista sivua datavahti on ainoa mittaus: lukematon, puuttuva tai vanha ajo on ei_tietoa.
// Häiriö vain, kun kaksi peräkkäistä ajoa on punaisia. Yksi punainen ajo vihreän jälkeen on toimii, ja kuvaus kertoo sen.
const punainen = ajo => !!ajo && (ajo.conclusion === "failure" || ajo.conclusion === "timed_out");

function datavahtiTila(p, sivu, ajo, nyt) {
  let perus = null;
  if (p.url) {
    perus = sivunTila(p, sivu);
    if (perus.tila !== "toimii") return perus;
  }
  const alku = perus ? perus.kuvaus + " " : "Demo esitellään pyynnöstä, joten julkista sivua ei ole. ";
  const mittaamaton = kuvaus => ({ tila: perus ? "toimii" : "ei_tietoa", kuvaus: alku + kuvaus });
  if (!ajo) return mittaamaton("Datavahdin tulosta ei saatu luettua.");
  if (ajo.puuttuu) return mittaamaton("Datavahti ei ole vielä ajanut.");
  if (ajo.kaynnistymatta) return mittaamaton("Datavahdin viimeisimmät ajot eivät ole käynnistyneet, joten tuoretta tulosta ei ole.");
  const milloin = aika(ajo.run_started_at);
  const ika = (nyt.getTime() - new Date(ajo.run_started_at).getTime()) / 3600000;
  if (!(ika >= -1)) return mittaamaton("Datavahdin ajon aikaleima on virheellinen.");
  if (ika > DATAVAHTI_RAJA_H) return mittaamaton("Datavahti ajoi viimeksi " + milloin + ", yli " + DATAVAHTI_RAJA_H + " tuntia sitten.");
  if (ajo.conclusion === "success") return { tila: "toimii", kuvaus: alku + "Datavahti " + milloin + ": demo toimi." };
  if (punainen(ajo)) {
    const ed = ajo.edellinen;
    if (ed && punainen(ed)) {
      return { tila: "hairio", kuvaus: alku + "Datavahti löysi demosta vian kahdessa peräkkäisessä ajossa (viimeksi " + milloin + "), ja korjaus on kesken." };
    }
    if (ed && ed.conclusion === "success") {
      return { tila: "toimii", kuvaus: alku + "Datavahti " + aika(ed.run_started_at) + ": demo toimi. Uusin ajo " + milloin + " ei mennyt läpi. Häiriö kirjataan, jos sama toistuu seuraavassa ajossa." };
    }
    return mittaamaton("Datavahti " + milloin + " ei mennyt läpi, eikä sitä edeltävää onnistunutta ajoa ole.");
  }
  return mittaamaton("Viimeisin datavahti " + milloin + " keskeytyi.");
}

// Kokoaa tiedoston. Tapahtuma syntyy vain, kun palvelun tila muuttuu edelliseen ajoon verrattuna.
// Ilman edellistä tiedostoa tapahtumia ei keksitä.
function kokoa(edellinen, palvelut, nyt) {
  const iso = nyt.toISOString();
  const vanhat = new Map(((edellinen && edellinen.palvelut) || []).map(p => [p.id, p.tila]));
  const uudet = [];
  for (const p of palvelut) {
    const ennen = vanhat.get(p.id);
    if (!ennen || ennen === p.tila) continue;
    let teksti = p.nimi + ": " + TILATEKSTI[p.tila] + " (aiemmin " + TILATEKSTI[ennen] + ").";
    if (p.tila === "hairio" || p.tila === "tarkistettavana") teksti += " " + p.kuvaus;
    uudet.push({ aika: iso, palvelu: p.id, teksti });
  }
  const raja = nyt.getTime() - TAPAHTUMA_IKA_PV * 86400000;
  const tapahtumat = uudet
    .concat(((edellinen && edellinen.tapahtumat) || []).filter(t => new Date(t.aika).getTime() >= raja))
    .slice(0, TAPAHTUMIA_ENINTAAN);
  return {
    versio: 1,
    paivitetty: iso,
    vanhenee_tuntia: VANHENEE_TUNTIA,
    palvelut: palvelut.map(p => ({
      id: p.id,
      nimi: p.nimi,
      tila: p.tila,
      viimeisin_tarkistus: iso,
      lahde: p.lahde,
      kuvaus: p.kuvaus,
    })),
    tapahtumat,
  };
}

// ── Mittaukset ────────────────────────────────────────────────────────────────

const UA = "savikurki-tila (+https://savikurki.fi/tila/)";
const odota = ms => new Promise(r => setTimeout(r, ms));

// Kaksi yritystä 15 s välein, jotta yksittäinen verkkokatkos ei näy häiriönä.
async function tarkistaSivu(url, otsikko) {
  let tulos = null;
  for (let yritys = 1; yritys <= 2; yritys++) {
    try {
      const res = await fetch(url, { redirect: "follow", headers: { "user-agent": UA }, signal: AbortSignal.timeout(20000) });
      const html = await res.text();
      const m = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
      if (res.status === 200 && m && m[1].includes(otsikko)) return { ok: true };
      tulos = { ok: false, syy: res.status !== 200 ? "HTTP " + res.status : "sivun otsikko ei vastannut odotettua" };
    } catch (e) {
      tulos = { ok: false, syy: e && e.name === "TimeoutError" ? "aikakatkaisu" : "yhteysvirhe" };
    }
    if (yritys < 2) await odota(15000);
  }
  return tulos;
}

async function haeSyke(url) {
  try {
    const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) return null;
    const d = await res.json();
    return typeof d.haettu === "string" ? d.haettu : null;
  } catch (e) {
    return null;
  }
}

async function github(polku, repo = process.env.GITHUB_REPOSITORY, token = process.env.GH_TOKEN) {
  const res = await fetch("https://api.github.com/repos/" + repo + polku, {
    headers: {
      accept: "application/vnd.github+json",
      authorization: "Bearer " + (token || "").trim(),
      "user-agent": UA,
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error("GitHub " + repo + polku + ": HTTP " + res.status);
  return res.json();
}

// Edellinen ajo: uusin valmis ajo, joka alkoi vähintään DATAVAHTI_VALI_H ja enintään DATAVAHTI_RAJA_H tuntia ennen viimeisintä.
// Keskeytynyt ajo ohitetaan. Ilman sellaista edellinen on null (punainen ajo jää silloin mittaamattomaksi).
function edellinenAjo(ajot) {
  const [uusin, ...vanhemmat] = ajot;
  const t0 = new Date(uusin.run_started_at).getTime();
  const ed = vanhemmat.find(a => {
    const ero = (t0 - new Date(a.run_started_at).getTime()) / 3600000;
    return a.conclusion !== "cancelled" && ero >= DATAVAHTI_VALI_H;
  });
  if (!ed || (t0 - new Date(ed.run_started_at).getTime()) / 3600000 > DATAVAHTI_RAJA_H) return null;
  return { conclusion: ed.conclusion, run_started_at: ed.run_started_at };
}

// GitHubin suodatin status=completed jättää vastauksesta pois tuoreita valmiita ajoja: 16.12.2026 tyonantajatukien vihreä ajo
// klo 12.34 puuttui siitä vielä 30 minuuttia myöhemmin, ja tilalle tuli vanha punainen. Siksi valmiit ajot poimitaan täällä.
const valmiit = d => (d.workflow_runs || []).filter(a => a.status === "completed");

// Ajo, jota GitHub ei käynnistänyt (28.12.2026: yksityisten repojen Actions-minuutit loppuivat), saa sekin tuloksen failure, mutta
// sen töissä ei ole yhtään vaihetta. Se ei ole mitannut mitään, joten se ei ole vika eikä edeltävä ajo. Oikeasti ajettu punainen ajo
// sisältää aina vähintään vaiheen "Set up job".
async function kaynnistyi(ajo, repo, token) {
  if (!punainen(ajo)) return true;
  const d = await github("/actions/runs/" + ajo.id + "/jobs?per_page=100", repo, token);
  return (d.jobs || []).some(j => (j.steps || []).length > 0);
}

// Käynnistyneet ajot uusimmasta alkaen. Haku loppuu, kun uusin ja sitä edeltävä ajo ovat selvillä.
async function kaynnistyneet(ajot, repo, token) {
  const tulos = [];
  for (const a of ajot) {
    if (!(await kaynnistyi(a, repo, token))) continue;
    tulos.push(a);
    if (tulos.length > 1 && edellinenAjo(tulos)) break;
  }
  return tulos;
}

// Datavahdin viimeisimmät valmiit ajot masterissa. Yksityinen repo vastaa 404, jos token ei näe sitä: silloin null.
async function haeDatavahti(repo) {
  const token = (process.env.DATAVAHTI_TOKEN || "").trim() || process.env.GH_TOKEN;
  try {
    const d = await github("/actions/workflows/datavahti.yml/runs?branch=master&per_page=20&exclude_pull_requests=true", repo, token);
    const kaikki = valmiit(d);
    if (!kaikki.length) return { puuttuu: true };
    const ajot = await kaynnistyneet(kaikki, repo, token);
    return ajot.length
      ? { conclusion: ajot[0].conclusion, run_started_at: ajot[0].run_started_at, edellinen: edellinenAjo(ajot) }
      : { kaynnistymatta: true };
  } catch (e) {
    console.error("datavahti: " + e.message + (/HTTP 404/.test(e.message) ? " (token ei näe repoa: TILA_LUKU_TOKEN puuttuu tai ei kata sitä)" : ""));
    return null;
  }
}

async function haeSmoke() {
  try {
    const d = await github("/actions/workflows/prod-smoke.yml/runs?per_page=10&exclude_pull_requests=true");
    const run = valmiit(d)[0];
    if (!run) return { smoke: null, issuet: [] };
    const issuet = (await github("/issues?state=open&per_page=100"))
      .filter(i => !i.pull_request && /^smoke:/i.test(i.title));
    return { smoke: run, issuet };
  } catch (e) {
    console.error("smoke: " + e.message);
    return { smoke: null, issuet: [] };
  }
}

async function main() {
  const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
  const ulos = arg("--ulos");
  if (!ulos) throw new Error("--ulos puuttuu");
  let edellinen = null;
  const edPolku = arg("--edellinen");
  if (edPolku && fs.existsSync(edPolku)) {
    try { edellinen = JSON.parse(fs.readFileSync(edPolku, "utf8")); } catch (e) { console.error("edellinen tila.json on virheellinen, tapahtumat alkavat alusta"); }
  }
  const nyt = new Date();
  const [sivut, smoke, syke, ajot] = await Promise.all([
    Promise.all(PALVELUT.map(p => (p.url ? tarkistaSivu(p.url, p.otsikko) : Promise.resolve(null)))),
    haeSmoke(),
    haeSyke(PALVELUT[1].syke),
    Promise.all(PALVELUT.map(p => (p.datavahti ? haeDatavahti(p.datavahti) : Promise.resolve(null)))),
  ]);
  const tulokset = PALVELUT.map((p, i) => {
    let t, lahde;
    if (p.id === "reittari") { t = reittarinTila(p, sivut[i], smoke.smoke, smoke.issuet); lahde = "Saatavuustarkistus ja Tuotanto-smoke"; }
    else if (p.id === "luvat-ja-kuulutukset") { t = luvatTila(p, sivut[i], syke, nyt); lahde = "Saatavuustarkistus ja aineiston haun syke"; }
    else if (p.datavahti) { t = datavahtiTila(p, sivut[i], ajot[i], nyt); lahde = p.url ? "Saatavuustarkistus ja datavahti" : "Datavahti"; }
    else { t = sivunTila(p, sivut[i]); lahde = "Saatavuustarkistus"; }
    return { id: p.id, nimi: p.nimi, tila: t.tila, kuvaus: t.kuvaus, lahde };
  });
  const tiedosto = kokoa(edellinen, tulokset, nyt);
  fs.writeFileSync(ulos, JSON.stringify(tiedosto, null, 2) + "\n");
  for (const p of tiedosto.palvelut) console.log(p.id + ": " + p.tila + " | " + p.kuvaus);
  for (const t of tiedosto.tapahtumat.filter(t => t.aika === tiedosto.paivitetty)) console.log("TAPAHTUMA " + t.teksti);
}

module.exports = { PALVELUT, SYKE_RAJA_H, DATAVAHTI_RAJA_H, DATAVAHTI_VALI_H, edellinenAjo, sivunTila, reittarinTila, luvatTila, datavahtiTila, haeDatavahti, kokoa, tarkistaSivu };

if (require.main === module) {
  main().catch(e => { console.error(e); process.exit(1); });
}
