// Yksikkötestaa cron-push-putken (runPushCheck) mock-KV:llä ja stub-fetchillä:
// oikea salaus + VAPID, mutta push-endpoint ja Digitransit ovat tynkiä.
// Aja: node push-logic.test.js
import worker, { runPushCheck, runReminderCheck, alertAffects, lineTokensFromText, htmlToText, buildFeedbackRecord,
  constantTimeEqual, signSession, verifySession, verifyAccessJwt, buildAdminAlert, currentAdminAlerts, buildAdminFares,
  buildAdminA11y, buildTrackEvent, searchSignal, buildStatsSql, isAnalyticsClient, quotaGate, RATE_MAX,
  adminScopeAllows, resolveAdminLogin, accessScope } from "./worker.js";
import { readFileSync } from "node:fs";
import { buildPrevFailedSql, buildFailedTop } from "./worker.js";
import { ADMIN_HTML } from "./admin-page.js";

let fail = 0;
const check = (cond, msg) => { console.log((cond ? "OK   " : "FAIL ") + msg); if (!cond) fail++; };

// --- CMS-tiedotteen htmlToText (WordPress-otsikon/tiivistelmän puhdistus) ---
check(htmlToText("<p>Linjat 3 &#8211; 8 poikkeavat &amp; viivästyvät</p>") === "Linjat 3 – 8 poikkeavat & viivästyvät", "htmlToText: tagit + entiteetit puretaan");
const SHY = String.fromCharCode(0xAD); // pehmeä tavuviiva
check(htmlToText("Alek" + SHY + "san" + SHY + "te" + SHY + "rin" + SHY + "katu") === "Aleksanterinkatu", "htmlToText: pehmeät tavuviivat pois");
check(htmlToText("") === "" && htmlToText(null) === "", "htmlToText: tyhjä/null → tyhjä");

// --- Palaute (buildFeedbackRecord) ---
check(buildFeedbackRecord({ message: "x" }, "UA", 5).error === "bad_request", "feedback: liian lyhyt viesti hylätään");
check(!buildFeedbackRecord({ message: "" }, "UA", 5).rec, "feedback: tyhjä viesti ei tuota merkintää");
const fb = buildFeedbackRecord({ message: "Pysäkki rikki", category: "stop", contact: "a@b.fi", url: "x", city: "lahti" }, "UA", 123).rec;
check(fb && fb.message === "Pysäkki rikki" && fb.category === "stop" && fb.ts === 123 && fb.contact === "a@b.fi", "feedback: kelvollinen viesti → merkintä kentittäin");
check(buildFeedbackRecord({ message: "a".repeat(5000) }, "UA", 1).rec.message.length === 2000, "feedback: viesti katkaistaan 2000 merkkiin");

// --- Tekstipoiminta ---
const tok = lineTokensFromText("Linjojen 3, 8(K) ja 12 reitti poikkeaa.");
check(tok.has("3") && tok.has("8") && tok.has("8K") && tok.has("12"), "lineTokensFromText: '3, 8(K) ja 12'");
// BUGIKORJAUS (alert-line-matching): päivämäärä "1.6." EI saa tuottaa linjoja 1 ja 6 (Kytölä-poikkeusreitti)
const kyt = lineTokensFromText("Linjat 10(K) ja 11(B, V) ajavat poikkeusreittiä Kytölässä kesäkaudelle 1.6. alkaen.");
check(["10", "10K", "11", "11B", "11V"].every(s => kyt.has(s)) && !kyt.has("1") && !kyt.has("6"),
  "lineTokensFromText: päivämäärä 1.6. ei matchaa linjoihin 1/6 (Kytölä), suffiksit säilyvät");
// päivämääräväli + vuosi: "29.6.–31.7.2026" ei saa tuottaa 6/29/31/2026; vain linja 7
const holl = lineTokensFromText("Poikkeus Hollolassa 29.6.–31.7.2026, linja 7 poikkeusreitillä.");
check(holl.has("7") && !holl.has("6") && !holl.has("29") && !holl.has("31") && !holl.has("2026"),
  "lineTokensFromText: pvm-väli 29.6.–31.7.2026 ei matchaa (vain linja 7)");
// kellonaika "9:40" ei tuota linjoja 9/40
const klo = lineTokensFromText("Linja 6 ei aja klo 9:40 lähtöä.");
check(klo.has("6") && !klo.has("9") && !klo.has("40"), "lineTokensFromText: kellonaika 9:40 ei matchaa");
// pelkkä päivämäärä ilman linja-kontekstia → 0 linjaa
check(lineTokensFromText("Tiedote 1.6. ilman linjaa.").size === 0, "lineTokensFromText: pvm-only ilman linjaa → 0 linjaa");
// "31 Hollola" → 31, EI 31H (suffiksikirjain sidottu suoraan numeroon)
const h31 = lineTokensFromText("Linja 31 Hollola aikataulumuutos.");
check(h31.has("31") && !h31.has("31H"), "lineTokensFromText: '31 Hollola' → 31, ei 31H");

// --- alertAffects ---
const sub0 = { routes: ["8K"], gtfsRoutes: ["Lahti:8"] };
check(alertAffects({ alertHeaderText: "Linja 8(K) myöhässä", alertDescriptionText: "" }, sub0), "alertAffects: teksti 8(K) ↔ suosikki 8K");
check(alertAffects({ route: { gtfsId: "Lahti:8" } }, sub0), "alertAffects: route.gtfsId ↔ gtfsRoutes");
check(!alertAffects({ alertHeaderText: "Linja 4 poikkeaa" }, sub0), "alertAffects: ei-seurattu linja 4 → ei");

// --- Mock-KV ---
function mockKV() {
  const m = new Map();
  return {
    _m: m,
    async get(k) { return m.has(k) ? m.get(k) : null; },
    async put(k, v) { m.set(k, v); },
    async delete(k) { m.delete(k); },
    async list({ prefix, cursor } = {}) {
      const keys = [...m.keys()].filter(k => !prefix || k.startsWith(prefix)).map(name => ({ name }));
      return { keys, list_complete: true, cursor: "" };
    },
  };
}

// --- Tilaaja, jolla aito ECDH-julkinen avain (jotta salaus toimii) ---
const uaKp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
const uaPubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", uaKp.publicKey));
const b64url = b => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const auth = crypto.getRandomValues(new Uint8Array(16));
const subscription = {
  endpoint: "https://push.example/sub-abc",
  keys: { p256dh: b64url(uaPubRaw), auth: b64url(auth) },
  routes: ["8K"],
  gtfsRoutes: ["Lahti:8"],
  feed: "Lahti",
  city: "Lahti",
  lang: "fi",
};

// Kertakäyttöinen VAPID-avainpari testiin (EI tuotantoavain — ei salaisuuksia reposalle)
const dec = s => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const vapidKp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const vapidPrivJwk = await crypto.subtle.exportKey("jwk", vapidKp.privateKey);
const vapidPubJwk = await crypto.subtle.exportKey("jwk", vapidKp.publicKey);
const vapidPubPoint = (() => { const x = dec(vapidPubJwk.x), y = dec(vapidPubJwk.y); const p = new Uint8Array(65); p[0] = 4; p.set(x, 1); p.set(y, 33); return p; })();

const env = {
  PUSH_KV: mockKV(),
  PERSONAL_KV: mockKV(), // henkilötieto (tilaukset, muistutukset) on erillisessä EU-kannassa
  DIGITRANSIT_KEY: "test",
  VAPID_PUBLIC: b64url(vapidPubPoint),
  VAPID_PRIVATE_JWK: JSON.stringify(vapidPrivJwk),
  VAPID_SUBJECT: "mailto:test@example.com",
};
await env.PERSONAL_KV.put("sub:test", JSON.stringify(subscription));

// --- Stub fetch: Digitransit-häiriöt + lsl.fi CMS + push-endpoint + Access-JWKS ---
let currentAlerts = [];
let currentCmsPosts = [];
const accessJwksByDomain = new Map(); // teamDomain -> keys[] (Access-JWKS-tynkä, domainkohtainen)
const pushSends = [];
globalThis.fetch = async (url, opts) => {
  if (String(url).includes("digitransit.fi/routing")) {
    return { json: async () => ({ data: { alerts: currentAlerts } }) };
  }
  if (String(url).includes("/wp-json/")) {
    return { ok: true, json: async () => currentCmsPosts };
  }
  const certsMatch = String(url).match(/^https:\/\/([^.]+)\.cloudflareaccess\.com\/cdn-cgi\/access\/certs$/);
  if (certsMatch) {
    return { ok: true, json: async () => ({ keys: accessJwksByDomain.get(certsMatch[1]) || [] }) };
  }
  if (String(url).startsWith("https://push.example")) {
    pushSends.push({ url: String(url), headers: opts.headers });
    return { status: 201 };
  }
  throw new Error("odottamaton fetch: " + url);
};

const alert8 = { alertHeaderText: "Linja 8 poikkeaa", alertDescriptionText: "Työmaa keskustassa", alertSeverityLevel: "WARNING", effectiveStartDate: 0, effectiveEndDate: 0 };
const alert4 = { alertHeaderText: "Linja 4 poikkeaa", alertDescriptionText: "Muu", effectiveStartDate: 0, effectiveEndDate: 0 };

// 1) Ensimmäinen ajo: ei seen-tietoa → seed, ei lähetyksiä
currentAlerts = [alert8];
await runPushCheck(env);
check(pushSends.length === 0, "ensiajo seedaa nykyiset häiriöt ilman push-lähetystä");
check(!!env.PUSH_KV._m.get("seen:Lahti"), "seen:Lahti tallennettu ensiajossa");

// 2) Uusi seurattua linjaa koskeva häiriö → 1 push
currentAlerts = [alert8, { ...alert4 }, { alertHeaderText: "Linja 8(K) peruttu", alertDescriptionText: "Illan vuoro", effectiveStartDate: 0, effectiveEndDate: 0 }];
await runPushCheck(env);
check(pushSends.length === 1, "uusi linjan 8 häiriö → tasan 1 push seuraajalle");
check(/^vapid t=.+ k=.+/.test(pushSends[0]?.headers?.Authorization || ""), "push-lähetyksessä VAPID-Authorization");

// 3) Sama tila uudelleen → ei uusia lähetyksiä
await runPushCheck(env);
check(pushSends.length === 1, "ei uusintailmoitusta jo nähdystä häiriöstä");

// 4) Uusi häiriö linjalle 4 (ei seurattu) → ei pushia
currentAlerts.push({ alertHeaderText: "Linja 4 uusi häiriö", alertDescriptionText: "Ei seurattu", effectiveStartDate: 0, effectiveEndDate: 0 });
await runPushCheck(env);
check(pushSends.length === 1, "ei-seurattu linja 4 ei laukaise pushia");

// --- CMS-tiedotteet (lsl.fi WordPress) taustapushiin ---
const recentIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
const cmsPost = (slug, title, body) => ({ date: recentIso, link: "https://www.lsl.fi/hairiotiedotteet/" + slug + "/", title: { rendered: title }, content: { rendered: body } });

// 5) CMS:n oma ensiajo seedaa nykyiset ilman pushia (ei tulvi käyttöönotossa)
currentCmsPosts = [cmsPost("poikkeus", "Poikkeusreitti keskustassa", "<p>Koskee linjoja 8(K) ja 12.</p>")];
const before5 = pushSends.length;
await runPushCheck(env);
check(pushSends.length === before5, "CMS: oma ensiajo seedaa ilman pushia");
check(!!env.PUSH_KV._m.get("seenCms:Lahti"), "CMS: seenCms:Lahti tallennettu ensiajossa");

// 6) Uusi CMS-tiedote seuratusta linjasta (8K) → tasan 1 push, url lsl.fi:hin
currentCmsPosts = [...currentCmsPosts, cmsPost("tapahtuma", "Tapahtuma vaikuttaa liikenteeseen", "<p>Linja 8(K) ajaa poikkeusreittiä.</p>")];
const before6 = pushSends.length;
await runPushCheck(env);
check(pushSends.length === before6 + 1, "CMS: uusi seuratun linjan tiedote → tasan 1 push");
check(pushSends[pushSends.length - 1].url.startsWith("https://push.example"), "CMS: push lähti tilaajan endpointtiin");

// 7) "Tilanne ohi" -CMS-tiedote ei laukaise pushia
currentCmsPosts = [...currentCmsPosts, cmsPost("ohi", "Tilanne ohi: linja 8(K) normaalisti", "<p>Linja 8(K) palasi reitille.</p>")];
const before7 = pushSends.length;
await runPushCheck(env);
check(pushSends.length === before7, "CMS: 'Tilanne ohi' -tiedote ei laukaise pushia");

// 8) Ei-seurattua linjaa koskeva CMS-tiedote → ei pushia
currentCmsPosts = [...currentCmsPosts, cmsPost("nelonen", "Linja 4 poikkeaa", "<p>Linja 4 ajaa poikkeusreittiä.</p>")];
const before8 = pushSends.length;
await runPushCheck(env);
check(pushSends.length === before8, "CMS: ei-seurattu linja 4 ei laukaise pushia");

// --- Lähtömuistutukset (runReminderCheck) ---
// Odottavat muistutukset säilytetään yhdessä avaimessa (rem:pending) → cron ei tee list-operaatiota.
const before = pushSends.length;
await env.PERSONAL_KV.put("rem:pending", JSON.stringify({
  past: { ...subscription, fireAt: 1000, title: "Lähtömuistutus", body: "Linja 3 lähtee pian", tag: "r1", url: "./" },
  future: { ...subscription, fireAt: 99999999999, title: "Myöhempi", body: "x", tag: "r2" },
}));
await runReminderCheck(env, 2000 * 1000); // nyt = 2000 s → past (1000) erääntynyt, future ei
check(pushSends.length === before + 1, "muistutus: erääntynyt lähetetään (tasan 1)");
const remPending = JSON.parse(env.PERSONAL_KV._m.get("rem:pending") || "{}");
check(!remPending.past, "muistutus: lähetetty poistetaan rem:pending-avaimesta");
check(!!remPending.future, "muistutus: tuleva jää odottamaan");

// runReminderCheck ei saa kutsua list-operaatiota (KV:n ilmaiskiintiö on niukin listoissa)
let listCalls = 0;
const realList = env.PERSONAL_KV.list.bind(env.PERSONAL_KV);
env.PERSONAL_KV.list = async (...a) => { listCalls++; return realList(...a); };
await runReminderCheck(env, 2000 * 1000);
check(listCalls === 0, "muistutus: cron EI tee KV-list-operaatiota (vältetään ilmaiskiintiön ylitys)");
env.PERSONAL_KV.list = realList;
check(![...env.PUSH_KV._m.keys()].some(k => /^(sub|rem|email|fb|rp|rpnt):/.test(k)), "henkilötieto: ei yhtään tilaus-, muistutus-, palaute- tai painatusavainta KV:ssä (ne ovat EU-kannassa)");

// --- Ylläpito: kirjautuminen (constantTimeEqual + HMAC-istunto) ---
check(constantTimeEqual("abc", "abc") && !constantTimeEqual("abc", "abd") && !constantTimeEqual("abc", "ab"), "constantTimeEqual: sama/eri/erimittainen");

const SECRET = "test-session-secret";
const sessTok = await signSession({ exp: Math.floor(Date.now() / 1000) + 3600 }, SECRET);
check(!!(await verifySession(sessTok, SECRET)), "istunto: kelvollinen token hyväksytään");
check((await verifySession(sessTok, "vaara-secret")) === null, "istunto: väärällä avaimella allekirjoitus hylätään");
check((await verifySession(sessTok.slice(0, -3) + "AAA", SECRET)) === null, "istunto: peukaloitu allekirjoitus hylätään");
const expired = await signSession({ exp: Math.floor(Date.now() / 1000) - 10 }, SECRET);
check((await verifySession(expired, SECRET)) === null, "istunto: vanhentunut token hylätään");
check((await verifySession("", SECRET)) === null && (await verifySession("rikki", SECRET)) === null, "istunto: tyhjä/virheellinen token hylätään");

// --- Ylläpito: tiedotteen kokoaminen (buildAdminAlert) ---
check(buildAdminAlert({ title: "" }, 5).error === "bad_request", "adminAlert: tyhjä otsikko hylätään");
const aa = buildAdminAlert({ title: "Työmaa keskustassa", body: "Linjat poikkeavat", severity: "SEVERE", lines: ["3", " 8k ", "12"], startsAt: 1000, endsAt: 2000 }, 50).rec;
check(aa.title === "Työmaa keskustassa" && aa.severity === "SEVERE" && aa.updatedAt === 50, "adminAlert: kentät kootaan");
check(aa.lines.join(",") === "3,8K,12", "adminAlert: linjat siistitään isoiksi ja trimmataan");
check(buildAdminAlert({ title: "x", severity: "OUTO" }, 1).rec.severity === "WARNING", "adminAlert: tuntematon vakavuus → WARNING");
check(buildAdminAlert({ title: "a".repeat(500) }, 1).rec.title.length === 200, "adminAlert: otsikko katkaistaan 200 merkkiin");
check(buildAdminAlert({ title: "x", startsAt: "ei-numero" }, 1).rec.startsAt === null, "adminAlert: virheellinen alkuaika → null");
// Ruotsin- ja englanninkieliset versiot (erä D1/D5): valinnaiset, trimmataan, samat pituusrajat.
const ak = buildAdminAlert({ title: "Työmaa", body: "Linja 3 poikkeaa", titleSv: "  Vägarbete ", bodySv: "Linje 3 avviker",
  titleEn: "Roadworks", bodyEn: "Line 3 is diverted" }, 1).rec;
check(ak.titleSv === "Vägarbete" && ak.bodySv === "Linje 3 avviker" && ak.titleEn === "Roadworks" && ak.bodyEn === "Line 3 is diverted",
  "adminAlert: sv- ja en-kentät tallentuvat (trimmattuna)");
const akNone = buildAdminAlert({ title: "Työmaa" }, 1).rec;
check(akNone.titleSv === "" && akNone.bodySv === "" && akNone.titleEn === "" && akNone.bodyEn === "",
  "adminAlert: puuttuvat käännökset → tyhjät (sovellus näyttää suomen)");
const akLong = buildAdminAlert({ title: "x", titleSv: "å".repeat(500), bodySv: "å".repeat(5000), titleEn: "e".repeat(500), bodyEn: "e".repeat(5000) }, 1).rec;
check(akLong.titleSv.length === 200 && akLong.bodySv.length === 2000 && akLong.titleEn.length === 200 && akLong.bodyEn.length === 2000,
  "adminAlert: käännösten pituusrajat samat kuin suomella (200 / 2000)");
check(buildAdminAlert({ title: "x", bodySv: "Linje 3 avviker" }, 1).error === "translation_title"
  && buildAdminAlert({ title: "x", bodyEn: "Line 3 is diverted" }, 1).error === "translation_title",
  "adminAlert: käännetty kuvaus ilman saman kielen otsikkoa hylätään");
check(buildAdminAlert({ title: "x", titleSv: "y", titleEn: 5 }, 1).rec.titleEn === "5"
  && buildAdminAlert({ title: "x", titleSv: null }, 1).rec.titleSv === "",
  "adminAlert: käännöskenttä merkkijonoksi (numero) ja null tyhjäksi");

// --- Ylläpito: voimassaolon suodatus (currentAdminAlerts) ---
const now = 1500;
const list = [
  { id: "a", title: "voimassa", startsAt: 1000, endsAt: 2000 },
  { id: "b", title: "ei viela", startsAt: 1600, endsAt: 2000 },
  { id: "c", title: "paattynyt", startsAt: 1000, endsAt: 1400 },
  { id: "d", title: "toistaiseksi" },
];
const cur = currentAdminAlerts(list, now).map(a => a.id).join(",");
check(cur === "a,d", "currentAdminAlerts: vain voimassa olevat (alku/loppu huomioiden)");

// --- Ylläpito: reitit päästä päähän (worker.fetch + mock-KV) ---
const adminEnv = { ...env, ADMIN_PASSWORD: "salasana123", ADMIN_SESSION_SECRET: "integraatio-secret" };
const req = (path, opts = {}) => new Request("https://proxy.example" + path, opts);
const cookieFrom = res => { const c = res.headers.get("Set-Cookie") || ""; return c.split(";")[0]; };

// admin-sivu tarjoillaan
const pageRes = await worker.fetch(req("/admin"), adminEnv);
const pageHtml = await pageRes.text();
check(pageRes.status === 200 && /Ylläpito/.test(pageHtml), "admin: /admin palauttaa HTML-sivun");
check(["titleSv", "bodySv", "titleEn", "bodyEn"].every(id => pageHtml.includes(`id="${id}"`))
  && /titleSv: \$\("titleSv"\)\.value\.trim\(\)/.test(pageHtml) && /bodyEn: \$\("bodyEn"\)\.value\.trim\(\)/.test(pageHtml),
  "admin: tiedotelomakkeessa ruotsin- ja englanninkieliset kentät, ja ne lähtevät tallennukseen");

// ilman evästettä API on suojattu
const noAuth = await worker.fetch(req("/admin/api/alerts?city=lahti"), adminEnv);
check(noAuth.status === 403, "admin: ilman istuntoa /admin/api/alerts → 403");

// väärä salasana → 401
const badLogin = await worker.fetch(req("/admin/login", { method: "POST", body: JSON.stringify({ password: "vaara" }) }), adminEnv);
check(badLogin.status === 401, "admin: väärä salasana → 401");

// oikea salasana → 200 + eväste
const okLogin = await worker.fetch(req("/admin/login", { method: "POST", body: JSON.stringify({ password: "salasana123" }) }), adminEnv);
const cookie = cookieFrom(okLogin);
check(okLogin.status === 200 && /^admin_session=/.test(cookie), "admin: oikea salasana → 200 + istuntoeväste");

// istuntotarkistus evästeellä
const sess = await (await worker.fetch(req("/admin/api/session", { headers: { Cookie: cookie } }), adminEnv)).json();
check(sess.authed === true, "admin: /admin/api/session tunnistaa istunnon");

// julkaisu evästeellä
const saveRes = await worker.fetch(req("/admin/api/alerts", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" },
  body: JSON.stringify({ city: "lahti", title: "Hissi epäkunnossa", body: "Matkakeskus", severity: "WARNING" }) }), adminEnv);
const saved = await saveRes.json();
check(saveRes.status === 200 && saved.items.length === 1 && saved.items[0].id, "admin: tiedote julkaistaan (id syntyy)");

// julkaistu näkyy julkisessa /published-päätepisteessä
const pub = await (await worker.fetch(req("/published?city=lahti"), adminEnv)).json();
check(pub.alerts.length === 1 && pub.alerts[0].title === "Hissi epäkunnossa", "admin: julkaistu tiedote näkyy /published-päätepisteessä");

// muokkaus säilyttää id:n
const editId = saved.items[0].id;
const editRes = await worker.fetch(req("/admin/api/alerts", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" },
  body: JSON.stringify({ city: "lahti", id: editId, title: "Hissi korjattu", severity: "INFO" }) }), adminEnv);
const edited = await editRes.json();
check(edited.items.length === 1 && edited.items[0].id === editId && edited.items[0].title === "Hissi korjattu", "admin: muokkaus säilyttää id:n (ei tuplaa)");

// Kieliversiot päästä päähän: tallennus → /published palauttaa ne, ja suomenkieliset kentät pysyvät
// ennallaan (vanha client lukee vain title/body). Muokkaus ilman käännöksiä tyhjentää ne.
const svRes = await worker.fetch(req("/admin/api/alerts", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" },
  body: JSON.stringify({ city: "lahti", id: editId, title: "Hissi korjattu", body: "Matkakeskus", titleSv: "Hissen lagad",
    bodySv: "Resecentrum", titleEn: "Lift repaired", bodyEn: "Travel centre" }) }), adminEnv);
const svPub = await (await worker.fetch(req("/published?city=lahti"), adminEnv)).json();
const svA = svPub.alerts[0] || {};
check(svRes.status === 200 && svPub.alerts.length === 1 && svA.titleSv === "Hissen lagad" && svA.bodySv === "Resecentrum"
  && svA.titleEn === "Lift repaired" && svA.bodyEn === "Travel centre",
  "admin: sv- ja en-versiot tallentuvat ja näkyvät /published-päätepisteessä");
check(svA.title === "Hissi korjattu" && svA.body === "Matkakeskus" && svA.id === editId,
  "admin: kieliversioiden kanssa suomenkieliset title/body ja id ennallaan (vanha client toimii)");
const badTr = await worker.fetch(req("/admin/api/alerts", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" },
  body: JSON.stringify({ city: "lahti", id: editId, title: "Hissi korjattu", bodySv: "Resecentrum" }) }), adminEnv);
const afterBad = ((await (await worker.fetch(req("/published?city=lahti"), adminEnv)).json()).alerts || [])[0] || {};
check(badTr.status === 400 && (await badTr.json()).error === "translation_title" && afterBad.titleSv === "Hissen lagad",
  "admin: ruotsinkielinen kuvaus ilman otsikkoa → 400 translation_title, tallennettu ennallaan");
const clrRes = await worker.fetch(req("/admin/api/alerts", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" },
  body: JSON.stringify({ city: "lahti", id: editId, title: "Hissi korjattu" }) }), adminEnv);
const clr = (await clrRes.json()).items[0] || {};
check(clr.titleSv === "" && clr.bodySv === "" && clr.titleEn === "" && clr.bodyEn === "",
  "admin: muokkaus ilman käännöksiä tyhjentää ne (ei jää vanhaa käännöstä uuden suomenkielisen rinnalle)");

// poisto
const delRes = await worker.fetch(req("/admin/api/alerts/delete", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" },
  body: JSON.stringify({ city: "lahti", id: editId }) }), adminEnv);
const del = await delRes.json();
check(delRes.status === 200 && del.items.length === 0, "admin: poisto poistaa tiedotteen");

// peukaloitu eväste ei kelpaa
const tampered = await worker.fetch(req("/admin/api/alerts?city=lahti", { headers: { Cookie: "admin_session=rikki.token" } }), adminEnv);
check(tampered.status === 403, "admin: peukaloitu eväste → 403");

// --- Ylläpito: Cloudflare Access -JWT (Cf-Access-Jwt-Assertion) salasanaistunnon rinnalla ---
{
  const b64url = bytesOrStr => {
    const buf = typeof bytesOrStr === "string" ? Buffer.from(bytesOrStr) : Buffer.from(bytesOrStr);
    return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const rsaKp = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true, ["sign", "verify"]);
  const pubJwk = await crypto.subtle.exportKey("jwk", rsaKp.publicKey);
  pubJwk.kid = "test-kid-1"; pubJwk.alg = "RS256"; pubJwk.use = "sig";
  accessJwksByDomain.set("test-team", [pubJwk]);

  const signJwt = async (payload, kid) => {
    const h = b64url(JSON.stringify({ alg: "RS256", typ: "JWT", kid: kid ?? "test-kid-1" }));
    const p = b64url(JSON.stringify(payload));
    const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", rsaKp.privateKey, new TextEncoder().encode(h + "." + p));
    return `${h}.${p}.${b64url(Buffer.from(sig))}`;
  };
  const teamDomain = "test-team";
  const aud = "test-aud-abc123";
  const goodJwt = await signJwt({ aud, email: "tiski@lahti.fi", exp: Math.floor(Date.now() / 1000) + 3600 });

  // verifyAccessJwt suoraan: kelvollinen, väärä aud, peukaloitu allekirjoitus, vanhentunut
  const okPayload = await verifyAccessJwt(goodJwt, aud, teamDomain);
  check(okPayload && okPayload.email === "tiski@lahti.fi", "verifyAccessJwt: kelvollinen JWT oikealla aud:lla hyväksytään");
  check((await verifyAccessJwt(goodJwt, "vaara-aud", teamDomain)) === null, "verifyAccessJwt: väärä aud hylätään");
  check((await verifyAccessJwt(goodJwt.slice(0, -4) + "AAAA", aud, teamDomain)) === null, "verifyAccessJwt: peukaloitu allekirjoitus hylätään");
  const expiredJwt = await signJwt({ aud, exp: Math.floor(Date.now() / 1000) - 10 });
  check((await verifyAccessJwt(expiredJwt, aud, teamDomain)) === null, "verifyAccessJwt: vanhentunut JWT hylätään");
  check((await verifyAccessJwt(goodJwt, aud, "eri-tiimi")) === null, "verifyAccessJwt: tuntematon kid (eri tiimin JWKS) hylätään");

  // isAdmin() reititysten läpi: sama /admin/api/session-päätepiste, JWT eikä evästettä
  const accessEnv = { ...adminEnv, ADMIN_ACCESS_AUD: aud, ADMIN_ACCESS_TEAM_DOMAIN: teamDomain };
  const sessViaAccess = await (await worker.fetch(req("/admin/api/session", { headers: { "Cf-Access-Jwt-Assertion": goodJwt } }), accessEnv)).json();
  check(sessViaAccess.authed === true, "isAdmin: kelvollinen Access-JWT tunnistetaan istunnoksi ilman evästettä");
  const sessWrongAud = await (await worker.fetch(req("/admin/api/session", { headers: { "Cf-Access-Jwt-Assertion": goodJwt } }), { ...accessEnv, ADMIN_ACCESS_AUD: "vaara-aud" })).json();
  check(sessWrongAud.authed === false, "isAdmin: Access-JWT väärällä aud:lla ei tunnista istunnoksi");
  const sessTampered = await (await worker.fetch(req("/admin/api/session", { headers: { "Cf-Access-Jwt-Assertion": goodJwt.slice(0, -4) + "AAAA" } }), accessEnv)).json();
  check(sessTampered.authed === false, "isAdmin: peukaloitu Access-JWT ei tunnista istunnoksi");
  // salasanaistunto toimii yhä Accessin ollessa käytössä (rinnakkain, ei korvaa)
  const sessViaCookie = await (await worker.fetch(req("/admin/api/session", { headers: { Cookie: cookie } }), accessEnv)).json();
  check(sessViaCookie.authed === true, "isAdmin: salasanaistunto toimii yhä kun ADMIN_ACCESS_AUD on asetettu (rinnakkain)");
}

// --- Ylläpito: kunnan oma tunnus (ADMIN_CITY_PASSWORDS) rajautuu omaan kaupunkiin ---
{
  check(adminScopeAllows("*", "lahti") && adminScopeAllows("*", "inkoo"), "scope: pääkäyttäjä hallitsee kaikkia kaupunkeja");
  check(adminScopeAllows("inkoo", "Inkoo") && !adminScopeAllows("inkoo", "lahti") && !adminScopeAllows("inkoo", undefined),
    "scope: kunnan tunnus vain omaan kaupunkiin (puuttuva kaupunki = lahti)");
  check(!adminScopeAllows(null, "inkoo"), "scope: ilman istuntoa ei oikeuksia");
  const cityEnv = { ...adminEnv, ADMIN_CITY_PASSWORDS: JSON.stringify({ inkoo: "inkoon-pitka-salasana", salo: "lyhyt" }) };
  check(resolveAdminLogin(cityEnv, "salasana123", "inkoo") === "*", "login: pääsalasana antaa kaikki kaupungit myös kunnan sivulla");
  check(resolveAdminLogin(cityEnv, "inkoon-pitka-salasana", "inkoo") === "inkoo", "login: kunnan salasana omalla sivulla → oma kaupunki");
  check(resolveAdminLogin(cityEnv, "inkoon-pitka-salasana", "lahti") === null, "login: kunnan salasana toisen kaupungin sivulla hylätään");
  check(resolveAdminLogin(cityEnv, "lyhyt", "salo") === null, "login: alle 12 merkin kuntasalasana ei kelpaa");
  check(resolveAdminLogin({ ...adminEnv, ADMIN_CITY_PASSWORDS: "rikki{" }, "x".repeat(20), "inkoo") === null,
    "login: rikkinäinen ADMIN_CITY_PASSWORDS ei kaada");
  check(resolveAdminLogin(cityEnv, "x".repeat(20), "__proto__") === null, "login: prototyyppiavain ei kelpaa kaupungiksi");

  const ip = { "CF-Connecting-IP": "198.51.100.77" };   // oma IP, ettei jaa muiden testien kirjautumislaskuria
  const inkLogin = await worker.fetch(req("/admin/login", { method: "POST", headers: ip,
    body: JSON.stringify({ password: "inkoon-pitka-salasana", city: "inkoo" }) }), cityEnv);
  const inkCookie = cookieFrom(inkLogin);
  check(inkLogin.status === 200 && /^admin_session=/.test(inkCookie), "kuntatunnus: kirjautuminen Inkoon sivulla onnistuu");
  const H = { Cookie: inkCookie, "Content-Type": "application/json" };
  const sessInk = await (await worker.fetch(req("/admin/api/session?city=inkoo", { headers: H }), cityEnv)).json();
  const sessLahti = await (await worker.fetch(req("/admin/api/session?city=lahti", { headers: H }), cityEnv)).json();
  check(sessInk.authed === true && sessLahti.authed === false, "kuntatunnus: istunto kelpaa Inkoon sivulle mutta ei Lahden");
  const inkSave = await worker.fetch(req("/admin/api/alerts", { method: "POST", headers: H,
    body: JSON.stringify({ city: "inkoo", title: "Kamppi-Inkoo myöhässä 20 min", severity: "WARNING" }) }), cityEnv);
  check(inkSave.status === 200, "kuntatunnus: Inkoon tiedotteen julkaisu onnistuu");
  const pubInk = await (await worker.fetch(req("/published?city=inkoo"), cityEnv)).json();
  check(pubInk.alerts.some(a => a.title === "Kamppi-Inkoo myöhässä 20 min"), "kuntatunnus: Inkoon tiedote näkyy /published?city=inkoo");
  const lahtiBefore = env.PUSH_KV._m.get("admin:alerts:lahti") || null;
  const cross = [
    ["GET Lahden tiedotteet", req("/admin/api/alerts?city=lahti", { headers: H })],
    ["GET ilman kaupunkia (= lahti)", req("/admin/api/alerts", { headers: H })],
    ["POST Lahden tiedote", req("/admin/api/alerts", { method: "POST", headers: H, body: JSON.stringify({ city: "lahti", title: "x" }) })],
    ["POST tiedote ilman kaupunkia", req("/admin/api/alerts", { method: "POST", headers: H, body: JSON.stringify({ title: "x" }) })],
    ["Lahden tiedotteen poisto", req("/admin/api/alerts/delete", { method: "POST", headers: H, body: JSON.stringify({ city: "lahti", id: "a" }) })],
    ["POST Lahden hinnat", req("/admin/api/fares", { method: "POST", headers: H, body: JSON.stringify({ city: "lahti" }) })],
    ["POST Lahden seloste", req("/admin/api/a11y", { method: "POST", headers: H, body: JSON.stringify({ city: "lahti", orgName: "x" }) })],
    ["GET Lahden analytiikka", req("/admin/api/stats?city=lahti", { headers: H })],
    ["GET Lahden painatusavain", req("/admin/api/reprint/key?city=lahti", { headers: H })],
    ["POST painatusavain 'la hti'", req("/admin/api/reprint/key", { method: "POST", headers: H, body: JSON.stringify({ city: "la hti" }) })],
    ["POST Lahden painatusilmoitus", req("/admin/api/reprint/notify", { method: "POST", headers: H, body: JSON.stringify({ city: "lahti", email: "" }) })],
  ];
  for (const [name, r] of cross) {
    const res = await worker.fetch(r, cityEnv);
    check(res.status === 403, `kuntatunnus: ${name} → 403`);
  }
  check((env.PUSH_KV._m.get("admin:alerts:lahti") || null) === lahtiBefore, "kuntatunnus: Lahden tiedotteet ennallaan ristiinyritysten jälkeen");
  // pääsalasanan istunto (ei scope-kenttää, kuten ennen muutosta luodut) kelpaa kaikkiin kaupunkeihin
  const mainInk = await (await worker.fetch(req("/admin/api/session?city=inkoo", { headers: { Cookie: cookie } }), cityEnv)).json();
  check(mainInk.authed === true, "pääkäyttäjä: istunto kelpaa myös Inkoon sivulle");
}

// --- Ylläpito: Access-identiteetti kaupunkiin (ADMIN_ACCESS_CITY_MAP) ---
{
  check(accessScope({ email: "a@inkoo.fi" }, {}) === "*", "access: ilman karttaa vanha käytös (kaikki kaupungit)");
  const aenv = { ADMIN_ACCESS_CITY_MAP: JSON.stringify({ "inkoo.fi": "Inkoo", "inga.fi": "inkoo" }), ADMIN_ACCESS_SUPERUSERS: "ville@savikurki.fi, toinen@x.fi" };
  check(accessScope({ email: "Etunimi.Sukunimi@INGA.fi" }, aenv) === "inkoo", "access: kunnan verkkotunnus -> kunta (kirjainkoko ei ratkaise)");
  check(accessScope({ email: "a@inkoo.fi" }, aenv) === "inkoo", "access: toinen verkkotunnus samaan kuntaan");
  check(accessScope({ email: "ville@savikurki.fi" }, aenv) === "*", "access: pääkäyttäjä kaikkiin");
  check(accessScope({ email: "x@lahti.fi" }, aenv) === null, "access: tuntematon verkkotunnus ei saa oikeuksia");
  check(accessScope({}, aenv) === null && accessScope({ email: "x@__proto__" }, aenv) === null, "access: ilman sähköpostia tai prototyyppiavaimella ei oikeuksia");
  check(accessScope({ email: "a@inkoo.fi" }, { ADMIN_ACCESS_CITY_MAP: "rikki{" }) === null, "access: rikkinäinen kartta ei anna oikeuksia");
}

// --- Ylläpito: hintojen kokoaminen (buildAdminFares) ---
check(buildAdminFares(null).error === "bad_request", "fares: ei-objekti hylätään");
const fr = buildAdminFares({
  checked: "1.1.2027", url: "https://x",
  single: { cardApp: { adult: "3,00", child: "1,50", reduced: "2,10" }, contactless: "3,20", salespoint: { adult: "3,80" } },
  season: [{ d: "30", adult: "62", child: "31", reduced: "44" }, { d: "", adult: "x" }],
  day: [{ d: "1", adult: "10", child: "5" }],
  capDay: "10", capWeek: "30", cardFee: "5",
}).rec;
check(fr.single.cardApp.adult === "3,00" && fr.single.contactless === "3,20", "fares: kertaliput kootaan");
check(fr.single.salespoint.child === "" && fr.single.salespoint.reduced === "", "fares: puuttuvat kentät täytetään tyhjiksi (ei kaada sovellusta)");
check(fr.season.length === 1 && fr.season[0].d === "30", "fares: kausilippurivit ilman vrk-arvoa pudotetaan");
check(fr.day.length === 1 && fr.day[0].adult === "10", "fares: vuorokausilippurivit kootaan");

// --- Ylläpito: hinnat reittien läpi (tallenna → /published) ---
const faresSave = await worker.fetch(req("/admin/api/fares", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" },
  body: JSON.stringify({ city: "lahti", checked: "1.1.2027", single: { cardApp: { adult: "9,99" } }, season: [{ d: "30", adult: "62" }], day: [] }) }), adminEnv);
check(faresSave.status === 200, "admin: hinnat tallennetaan (200)");
const pubFares = await (await worker.fetch(req("/published?city=lahti"), adminEnv)).json();
check(pubFares.fares && pubFares.fares.single.cardApp.adult === "9,99", "admin: julkaistut hinnat näkyvät /published-päätepisteessä");
const faresNoAuth = await worker.fetch(req("/admin/api/fares", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }), adminEnv);
check(faresNoAuth.status === 403, "admin: hintojen tallennus ilman istuntoa → 403");

// --- Ylläpito: saavutettavuusseloste (buildAdminA11y) ---
check(buildAdminA11y(null).error === "bad_request", "a11y: ei-objekti hylätään");
const a11 = buildAdminA11y({ orgName: "Lahden kaupunki", date: "17.6.2026", status: "partial",
  feedbackEmail: "saavutettavuus@lahti.fi", deficiencies: ["Kartat visuaalisia", "", "  ", "Häiriötekstit"] }).rec;
check(a11.orgName === "Lahden kaupunki" && a11.status === "partial", "a11y: kentät kootaan");
check(a11.deficiencies.length === 2, "a11y: tyhjät puuterivit pudotetaan");
check(buildAdminA11y({ orgName: "x", status: "OUTO" }).rec.status === "partial", "a11y: tuntematon status → partial");
const a11sv = buildAdminA11y({ orgName: "Inkoon kunta", orgNameSv: "Ingå kommun", methodSv: "Självutvärdering",
  deficienciesSv: ["Kartorna är visuella", " ", "x".repeat(900)] }).rec;
check(a11sv.orgNameSv === "Ingå kommun" && a11sv.methodSv === "Självutvärdering" && a11sv.deficienciesSv.length === 2
  && a11sv.deficienciesSv[1].length === 400, "a11y: ruotsinkieliset kentät kootaan ja rajataan");
check(buildAdminA11y({ orgName: "x" }).rec.deficienciesSv.length === 0, "a11y: ilman ruotsia tyhjät sv-kentät");

// reittien läpi: tallenna → /published
const a11ySave = await worker.fetch(req("/admin/api/a11y", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" },
  body: JSON.stringify({ city: "lahti", orgName: "Lahden kaupunki", status: "full", feedbackEmail: "a@lahti.fi" }) }), adminEnv);
check(a11ySave.status === 200, "admin: seloste tallennetaan (200)");
const pubA11y = await (await worker.fetch(req("/published?city=lahti"), adminEnv)).json();
check(pubA11y.a11y && pubA11y.a11y.orgName === "Lahden kaupunki", "admin: julkaistu seloste näkyy /published-päätepisteessä");
const a11yNoAuth = await worker.fetch(req("/admin/api/a11y", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }), adminEnv);
check(a11yNoAuth.status === 403, "admin: selosteen tallennus ilman istuntoa → 403");

// --- Käyttöanalytiikka: tapahtuman validointi (buildTrackEvent) ---
check(buildTrackEvent({ type: "outo", value: "x" }) === null, "track: tuntematon tyyppi → null");
const tev = buildTrackEvent({ type: "line", value: "3", city: "Lahti!" });
check(tev.type === "line" && tev.value === "3" && tev.city === "lahti", "track: tyyppi/arvo/kaupunki siistitään");
check(buildTrackEvent({ type: "search_fail", value: "a".repeat(200) }).value === "[pitka]", "track: pitkä hakuteksti -> [pitka]");
for (const [q, odotus] of [["Kotikatu 12", "[numero]"], ["Kauppatori", "kauppatori"], ["22K", "22k"], ["a".repeat(41), "[pitka]"],
  ["a@b.fi", "[sposti]"], ["  Kauppa   Tori ", "kauppa tori"], ["040 123 4567", "[numero]"]]) {
  check(searchSignal(q) === odotus && buildTrackEvent({ type: "search_fail", value: q }).value === odotus, `searchSignal: "${q.slice(0, 20)}" -> "${odotus}"`);
}
check(buildTrackEvent({ type: "search_fail", value: "   " }) === null, "track: tyhjä hakuteksti -> null");
check(buildStatsSql("lahti", "lsl_events", 30).includes("FROM lsl_events") && buildStatsSql("la'hti", "ds", 30).includes("blob3 = 'lahti'"), "statsSql: dataset + kaupunki siivottu (ei injektiota)");

// --- Käyttöanalytiikka: /track kirjaa VAIN tuotantoliikennettä (ei botteja/dev) ---
adminEnv.AE = { _p: [], writeDataPoint(p) { this._p.push(p); } };
const prodHdr = { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537", "Origin": "https://veikkoville.github.io" };
const trk = await worker.fetch(req("/track", { method: "POST", headers: prodHdr, body: JSON.stringify({ type: "view", value: "linja", city: "lahti" }) }), adminEnv);
check(trk.status === 204 && adminEnv.AE._p.length === 1 && adminEnv.AE._p[0].blobs[0] === "view", "track: tuotanto-origin + selain-UA → kirjaa AE:hen (204)");
const trkBad = await worker.fetch(req("/track", { method: "POST", headers: prodHdr, body: JSON.stringify({ type: "outo" }) }), adminEnv);
check(trkBad.status === 204 && adminEnv.AE._p.length === 1, "track: tuntematon tyyppi ei kirjaa mitään (silti 204)");
const trkBot = await worker.fetch(req("/track", { method: "POST", headers: { ...prodHdr, "User-Agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" }, body: JSON.stringify({ type: "view", value: "home", city: "lahti" }) }), adminEnv);
check(trkBot.status === 204 && adminEnv.AE._p.length === 1, "track: botti-UA EI kirjaa (silti 204)");
const trkLocal = await worker.fetch(req("/track", { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 Chrome/120", "Origin": "http://localhost:8000" }, body: JSON.stringify({ type: "view", value: "home", city: "lahti" }) }), adminEnv);
check(trkLocal.status === 204 && adminEnv.AE._p.length === 1, "track: localhost/dev-origin EI kirjaa (silti 204)");

// --- isAnalyticsClient: botit ja ei-tuotanto-liikenne suodatetaan ---
check(isAnalyticsClient("Mozilla/5.0 Chrome/120", "https://veikkoville.github.io", "") === true, "client: selain-UA + tuotanto-origin → true");
check(isAnalyticsClient("Mozilla/5.0 Chrome/120", "", "https://veikkoville.github.io/linja") === true, "client: tuotanto-referer → true");
check(isAnalyticsClient("Googlebot/2.1", "https://veikkoville.github.io", "") === false, "client: bot-UA → false");
check(isAnalyticsClient("HeadlessChrome/120", "https://veikkoville.github.io", "") === false, "client: headless-UA → false");
check(isAnalyticsClient("curl/8.0", "https://veikkoville.github.io", "") === false, "client: curl-UA → false");
check(isAnalyticsClient("Mozilla/5.0 Chrome/120", "http://localhost:8000", "") === false, "client: localhost-origin → false");
check(isAnalyticsClient("", "https://veikkoville.github.io", "") === false, "client: tyhjä UA → false");

// --- Käyttöanalytiikka: dashboard ilman lukutokenia → "unconfigured", ilman istuntoa → 403 ---
const statsUnconf = await (await worker.fetch(req("/admin/api/stats?city=lahti", { headers: { Cookie: cookie } }), adminEnv)).json();
check(statsUnconf.error === "unconfigured", "stats: ilman CF-tokenia → unconfigured (ei kaada)");
const statsNoAuth = await worker.fetch(req("/admin/api/stats?city=lahti"), adminEnv);
check(statsNoAuth.status === 403, "stats: ilman istuntoa → 403");

// --- Em dash -guard (worker-tiedostot): ei em dashia (—) UI-stringeissä/koodiliteraaleissa;
//     sallitaan kommentit ja tarkoituksellinen viiva-normalisoinnin merkkiluokka [–—−]. ---
{
  const strip = s => s
    .replace(/<!--[\s\S]*?-->/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ")  // kommentit
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1")                                  // rivikommentit (ei katkaise ://)
    .replace(/\[[–—−-]+\]/g, "[]");                                        // viiva-normalisointi-merkkiluokka
  for (const f of ["admin-page.js", "worker.js"]) {
    const src = strip(readFileSync(new URL("./" + f, import.meta.url), "utf8"));
    check((src.match(/—/g) || []).length === 0, "em dash -guard: " + f + " ei em dashia (—) koodiliteraaleissa");
  }
}

// --- Häiriötiedotteen käännösehdotus: nappi oletuksena piilossa, näkyy vain ominaisuustunnistuksella ---
{
  check(/<div class="form-acts hide" id="trSuggestRow">[\s\S]*?<button type="button" id="trSuggestBtn"/.test(ADMIN_HTML),
    "käännösehdotus: nappi on lomakkeella ja rivi on oletuksena piilossa (hide)");
  check(/"Translator" in self\) show\(\$\("trSuggestRow"\), true\)/.test(ADMIN_HTML),
    "käännösehdotus: rivi näytetään vain, jos Translator-rajapinta on olemassa");
  check(!/\/translate|googleapis|deepl/i.test(ADMIN_HTML.slice(ADMIN_HTML.indexOf("trSuggestBtn"))),
    "käännösehdotus: ei palvelinpuolen tai ulkoista käännöspalvelua");
  {
    // Kielipaketin lataus vaatii tuoreen käyttäjän eleen: molemmat kääntäjät luodaan ennen ensimmäistä käännöstä.
    const h0 = ADMIN_HTML.slice(ADMIN_HTML.indexOf('$("trSuggestBtn").addEventListener'));
    const h = h0.slice(0, h0.indexOf('$("cancelBtn")'));
    const luonti = h.search(/Promise\.all\([^;]*Translator\.create/), kaannos = h.indexOf(".translate(");
    check(luonti >= 0 && kaannos > luonti && h.indexOf("Translator.create", kaannos) === -1,
      "käännösehdotus: molemmat kääntäjät luodaan klikkauksessa ennen ensimmäistä käännöstä");
  }
  const inline = ADMIN_HTML.slice(ADMIN_HTML.lastIndexOf("<script>") + 8, ADMIN_HTML.lastIndexOf("</script>"));
  let syntaxOk = true; try { new Function(inline); } catch { syntaxOk = false; }
  check(syntaxOk, "käännösehdotus: admin-sivun skripti jäsentyy");
}

// --- Kiintiösuoja (quotaGate): origin-portti + per-IP-purskeraja ---
{
  const req = (headers = {}) => ({ headers: { get: k => headers[k] ?? null } });
  check(quotaGate(req(), "")?.status === 403, "quotaGate: origin-headeriton kutsu estetään (403)");
  check(quotaGate(req(), "https://evil.example")?.status === 403, "quotaGate: vieras origin estetään (403)");
  check(quotaGate(req({ "CF-Connecting-IP": "203.0.113.1" }), "https://demo.reittari.fi") === null,
    "quotaGate: sallittu origin läpäisee");
  check(quotaGate(req({ "CF-Connecting-IP": "203.0.113.1" }), "http://localhost:8000") === null,
    "quotaGate: localhost (lokaali smoke) läpäisee");
  // Raja luetaan moduulista eikä kovakoodata: 13.8.2026 kovakoodattu 305 jäi jälkeen kun
  // RATE_MAX nostettiin 300 → 1200 (julisteiden erätulostus tarvitsee 304 kutsua yhdelle
  // linjalle), ja testi failasi vaikka koodi oli oikein.
  let last = null;
  for (let i = 0; i < RATE_MAX + 5; i++) last = quotaGate(req({ "CF-Connecting-IP": "203.0.113.9" }), "https://demo.reittari.fi");
  check(last?.status === 429 && last.headers.get("Retry-After") === "60",
    `quotaGate: ${RATE_MAX + 5} pyyntöä/min samalta IP:ltä → 429 + Retry-After`);
  // Julisteiden erätulostuksen mitattu kutsumäärä EI saa osua rajaan (regressiovahti).
  let batch = null;
  for (let i = 0; i < 304; i++) batch = quotaGate(req({ "CF-Connecting-IP": "203.0.113.7" }), "https://demo.reittari.fi");
  check(batch === null, "quotaGate: linjan julisteajo (304 kutsua) EI osu purskerajaan");
  check(quotaGate(req({ "CF-Connecting-IP": "203.0.113.8" }), "https://demo.reittari.fi") === null,
    "quotaGate: purske ei estä muita IP-osoitteita");
}

// --- Tuloksettomat haut: top 20, vertailu edelliseen jaksoon, CSV-nappi ---
{
  const cur = Array.from({ length: 25 }, (_, i) => ({ value: "haku" + i, n: 100 - i }));
  const top = buildFailedTop(cur, [{ value: "haku0", n: 40 }, { value: "muu", n: 9 }]);
  check(top.length === 20 && top[0].prev === 40 && top[1].prev === 0 && top[19].value === "haku19", "failedTop: 20 yleisintä, prev yhdistetty arvolla");
  const sql = buildPrevFailedSql("la'hti", "ds", 30);
  check(sql.includes("INTERVAL '60' DAY") && sql.includes("INTERVAL '30' DAY") && sql.includes("blob1 = 'search_fail'") && sql.includes("blob3 = 'lahti'"), "failedTop: edellisen jakson SQL (30-60 vrk, siivottu kaupunki)");
  check(ADMIN_HTML.includes("id='failTop'") && ADMIN_HTML.includes("id='failCsvBtn'") && ADMIN_HTML.includes("tuloksettomat-haut.csv"), "admin: tuloksettomien hakujen top-lista ja CSV-nappi sivulla");
}

console.log(fail ? `\n${fail} TARKISTUS EPÄONNISTUI` : "\nKAIKKI TARKISTUKSET OK");
process.exit(fail ? 1 : 0);
