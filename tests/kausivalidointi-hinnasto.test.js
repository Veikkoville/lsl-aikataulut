// Hinnaston tarkistuspäivän päätöslogiikan yksikkötesti (ei verkkoa). Ajo: node tests/kausivalidointi-hinnasto.test.js
const { hinnastoTulos } = require("./kausivalidointi.js");

let fail = 0;
function tarkista(nimi, saatu, odotettu, sisaltaa) {
  const hyva = saatu.level === odotettu && (!sisaltaa || saatu.syy.includes(sisaltaa));
  if (!hyva) fail++;
  console.log(`${hyva ? "OK  " : "FAIL"} ${nimi}${hyva ? "" : ` | saatu ${JSON.stringify(saatu)}, odotettu ${odotettu}`}`);
}
const pv = (y, m, d) => new Date(y, m - 1, d);

tarkista("tuore pistemuoto: PASS", hinnastoTulos("4.10.2026", pv(2026, 11, 10)), "PASS");
tarkista("vuodenvaihde: WARN", hinnastoTulos("4.10.2026", pv(2027, 1, 5)), "WARN", "vuodenvaihde");
tarkista("ISO-muoto yli 180 vrk: WARN", hinnastoTulos("2026-09-23", pv(2027, 4, 1)), "WARN", "vrk sitten");
tarkista("yli 365 vrk: FAIL", hinnastoTulos("1.1.2025", pv(2026, 3, 1)), "FAIL");
tarkista("ei jäsenny: WARN", hinnastoTulos("syksy 2026", pv(2026, 11, 10)), "WARN", "ei jäsenny");
tarkista("puuttuu: WARN", hinnastoTulos(undefined, pv(2026, 11, 10)), "WARN", "ei jäsenny");
tarkista("mahdoton päivä: WARN", hinnastoTulos("31.2.2026", pv(2026, 11, 10)), "WARN", "ei jäsenny");
tarkista("tänä vuonna tarkistettu tammikuussa: PASS", hinnastoTulos("2.1.2027", pv(2027, 2, 1)), "PASS");
tarkista("vuodenvaihteen muutos kirjattu (next.from tänä vuonna): PASS",
  hinnastoTulos("3.12.2026", pv(2027, 1, 5), "2027-01-04"), "PASS");
tarkista("viime vuonna voimaan tullut next ei kuittaa uutta vuodenvaihdetta: WARN",
  hinnastoTulos("1.10.2027", pv(2028, 1, 5), "2027-01-04"), "WARN", "vuodenvaihde");
tarkista("joulukuu, tarkistettu ennen 1.12.: WARN lähestyy", hinnastoTulos("4.10.2026", pv(2026, 12, 15)), "WARN", "lähestyy");
tarkista("marraskuu: PASS", hinnastoTulos("4.10.2026", pv(2026, 11, 30)), "PASS");
tarkista("joulukuu, tarkistettu 16.12.: PASS", hinnastoTulos("16.12.2026", pv(2026, 12, 22)), "PASS");
tarkista("joulukuu, tuleva hinnasto kirjattu: PASS", hinnastoTulos("4.10.2026", pv(2026, 12, 15), "2027-01-04"), "PASS");
tarkista("joulukuu, vanha next.from: WARN", hinnastoTulos("4.10.2026", pv(2026, 12, 15), "2026-06-01"), "WARN", "lähestyy");

// --- Tuleva hinnasto (fares.next): tuotteen oma faresInEffect index.html:stä ja Kuopion 4.1.2027 hinnat ---
// Odotetut luvut Vilkun uutisesta 2.12.2026 (vilkku.kuopio.fi/ajankohtaista/2026/vilkun-lippujen-hinnat-muuttuvat-412027).
const { extractConfigs, extractFaresInEffect } = require("./kausivalidointi.js");
const faresInEffect = extractFaresInEffect();
const kuopio = extractConfigs().kuopio.fares;
function ok(nimi, ehto, tieto) {
  if (!ehto) fail++;
  console.log(`${ehto ? "OK  " : "FAIL"} ${nimi}${ehto ? "" : " | " + JSON.stringify(tieto)}`);
}
const ennen = faresInEffect(kuopio, "2027-01-03"), jalkeen = faresInEffect(kuopio, "2027-01-04");
const ab = f => f.zones[0].single, kuusi = f => f.zones[8].single;
ok("Kuopio 3.1.2027: nykyiset hinnat (AB 2,85 / käteinen 4,00, 6 vyöhykettä 8,90)",
  ab(ennen).cardApp.adult === "2,85" && ab(ennen).cash.adult === "4,00" && kuusi(ennen).cardApp.adult === "8,90"
  && ennen.checked === "4.10.2026" && !("next" in ennen), ab(ennen));
ok("Kuopio 3.1.2027: lähdeteksti kertoo tulevasta muutoksesta kolmella kielellä",
  ["fi", "sv", "en"].every(k => ennen.i18n.sourceNote[k].includes("4.1.2027") && ennen.i18n.sourceNote[k].includes("1.1.2026")),
  ennen.i18n.sourceNote);
ok("Kuopio 4.1.2027: uudet hinnat (AB 2,95 / lapsi 1,50 / nuori 2,05 / käteinen 4,50 ja 2,50)",
  ab(jalkeen).cardApp.adult === "2,95" && ab(jalkeen).cardApp.child === "1,50" && ab(jalkeen).cardApp.reduced === "2,05"
  && ab(jalkeen).contactless === "2,95" && ab(jalkeen).cash.adult === "4,50" && ab(jalkeen).cash.child === "2,50", ab(jalkeen));
ok("Kuopio 4.1.2027: 6 vyöhykettä 9,10 / 4,60 / 6,40, käteinen 15,00 / 7,50",
  kuusi(jalkeen).cardApp.adult === "9,10" && kuusi(jalkeen).cardApp.child === "4,60" && kuusi(jalkeen).cardApp.reduced === "6,40"
  && kuusi(jalkeen).cash.adult === "15,00" && kuusi(jalkeen).cash.child === "7,50", kuusi(jalkeen));
ok("Kuopio 4.1.2027: tarkistuspäivä ja lähdeteksti vaihtuvat, muut tekstit säilyvät",
  jalkeen.checked === "3.12.2026" && !("next" in jalkeen) && jalkeen.url === kuopio.url
  && ["fi", "sv", "en"].every(k => jalkeen.i18n.sourceNote[k].includes("4.1.2027") && !jalkeen.i18n.sourceNote[k].includes("1.1.2026"))
  && jalkeen.i18n.flatBody === kuopio.i18n.flatBody && jalkeen.i18n.sourceLink === kuopio.i18n.sourceLink,
  { checked: jalkeen.checked, note: jalkeen.i18n.sourceNote.fi });
ok("Kuopio: uusi hinnasto on rakenteeltaan sama (9 vyöhykettä, samat otsikot, jokainen hinta n,nn)",
  kuopio.next.zones.length === kuopio.zones.length
  && kuopio.next.zones.every((z, i) => z.label.fi === kuopio.zones[i].label.fi
    && [z.single.cardApp.adult, z.single.cardApp.child, z.single.cardApp.reduced, z.single.contactless, z.single.cash.adult, z.single.cash.child]
      .every(h => /^\d+,\d\d$/.test(h))
    && z.single.contactless === z.single.cardApp.adult), kuopio.next.zones.map(z => z.label.fi));
// --- Turku (Föli) 4.1.2027: tasataksakaupunki, next.single/season/day ja tekstit. Odotetut luvut Fölin sivulta
// "Fölin hinnat 4.1.2027 alkaen" ja uutisista 8.12. ja 16.12.2026 (joukkoliikennelautakunta 9.12.2026 § 153 ja § 154).
const turku = extractConfigs().turku.fares;
const tEnnen = faresInEffect(turku, "2027-01-03"), tJalkeen = faresInEffect(turku, "2027-01-04");
const kielet = ["fi", "sv", "en"];
// Englanninkielinen lähdeteksti kirjoittaa päivät auki ("1 January 2026"), muut pistemuodossa.
const pv1 = k => (k === "en" ? "1 January 2026" : "1.1.2026"), pv4 = k => (k === "en" ? "4 January 2027" : "4.1.2027");
ok("Turku 3.1.2027: nykyiset hinnat (arvo 2,60, kertalippu 3,15, 30 pv 57, vrk 8,30, 7 pv katto 27)",
  tEnnen.single.cardApp.adult === "2,60" && tEnnen.single.salespoint.adult === "3,15" && tEnnen.season[1].adult === "57"
  && tEnnen.day[0].adult === "8,30" && tEnnen.capWeek === "27" && tEnnen.checked === "29.8.2026" && !("next" in tEnnen), tEnnen.single);
ok("Turku 3.1.2027: lähdeteksti kertoo tulevasta muutoksesta kolmella kielellä",
  kielet.every(k => tEnnen.i18n.sourceNote[k].includes("4.1.2027") && tEnnen.i18n.sourceNote[k].includes(pv1(k))), tEnnen.i18n.sourceNote);
ok("Turku 4.1.2027: arvokortti 2,75 / 1,45 / 2,10, kertalippu 3,40 / 1,70, käteinen 4,50 / 2",
  tJalkeen.single.cardApp.adult === "2,75" && tJalkeen.single.cardApp.child === "1,45" && tJalkeen.single.cardApp.reduced === "2,10"
  && tJalkeen.single.salespoint.adult === "3,40" && tJalkeen.single.salespoint.child === "1,70" && tJalkeen.single.salespoint.reduced === "3,40"
  && tJalkeen.single.cash.adult === "4,50" && tJalkeen.single.cash.child === "2" && tJalkeen.single.contactless === "", tJalkeen.single);
ok("Turku 4.1.2027: kausiliput 10/30/90/365 pv ja vuorokausiliput 8,70-29",
  JSON.stringify(tJalkeen.season.map(s => [s.d, s.adult, s.child, s.reduced])) === JSON.stringify([
    ["10", "27,30", "14,20", "19,70"], ["30", "60", "30", "42"], ["90", "161", "80,50", "112,70"], ["365", "560", "280", "390"]])
  && JSON.stringify(tJalkeen.day.map(d => d.adult)) === JSON.stringify(["8,70", "12", "15,30", "18,60", "21,80", "25,10", "29"])
  && tJalkeen.day.every(d => d.child === d.adult), { season: tJalkeen.season, day: tJalkeen.day });
ok("Turku 4.1.2027: 7 pv katto pois, 30 pv katto 60 € tekstissä, vuorokauden katon summaa ei väitetä",
  tJalkeen.capWeek === "" && tJalkeen.capDay === "8,70"
  && kielet.every(k => tJalkeen.i18n.caps[k].includes("60") && !tJalkeen.i18n.caps[k].includes("{")), tJalkeen.i18n.caps);
ok("Turku 4.1.2027: yölisä, päiväalennus ja kotikuntaehto poistuvat teksteistä, kampanja 480/360/240 kausilippujen alla",
  kielet.every(k => !/3,60|3\.60|1,70|1\.70/.test(tJalkeen.i18n.transfer[k]) && ["480", "360", "240"].every(n => tJalkeen.i18n.seasonNote[k].includes(n)))
  && !/kotikunta|asunto-osoite/.test(tJalkeen.i18n.flatBody.fi) && /asuinkunnasta riippumatta/.test(tJalkeen.i18n.flatBody.fi)
  && tJalkeen.checked === "16.12.2026" && tJalkeen.url === turku.url && tJalkeen.i18n.where === turku.i18n.where
  && kielet.every(k => tJalkeen.i18n.sourceNote[k].includes(pv4(k)) && !tJalkeen.i18n.sourceNote[k].includes(pv1(k))),
  { transfer: tJalkeen.i18n.transfer.fi, flat: tJalkeen.i18n.flatBody.fi });
ok("Turku: ennen 4.1.2027 kampanjahuomautusta ei näytetä", !tEnnen.i18n.seasonNote, tEnnen.i18n.seasonNote);
// --- Lahti (LSL) 18.1.2027: odotetut luvut LSL:n hinnastosta (lsl.fi/liput-ja-hinnat/hinnasto ja uudethinnat, luettu
// 20.12.2026). Lapsen kertalippu on 2,00 €: lautakunta muutti 16.12.2026 esityslistan 2,50 euron ehdotusta.
const lsl = extractConfigs().lahti.fares;
const lEnnen = faresInEffect(lsl, "2027-01-17"), lJalkeen = faresInEffect(lsl, "2027-01-18");
const rivit = (a, k) => JSON.stringify(a.map(s => k.map(x => s[x])));
ok("Lahti 17.1.2027: nykyiset hinnat (2,95 / 1,50 / 2,10, lähimaksu 3,10, 30 vrk 62, katot 10 ja 30) ja oma sovellusrivi",
  lEnnen.single.cardApp.adult === "2,95" && lEnnen.single.cardApp.child === "1,50" && lEnnen.single.cardApp.reduced === "2,10"
  && lEnnen.single.contactless === "3,10" && lEnnen.single.app && lEnnen.season[0].adult === "62"
  && lEnnen.capDay === "10" && lEnnen.capWeek === "30" && !lEnnen.i18n.seasonNote && !("next" in lEnnen), lEnnen.single);
ok("Lahti 17.1.2027: lähdeteksti kertoo tulevasta muutoksesta ja vanhojen hintojen viimeisestä myyntipäivästä",
  kielet.every(k => lEnnen.i18n.sourceNote[k].includes("18.1.2027") && lEnnen.i18n.sourceNote[k].includes("17.1.2027")), lEnnen.i18n.sourceNote);
ok("Lahti 18.1.2027: kertaliput 3,50 / 2,00 / 2,50, lähimaksu 3,50, palvelupiste 3,80 / 2,00, katot 11 ja 33",
  JSON.stringify(lJalkeen.single) === JSON.stringify({ cardApp: { adult: "3,50", child: "2,00", reduced: "2,50" }, contactless: "3,50",
    salespoint: { adult: "3,80", child: "2,00", reduced: "3,80" } })
  && lJalkeen.capDay === "11" && lJalkeen.capWeek === "33" && lJalkeen.cardFee === "5", lJalkeen.single);
ok("Lahti 18.1.2027: kausiliput 30-365 vrk ja vuorokausiliput 1, 3 ja 7 vrk",
  rivit(lJalkeen.season, ["d", "adult", "child", "reduced"]) === JSON.stringify([["30", "69", "35", "49"], ["90", "199", "95", "140"],
    ["180", "355", "185", "255"], ["270", "510", "255", "350"], ["365", "630", "280", "465"]])
  && rivit(lJalkeen.day, ["d", "adult", "child"]) === JSON.stringify([["1", "11", "6"], ["3", "22", "11"], ["7", "33", "17"]]),
  { season: lJalkeen.season, day: lJalkeen.day });
ok("Lahti 18.1.2027: alennusryhmien vuorokausiliput 8/16/24, junabussi 5,50/89 ja 4/69, muutosilmoitus poistuu, linkki säilyy",
  kielet.every(k => ["8 €", "16 €", "24 €"].every(n => lJalkeen.i18n.dayNote[k].includes(n))
    && ["5,50 €", "89 €", "4 €", "69 €"].every(n => lJalkeen.i18n.seasonNote[k].includes(n))
    && !/1[78]\.1\.2027/.test(lJalkeen.i18n.sourceNote[k]))
  && lJalkeen.checked === "20.12.2026" && lJalkeen.url === lsl.url && lJalkeen.i18n.where === lsl.i18n.where, lJalkeen.i18n.sourceNote);
// --- Salo (Paikku) 1.1.2027: odotetut luvut hinnasto-PDF:stä (elinvoimajaosto 15.12.2026 § 163) ja salonpaikku.fi:n
// taulukosta "Hinnasto 1.1.2027 alkaen", luettu 21.12.2026.
const salo = extractConfigs().salo.fares;
const sEnnen = faresInEffect(salo, "2026-12-31"), sJalkeen = faresInEffect(salo, "2027-01-01");
ok("Salo 31.12.2026: nykyiset hinnat (3,15 / 1,65, lähimaksu 3,45, itsepalvelukassa 3,45 / 1,80) ja tieto muutoksesta",
  sEnnen.single.cardApp.adult === "3,15" && sEnnen.single.cardApp.child === "1,65" && sEnnen.single.contactless === "3,45"
  && sEnnen.single.salespoint.adult === "3,45" && sEnnen.single.salespoint.child === "1,80" && !("next" in sEnnen)
  && kielet.every(k => sEnnen.i18n.sourceNote[k].includes("1.1.2027") && sEnnen.i18n.sourceNote[k].includes("1.2.2025")), sEnnen.single);
ok("Salo 1.1.2027: arvo ja mobiili 3,25 / 1,70, lähimaksu 3,50, itsepalvelukassa ja käteinen 4,00 / 2,00",
  JSON.stringify(sJalkeen.single) === JSON.stringify({ cardApp: { adult: "3,25", child: "1,70", reduced: "" }, contactless: "3,50",
    salespoint: { adult: "4,00", child: "2,00", reduced: "" }, cash: { adult: "4,00", child: "2,00", reduced: "" } })
  && sJalkeen.checked === "21.12.2026" && sJalkeen.url === salo.url && sJalkeen.i18n.transfer === salo.i18n.transfer
  && kielet.every(k => sJalkeen.i18n.sourceNote[k].includes("1.1.2027") && !sJalkeen.i18n.sourceNote[k].includes("1.2.2025")), sJalkeen.single);
// --- Mikkeli 4.1.2027: odotetut luvut kaupungin liitteestä (taulukot ARVOLIPPU, KERTALIPPU ja Lähimaksu), luettu 21.12.2026.
// Rivi = aikuinen, lapsi, alennusryhmä, lähimaksu, päiväkatto, käteinen aikuinen, käteinen lapsi; rivit 1-7 vyöhykettä.
const mikkeli = extractConfigs().mikkeli.fares;
const mEnnen = faresInEffect(mikkeli, "2027-01-03"), mJalkeen = faresInEffect(mikkeli, "2027-01-04");
const mRivit = f => JSON.stringify(f.zones.map(z => [z.single.cardApp.adult, z.single.cardApp.child, z.single.cardApp.reduced,
  z.single.contactless, z.capDay, z.single.cash.adult, z.single.cash.child].join(" ")));
ok("Mikkeli 3.1.2027: nykyiset hinnat ja tieto muutoksesta kolmella kielellä",
  mRivit(mEnnen).startsWith('["2,51 1,26 1,75 2,51 7,50 3,70 1,90"') && !("next" in mEnnen) && mEnnen.checked === "4.10.2026"
  && kielet.every(k => mEnnen.i18n.sourceNote[k].includes("4.1.2027")), mEnnen.zones[0]);
ok("Mikkeli 4.1.2027: 1-7 vyöhykkeen hinnat ja lähimaksun päiväkatot liitteen mukaan",
  mRivit(mJalkeen) === JSON.stringify(["2,60 1,30 1,80 2,60 7,70 3,80 1,90", "3,50 1,70 2,60 3,50 10,30 5,20 2,60",
    "4,20 2,10 3,20 4,20 12,30 6,30 3,20", "5,30 2,70 4,00   8,10 4,00", "6,60 3,30 4,85   9,80 4,90",
    "8,60 4,30 6,50   12,70 6,30", "10,50 5,20 7,80   15,50 7,70"]), mRivit(mJalkeen));
ok("Mikkeli 4.1.2027: samat vyöhykeotsikot, tarkistuspäivä vaihtuu, muutosilmoitus poistuu ja muut tekstit säilyvät",
  mJalkeen.zones.length === mikkeli.zones.length && mJalkeen.zones.every((z, i) => JSON.stringify(z.label) === JSON.stringify(mikkeli.zones[i].label))
  && mJalkeen.checked === "21.12.2026" && mJalkeen.url === mikkeli.url && mJalkeen.i18n.caps === mikkeli.i18n.caps
  && kielet.every(k => !mikkeli.next.noticeBefore[k] || !mJalkeen.i18n.sourceNote[k].includes(mikkeli.next.noticeBefore[k])), mJalkeen.i18n.sourceNote.fi);
const lahti = { checked: "1.1.2026", single: { cardApp: { adult: "3,00" } }, i18n: { sourceNote: { fi: "a" } } };
ok("ilman nextiä sama olio", faresInEffect(lahti, "2027-01-04") === lahti);
ok("virheellinen next.from ei vaihda mitään", faresInEffect({ ...lahti, next: { from: "4.1.2027", checked: "x" } }, "2027-01-04").checked === "1.1.2026");
ok("tasataksakaupunki: next.single korvaa hinnan päivästä alkaen",
  faresInEffect({ ...lahti, next: { from: "2027-01-01", single: { cardApp: { adult: "3,20" } } } }, "2027-01-01").single.cardApp.adult === "3,20");

console.log(fail ? `\n${fail} epäonnistui` : "\nkaikki OK");
process.exit(fail ? 1 : 0);
