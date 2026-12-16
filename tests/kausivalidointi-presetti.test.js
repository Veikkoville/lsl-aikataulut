// Presettilinjan elinvoiman päätöslogiikan yksikkötesti (ei verkkoa). Ajo: node tests/kausivalidointi-presetti.test.js
// Luvut ovat 16.12.2026 ajon oikeat: Kajaanin linja 2 ja Raaseporin 134 ovat koulupäivälinjoja, joilla on 0 vuoroa
// 23.12.2026-6.1.2027 ja 24 / 4 vuoroa 20.1.2027.
const { presettiTulos } = require("./kausivalidointi.js");

let fail = 0;
function tarkista(nimi, saatu, odotettu, sisaltaa) {
  const level = saatu ? saatu.level : null;
  const hyva = level === odotettu && (!sisaltaa || (saatu && saatu.syy.includes(sisaltaa)));
  if (!hyva) fail++;
  console.log(`${hyva ? "OK  " : "FAIL"} ${nimi}${hyva ? "" : ` | saatu ${JSON.stringify(saatu)}, odotettu ${odotettu}`}`);
}

tarkista("joululoma: lähiviikko 0, D+35 24 vuoroa = WARN tauko",
  presettiTulos(true, 0, 24, "2", "20261223", "20270120"), "WARN", "tauko");
tarkista("joululoma, pieni linja: lähiviikko 0, D+35 4 vuoroa = WARN eikä FAIL",
  presettiTulos(true, 0, 4, "134", "20261223", "20270120"), "WARN", "4 vuoroa 20270120");
tarkista("kuollut presetti: kummallakin viikolla 0 = FAIL",
  presettiTulos(true, 0, 0, "2", "20260819", "20260916"), "FAIL", "presetti kuollut");
tarkista("linja puuttuu syötteestä = FAIL",
  presettiTulos(false, 0, 0, "192V", "20261223", "20270120"), "FAIL", "ei löydy");
tarkista("kausivaihto tulossa: lähiviikko ajaa, D+35 0 = WARN",
  presettiTulos(true, 120, 0, "1", "20261223", "20270120"), "WARN", "kausivaihto");
tarkista("ajaa molemmilla viikoilla = ei huomautusta",
  presettiTulos(true, 120, 140, "1", "20261223", "20270120"), null);

console.log(fail ? `\n${fail} FAIL` : "\nkaikki OK");
process.exit(fail ? 1 : 0);
