// Smoken hakupäivä: seuraava arkipäivä klo 09.00 Suomen aikaa, viikonloput ja pyhät ohittaen.
// 24.12.2026 ajo haki joulupäivää: Rovaniemi ja Inkoo jäivät ilman reittejä, vaikka sovellus oli kunnossa (#233).
// Pyhät luetaan sovelluksen omasta fiHolidays-funktiosta (index.html), jotta laskentaa ei ole kahtena.
const fs = require("fs");
const path = require("path");

const p2 = n => String(n).padStart(2, "0");
const isoOf = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

function lueFiHolidays(html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8")) {
  const m = /\nfunction fiHolidays\(year\) \{[\s\S]*?\n\}\r?\n/.exec(html);
  if (!m) throw new Error("hakuaika: fiHolidays-funktiota ei löydy index.html:stä");
  return new Function("isoOf", `const _holCache = {};${m[0]}return fiHolidays;`)(isoOf);
}

function searchTimeHelsinki(nyt = new Date(), fiHolidays = lueFiHolidays()) {
  const helNow = new Date(nyt.toLocaleString("en-US", { timeZone: "Europe/Helsinki" }));
  const d = new Date(helNow);
  d.setHours(9, 0, 0, 0);
  if (d <= helNow) d.setDate(d.getDate() + 1);
  while (d.getDay() === 0 || d.getDay() === 6 || fiHolidays(d.getFullYear()).has(isoOf(d))) d.setDate(d.getDate() + 1);
  return `${isoOf(d)}T09:00`;
}

module.exports = { searchTimeHelsinki, lueFiHolidays };
