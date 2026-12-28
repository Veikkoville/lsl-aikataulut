const { searchTimeHelsinki, lueFiHolidays } = require("./hakuaika.js");
let fail = 0;
const on = (nimi, saatu, odotettu) => { const ok = saatu === odotettu; if (!ok) fail += 1; console.log(`${ok ? "OK  " : "FAIL"} ${nimi}: ${saatu}${ok ? "" : ` (odotettu ${odotettu})`}`); };
const t = iso => searchTimeHelsinki(new Date(iso));
on("jouluaaton ilta -> ma 28.12. ohittaen joulun ja viikonlopun", t("2026-12-24T18:23:00Z"), "2026-12-28T09:00");
on("uudenvuodenaaton ilta -> ma 4.1.", t("2026-12-31T18:23:00Z"), "2027-01-04T09:00");
on("loppiaisen aatto -> to 7.1.", t("2027-01-05T18:23:00Z"), "2027-01-07T09:00");
on("kiirastorstai -> pääsiäisen yli ti 30.3.", t("2027-03-25T18:23:00Z"), "2027-03-30T09:00");
on("tavallinen arki-ilta -> huominen", t("2026-11-10T18:23:00Z"), "2026-11-11T09:00");
on("arkiaamu ennen yhdeksää -> sama päivä", t("2026-11-10T04:23:00Z"), "2026-11-10T09:00");
on("perjantai-ilta -> maanantai", t("2026-11-13T18:23:00Z"), "2026-11-16T09:00");
let virhe = ""; try { lueFiHolidays("<html></html>"); } catch (e) { virhe = e.message; }
on("puuttuva fiHolidays kaataa testin eikä ohita pyhiä hiljaa", /ei löydy/.test(virhe), true);
if (fail) { console.log(`${fail} FAIL`); process.exit(1); }
