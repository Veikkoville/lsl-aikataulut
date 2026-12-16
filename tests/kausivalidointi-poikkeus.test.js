// Poikkeuslistan tuoreuden päätöslogiikan yksikkötesti (ei verkkoa). Ajo: node tests/kausivalidointi-poikkeus.test.js
const { poikkeusTulos, extractConfigs } = require("./kausivalidointi.js");

let fail = 0;
function tarkista(nimi, saatu, odotettu, sisaltaa) {
  const hyva = saatu.level === odotettu && (!sisaltaa || saatu.syyt.some(s => s.includes(sisaltaa)));
  if (!hyva) fail++;
  console.log(`${hyva ? "OK  " : "FAIL"} ${nimi}${hyva ? "" : ` | saatu ${JSON.stringify(saatu)}, odotettu ${odotettu}`}`);
}
const pv = (y, m, d) => new Date(y, m - 1, d);
const lista = (checked, ...paivat) => ({ checked, days: paivat.map(p => typeof p === "string" ? { from: p, name: "Pyhä" } : p) });

const a = lista("2026-09-23", { from: "2026-12-24", name: "Jouluaatto" }, "2027-05-06");
tarkista("pyhä 10 vrk päässä, tarkistettu 82 vrk sitten: WARN tarkistamatta",
  poikkeusTulos(a, pv(2026, 12, 14)), "WARN", "tarkistamatta ennen Jouluaatto (tarkistettu 2026-09-23)");
tarkista("sama lista 1.10.2026: PASS", poikkeusTulos(a, pv(2026, 10, 1)), "PASS");
tarkista("lista loppuu 21 vrk päästä: WARN loppuu",
  poikkeusTulos(lista("2026-09-25", "2026-12-24", "2027-05-06"), pv(2027, 4, 15)), "WARN", "loppuu 2027-05-06");
tarkista("lista loppunut: WARN loppuu",
  poikkeusTulos(lista("2027-05-10", "2026-12-24"), pv(2027, 5, 11)), "WARN", "loppuu 2026-12-24");
tarkista("viimeinen päivä on to, ei from",
  poikkeusTulos(lista("2026-09-25", { from: "2026-12-23", to: "2027-01-06" }), pv(2026, 11, 30)), "WARN", "loppuu 2027-01-06");
tarkista("checked ei jäsenny: WARN", poikkeusTulos(lista("syksy 2026", "2027-05-06"), pv(2026, 10, 1)), "WARN", "ei jäsenny");
tarkista("checked puuttuu: WARN", poikkeusTulos({ days: [{ from: "2027-05-06" }] }, pv(2026, 10, 1)), "WARN", "ei jäsenny");
tarkista("pistemuoto jäsentyy: PASS", poikkeusTulos(lista("23.9.2026", "2027-05-06"), pv(2026, 10, 1)), "PASS");
tarkista("tuore tarkistus lähellä pyhää: PASS", poikkeusTulos(lista("2026-12-10", "2026-12-24", "2027-05-06"), pv(2026, 12, 14)), "PASS");

// Nykyiset CONFIGS: tulos näkyy lokissa, jotta tarkistus nähdään oikealla datalla.
const cfgs = extractConfigs();
const omat = Object.keys(cfgs).filter(k => cfgs[k].exceptions && (cfgs[k].exceptions.days || []).length);
console.log(`INFO poikkeuslistan kaupungit: ${omat.join(", ") || "ei yhtään"}`);
for (const k of omat) console.log(`INFO ${k}: ${JSON.stringify(poikkeusTulos(cfgs[k].exceptions, new Date()))}`);
if (omat.length < 1) { fail++; console.log("FAIL yhtään CONFIGS-kaupunkia ei löytynyt poikkeuslistalla"); }

console.log(fail ? `\n${fail} FAIL` : "\nkaikki OK");
process.exit(fail ? 1 : 0);
