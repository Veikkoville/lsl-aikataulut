# Auto-kehityksen backlog

Tehtävät, jotka `auto-kehitys`-workflow (`.github/workflows/auto-kehitys.yml`) saa tehdä
itsenäisesti: yksi tehtävä per ajo, aina haaralle ja PR:ksi, ei koskaan suoraan masteriin.
Järjestys: lukitut rivit ensin, sitten suurin piste (`docs/TUOTEPERIAATTEET.md`, Pisteet ja
mittari). Kirjoita tehtävä niin, että se on rajattu (yksi asia, yksi
tiedosto tai kaksi) ja todennettavissa (mitä pitää näkyä tai mikä testi vihertyy).

Mitä tänne EI laiteta: hinnat, myyntitekstit, CONFIGS-muutokset ilman feedimittausta,
sw.js-cacheversio, mikä tahansa deploy.

## Signaalit

Havainnot asiakkailta, tapaamisista ja vahdeista, joita ei ole vielä muutettu tehtäviksi.
Ylläpitäjä kirjaa ne tänne lyhyesti: kuka-tyyppi, mitä tarvittiin ja kuukausi. Repo on julkinen,
joten ei kuntien eikä henkilöiden nimiä, ei tarkkoja päivämääriä, ei sitaatteja eikä hintoja.
Agentti muuttaa niistä backlog-rivejä kun Avoimet on tyhjä ja merkitsee käytetyn signaalin
"→ backlog <pvm>".

- 2026-08, kaupungin joukkoliikennetiimi tapaamisessa: pysäkkijuliste on heillä A4 ja siihen
  halutaan mahdollisimman paljon tietoa yhdelle arkille; he eivät tarjoa nyt painettavaa lainkaan.
  (Yhden arkin A4 tehty 27.8.; 2.9. rakennettu uusiksi tunti × linja -matriisiksi, 8 linjaa 12 pt:llä
  yhdellä arkilla. → tehty 2.9.)
- 2026-09, useampi kaupunki peräkkäin vertasi palvelua omaan reittioppaaseensa ja piti niitä
  pitkälti samanlaisina. Ensimmäinen ruutu oli A→B-haku, ja ostaja luokitteli palvelun sen mukaan.
  (→ tehty 2.9.: layer-kaupungin etusivu avaa julisteet, vihot,
  tiskin ja muutosvahdin; A→B alimpana. Muutosvahti (tests/muutosvahti.js + tulostekeskuksen välilehti)
  vastaa kysymykseen jota reittiopas ei tee: mitkä julisteet pitää tulostaa uudelleen.)
- 2026-08, kaupunki jossa ei ole reaaliaikadataa: livekartta näytti tyhjää. (→ backlog 28.8.,
  tehty PR #3.)
- 2026-08, kaupungin tekninen johto: kysyivät, missä data sijaitsee ja mitä tapahtuu jos
  toimittaja katoaa. Tuotteen on kestettävä tämä kysymys ilman erillistä paperia.
  (→ backlog 2026-08-29.)
- 2026-08, kaupungin joukkoliikennetiimi: pyysivät ryhmäkuljetusten tilausten käsittelyä
  (koulut ja päiväkodit varaavat auton, törmäystarkistus) ja palveluliikenteen kuljettajanäkymää
  (kuljettaja näkee päivän tilaukset). Kaupunki lähettää tarkemmat tiedot sähköpostilla.
  **Ei agentin tehtäväksi**: tämä on oma moduuli (ks. TUOTEPERIAATTEET.md), jonka rajaus ja
  tietosuoja päätetään ihmisen kanssa; kun tiedot tulevat, ylläpitäjä kirjoittaa osatehtävät
  Avoimet-listaan ja agentti toteuttaa ne yksi kerrallaan.

Markkinasignaalit tulevat HILMAn ennakoivista ilmoituksista (tietopyynnöt ja
markkinavuoropuhelut). Agentti käsittelee ne samoin kuin tapaamisista kirjatut signaalit.

- 2026-08, markkinasignaali (HILMAn ennakoivat ilmoitukset, 3 eri hankintayksikköä 2022-2026): kuntien tietopyynnöissä ja markkinavuoropuheluissa toistuu aihe: tapahtuma- ja harrastuskalenterit kuntalaisille. Osuu tuotteeseen: Kalenteri (sama moottori, toinen data).
- 2025-05, markkinasignaali (HILMAn ennakoivat ilmoitukset, 2 eri hankintayksikköä 2025): kuntien tietopyynnöissä ja markkinavuoropuheluissa toistuu aihe: ulko- ja sisätiloihin sijoitettavat infonäytöt ja niiden sisältö. Osuu tuotteeseen: Reittari, monitorinäkymä.
- 2023-12, markkinasignaali (HILMAn ennakoivat ilmoitukset, 2 eri hankintayksikköä 2021-2023): kuntien tietopyynnöissä ja markkinavuoropuheluissa toistuu aihe: aikataulu- ja pysäkkitiedon jakaminen pysäkkinäytöille. Osuu tuotteeseen: Reittari.
- 2026-08, markkinasignaali (sama hankintayksikkö kysynyt 2 kertaa, vuosina 2023 ja 2026): aihe ei ole ratkennut ostolla, eli tarjonta ei ole kelvannut. Aihe: tapahtuma- ja harrastuskalenterit kuntalaisille. Osuu tuotteeseen: Kalenteri (sama moottori, toinen data).
- 2026-09, kilpailusignaali (HILMAn ratkaisuilmoitus): julkisomisteinen yhtiö osti erillisenä kauppana aiheen: aikataulu- ja pysäkkitiedon jakaminen pysäkkinäytöille. Osuu tuotteeseen: Reittari.
- 2025-09, kilpailusignaali (HILMAn ratkaisuilmoitus): hyvinvointialue osti erillisenä kauppana aiheen: ulko- ja sisätiloihin sijoitettavat infonäytöt ja niiden sisältö. Osuu tuotteeseen: Reittari, monitorinäkymä.

Säädösvahdin rivit ovat kysymyksiä ihmiselle seurattujen säädösten ja ohjeiden muutoksista
(hilma-monitori lisää ne viikoittain PR:nä). Ne eivät ole kehitystehtäviä: lakiin nojaavaa sääntöä ei
muuteta ennen kuin ihminen on vahvistanut muutoksen, ja [juristiportti]-kysymys vaatii juristin.

- 2026-12, säädösvahti: onko tekoälyasetus (EU) 2024/1689 muuttumassa (komission muutosehdotus 52026PC1184); koskeeko se tuotteen Reittari sääntöä konekäännöksen merkintä käyttäjälle, käännös laitteen omalla rajapinnalla (index.html mtTranslate)? kysymys ihmiselle, ei kehitystehtävä: sääntöä ei muuteta ennen kuin ihminen on vahvistanut muutoksen.

## Avoimet

- [x] index.html: rivien noin 12957 ja 12985 merkkijonoissa on oikea NUL-tavu lainausmerkkien välissä
      (`(r.shortName || "") + "<NUL>" + kilpi` ja `(L.route.shortName || "") + "<NUL>" + L.headsign`).
      Korvaa tavu lähdekoodissa escape-merkinnällä `\u0000`, jolloin ajonaikainen avain pysyy samana.
      Tee korvaus node-skriptillä (Edit-työkalu ei välttämättä osu NUL-merkkiin). Syy: NUL-tavun takia
      ripgrep ja Grep-työkalu pitävät index.html:ää binäärinä ja ohittavat sen koko repon haussa
      (`rg -c deskHomeStop .` ei listaa index.html:ää, vaikka osumia on 27). Lisää
      tests/tiedostohygienia.test.js: lukee `git ls-files` -listan (tai argumenttina annetut tiedostot), ohittaa
      png/pdf/woff/woff2/ttf/otf/ico/jpg/mp3, ja kaatuu jos tekstitiedostossa on NUL-tavu; lisää se
      tests/package.json:n test-ketjun alkuun. Todennus: `node tests/tiedostohygienia.test.js` = 0;
      sama testi argumentilla, joka osoittaa NUL-tavun sisältävään väliaikaiseen tiedostoon = 1 (mutaatiotodiste
      PR:n runkoon, tiedosto poistetaan); `git diff --stat` näyttää index.html:ssä 2 muutettua riviä;
      `node --check` pääskriptille. (auditointi 2026-10-08, lähde: koodi) (PR, 2026-10-09)
- [x] index.html + worker/worker.js: analytiikan `search_fail` ei saa välittää vapaata tekstiä, josta voi
      tunnistaa henkilön. Nyt `bindUnifiedSearch` (rivi noin 11324) lähettää tuloksettoman haun tekstin
      `track("search_fail", q)` 80 merkkiin asti, joten esimerkiksi kotiosoite tallentuu analytiikkaan.
      Lisää index.html:ään puhdas funktio `searchSignal(q)`: trimmaa ja muuttaa pienaakkosiksi, ja palauttaa
      tekstin vain jos se on enintään 40 merkkiä eikä sisällä @-merkkiä eikä numeroa (poikkeus: koko teksti on
      pelkkä linjatunnus, `/^[0-9]{1,3}[a-zåäö]?$/`); muuten luokan `"[sposti]"`, `"[numero]"` tai `"[pitka]"`
      tässä järjestyksessä. Kutsu `track("search_fail", searchSignal(q))`. Worker: `buildTrackEvent` soveltaa
      samaa sääntöä tyyppiin `search_fail` (vaikuttaa vasta worker-deployn jälkeen, ihmisen lupa); päivitä
      worker/push-logic.test.js:n rivi noin 484 (200 merkin arvo -> `"[pitka]"`). Korjaa `track()`-funktion
      yläpuolinen kommentti vastaamaan sääntöä. Todennus: push-logic.test.js:ään rivit: "Kotikatu 12" ->
      "[numero]", "Kauppatori" -> "kauppatori", "22K" -> "22k", 41 merkkiä -> "[pitka]", "a@b.fi" -> "[sposti]";
      `cd worker && npm test` = 0; smokessa `page.evaluate(() => searchSignal("Kotikatu 12"))` = "[numero]" ja
      `searchSignal("Kauppatori")` = "kauppatori"; `node --check` pääskriptille. (auditointi 2026-10-08,
      lähde: koodi; periaate tarkennettu TUOTEPERIAATTEET.md:ssä 2026-10-08) (PR, 2026-10-10)
- [x] index.html: näkymän vaihto vie sivun alkuun ja siirtää fokuksen näkymän otsikkoon. Nyt `route()`
      (rivi noin 25726) piirtää uuden näkymän, mutta vieritys jää ennalleen (mittaus tuotannosta: scrollY 1367
      ennen ja jälkeen, otsikko -1228 px) ja fokus jää BODYyn; koodissa ei ole yhtään `scrollTo(0`. Kun hash-polun
      ensimmäinen tai toinen osa muuttuu (ei saman näkymän automaattipäivityksessä eikä pelkän query-parametrin
      muutoksessa), kutsu piirron jälkeen `window.scrollTo(0, 0)` ja siirrä fokus `#app`in ensimmäiseen `h1`- tai
      `h2`-otsikkoon (`tabindex="-1"`, `focus({ preventScroll: true })`). Todennus: smoke-lisäys Lahden lohkoon:
      etusivulla `window.scrollTo(0, 1500)`, vaihda hash linjasivulle, odota otsikko, assertoi `scrollY < 50` ja
      `document.activeElement.matches("#app h1, #app h2")`. Assertoi rakennetta, ei UI-tekstiä.
      (auditointi 2026-10-08, lähde: tuotantomittaus + koodi)
      Pisteet: arvo 3/3 · kiire 1/3 · työ S · myynti 1/3 = 8
      Mittari: smoke-tarkistus näkymän vaihdosta (scrollY alle 50 ja fokus #app-otsikossa) vihreä CI:ssä; käytöstä ei
      ole mitattavaa · tarkistus 2026-11-10 (pisteet ja mittari: CoS 10.10.) (PR, 2026-10-15)
- [x] index.html: `aria-live` pois `<main id="app">`:sta (rivi noin 2717). Nyt ruudunlukija lukee koko sivun
      jokaisessa siirtymässä (linjasivulla 10 769 merkkiä) ja pysäkin lähtötaulukon 30 sekunnin välein. Lisää
      `<main>`in ulkopuolelle `<div id="srStatus" class="sr-only" role="status" aria-live="polite"></div>`
      (`.sr-only` on jo olemassa) ja funktio `announce(teksti)`, joka kirjoittaa siihen. `route()` kutsuu
      `announce`a näkymän otsikolla, kun näkymä vaihtuu; lähtötaulukon automaattipäivitys ei kutsu sitä.
      Todennus: smoke-lisäys: `#app` ei sisällä `aria-live`-attribuuttia, `#srStatus` on olemassa ja sen teksti on
      linjasivulle siirtymisen jälkeen ei-tyhjä; PR:n runkoon maininta, mistä kohdasta automaattipäivitys kulkee ja
      ettei se kutsu `announce`a. (auditointi 2026-10-08, lähde: koodi + tuotantomittaus)
      Pisteet: arvo 3/3 · kiire 1/3 · työ S · myynti 1/3 = 8
      Mittari: smoke-tarkistus (#app ilman aria-live-attribuuttia, #srStatus ei-tyhjä linjasivulla) vihreä CI:ssä
      · tarkistus 2026-11-10 (pisteet ja mittari: CoS 10.10.) (PR, 2026-10-21)
- [x] index.html: rajapintavirheet selkokielisiksi ja toipuviksi. Nyt `throw new Error(t("errApi") + "HTTP " +
      res.status)` (rivi noin 8108) näkyy käyttäjälle muodossa "Rajapintavirhe: HTTP 429", verkkovirhe
      englanniksi "Failed to fetch", eikä uusintaa ole. Tee: (1) GraphQL-haulle 8 s aikakatkaisu
      `AbortController`illa; (2) yksi automaattinen uusinta 2 s viiveellä tiloille 429, 502, 503, 504 ja
      aikakatkaisulle; (3) käyttäjälle uusi käännösteksti fi/sv/en ("Aikataulutietoja ei juuri nyt saada. Yritä
      hetken päästä uudelleen." tai vastaava) ja painike "Yritä uudelleen" (luokka `err-retry`), joka piirtää
      näkymän uudelleen; tekninen tila vain `console.warn`iin; (4) Asetukset-linkki pois virhenäkymästä.
      Offline-tilan nykyinen toiminta (välimuistin data) ei saa muuttua. Todennus: smoke-lisäys:
      `page.setRequestInterception` vastaa proxyn GraphQL-pyyntöihin 503, avaa pysäkkisivu, odota `.err-retry`,
      assertoi ettei näkyvässä tekstissä ole merkkijonoja "HTTP" eikä "Failed"; poista interceptio, klikkaa
      `.err-retry`, odota lähtötaulukko. Palauta interceptio pois lohkon lopussa (smoke on tilallinen).
      (auditointi 2026-10-08, lähde: tuotanto + koodi)
      Pisteet: arvo 3/3 · kiire 1/3 · työ M · myynti 1/3 = 7
      Mittari: smoke-tarkistus (vastaus 503 -> .err-retry, näkyvässä tekstissä ei HTTP eikä Failed, uusinta palauttaa
      lähdöt) vihreä CI:ssä · tarkistus 2026-11-10 (pisteet ja mittari: CoS 10.10.) (PR, 2026-10-28)
- [x] index.html: kuntalaisnäkymän (`APP_MODE === "resident"`) etusivulla ei näytetä henkilöstön reittejä.
      Nyt `homeToolGroupsHtml` (rivi noin 11751) näyttää linkit "Tulosteet ja näytöt" (`#/tulosteet/...`) ja
      `#/uusintapainatus`, mutta `route()` (rivi noin 25737) ohjaa `STAFF_ROUTES`-reitit kuntalaistilassa
      etusivulle, joten linkit ovat kuolleita. Suodata `homeToolGroupsHtml`:ssä pois linkit, joiden reitin
      ensimmäinen osa on `STAFF_ROUTES`issa, kun `APP_MODE === "resident"`. Henkilöstötila ei muutu. Todennus:
      smoke-lisäys kuntalaistilassa: etusivun `a[href^="#/"]`-linkeistä yhdenkään ensimmäinen polkuosa ei ole
      `STAFF_ROUTES`issa (lue joukko sivulta `page.evaluate`illa); henkilöstötilassa linkit ovat yhä mukana.
      (auditointi 2026-10-08, lähde: tuotantoklikkaus + koodi)
      Pisteet: arvo 2/3 · kiire 1/3 · työ S · myynti 1/3 = 6
      Mittari: smoke-tarkistus kuntalaistilan etusivusta (0 linkkiä STAFF_ROUTES-reitteihin, henkilöstötilassa linkit
      mukana) vihreä CI:ssä · tarkistus 2026-11-10 (pisteet ja mittari: CoS 10.10.) (PR, 2026-11-21)
- [x] tests/smoke.test.js: saavutettavuuden perustarkistus ilman uusia riippuvuuksia. Uusi apufunktio
      `a11yPerus(page, label)` laskee näkyvästä DOMista: (1) `input`, `select` ja `textarea` ilman saavutettavaa
      nimeä (label[for], ympäröivä label, aria-label, aria-labelledby), (2) `button` ja `a[href]` ilman tekstiä tai
      aria-labelia, (3) `img` ilman `alt`-attribuuttia, (4) toistuvat `id`:t, (5) `<html lang>` vastaa
      käyttöliittymän kieltä. Aja Lahden etusivulle, pysäkkisivulle, linjasivulle, palvelutiskille ja
      tulostekeskukseen; FAIL listaa enintään 5 rikkojaa selektoreineen. Assertoi rakennetta, ei UI-tekstiä.
      Jos nykyinen sivu rikkoo jotain ja korjaus on alle 30 riviä, korjaa index.html:ssä samassa PR:ssä; muuten
      kirjaa rikkojat PR:n runkoon ja jätä kyseinen kohta INFO-tasolle. Todennus: `node --check
      tests/smoke.test.js`; CI:n smoke näyttää viisi uutta OK-riviä tai INFO-rivit rikkojineen.
      (auditointi 2026-10-08, lähde: TUOTEPERIAATTEET "Saavutettavuus on osa määritelmää"; smokessa 0 axe-ajoa)
      Pisteet: arvo 2/3 · kiire 1/3 · työ M · myynti 1/3 = 5
      Mittari: a11yPerus-rikkojien määrä viidessä näkymässä CI:n smoke-lokissa (tavoite 0, muuten INFO-rivit PR:ssä)
      · tarkistus 2026-12-10 (pisteet ja mittari: CoS 10.10.) (PR, 2026-11-25)
- [x] index.html: julisteen ja vihkon alaviite kertoo seuraavan koulujen loma-ajan, jolloin koulupäivien vuorot eivät aja.
      Nyt juliste sanoo "Ma-Pe · koulupäivinä" (rivi noin 8608), mutta ei sitä, milloin seuraava loma on (esim. syysloma
      19.-23.10.). Lisää puhdas funktio `lomajaksot(paivat)`, joka saa listan arkipäivistä (seuraavat 90 päivää), joina
      pysäkin koulupäivävuorot eivät aja, ja palauttaa yhtenäiset jaksot (`[{alku, loppu}]`, viikonloppu ei katkaise
      jaksoa). Päivät lasketaan feedistä samalla koulupäivä-luokituksella, jota juliste jo käyttää. Alaviite fi/sv/en:
      "Koulujen loma-aikoina (seuraava 19.-23.10.) osa vuoroista ei aja." Jos jaksoa ei löydy, alaviitettä ei näytetä.
      Todennus: smokessa `page.evaluate` syöttää `lomajaksot`ille kiinteän päivälistan (ma-pe 19.-23.10. + ma 26.10.) ja
      odottaa kahta jaksoa; julisteen tulostenäkymässä alaviitteen elementti on olemassa Lahden testipysäkillä, jolla on
      koulupäivävuoroja, tai PR:n runkoon perustelu miksi ei. (tuotekehityksen kärki 2026-10-08, P1, lähde: auditointi)
      Pisteet: arvo 3/3 · kiire 3/3 · työ M · myynti 1/3 = 9
      Mittari: smoke-tarkistus (lomajaksot kiinteällä päivälistalla, alaviite Lahden testipysäkin julisteessa) vihreä
      CI:ssä; tuotannon julisteessa näkyy seuraava loma ennen joululomaa (käsin tulostenäkymästä)
      · tarkistus 2026-11-10 (pisteet ja mittari: CoS 10.10.) (PR, 2026-10-13)
- [x] index.html: sama poikkeuskooste kuntalaisen etusivulle ja monitoriin. Käytä edellisen rivin `lomajaksot`-funktiota:
      kun seuraava jakso alkaa 14 päivän sisällä, näytä etusivulla ja `#/monitori`-näkymässä yksi rivi fi/sv/en ("Syysloma
      19.-23.10.: osa vuoroista ei aja"), joka linkittää pysäkin tai linjan aikatauluun. Ei näytetä, jos jaksoa ei ole.
      Todennus: smokessa jakso pakotetaan sivulle (`window.__lomaTesti = [{alku, loppu}]` tai vastaava testikoukku) ja
      odotetaan rivin elementti etusivulla ja monitorissa; ilman koukkua ja ilman jaksoa elementtiä ei ole.
      (tuotekehityksen kärki 2026-10-08, P1, lähde: auditointi; edellyttää edellistä riviä)
      Pisteet: arvo 3/3 · kiire 3/3 · työ L · myynti 1/3 = 8
      Mittari: smoke-tarkistus (testikoukulla pakotettu jakso näkyy etusivulla ja monitorissa, ilman jaksoa ei) vihreä
      CI:ssä; tuotannossa rivi näkyy etusivulla ja monitorissa 14 päivää ennen joululomaa (käsin)
      · tarkistus 2026-12-10 (pisteet ja mittari: CoS 10.10.) (PR, 2026-10-23)
- [x] index.html: perutut vuorot näkyviin. Lähtökyselyt eivät pyydä `realtimeState`a (auditointi: 0 osumaa lähtökyselyissä).
      Lisää kenttä pysäkin ja monitorin lähtökyselyihin, ja kun `realtimeState === "CANCELED"`, näytä lähtö yliviivattuna
      sanalla "Peruttu" (fi/sv/en, ruudunlukijalle tekstinä, ei pelkkä yliviivaus). Tulosteisiin ei muutosta. Todennus:
      smokessa `page.setRequestInterception` palauttaa yhden lähdön `realtimeState: "CANCELED"` -tilassa ja tarkistaa, että
      rivillä on peruttu-luokka ja sr-teksti; muut rivit ennallaan. Palauta interceptio lohkon lopussa. (tuotekehityksen kärki 2026-10-08, P1, lähde: auditointi)
      Pisteet: arvo 3/3 · kiire 1/3 · työ M · myynti 1/3 = 7
      Mittari: smoke-tarkistus (CANCELED-lähdöllä peruttu-luokka ja sr-teksti, muut rivit ennallaan) vihreä CI:ssä
      · tarkistus 2026-11-10 (pisteet ja mittari: CoS 10.10.) (PR, 2026-10-31)
- [ ] index.html: muutosvahti näyttää, mitä muuttui. Nyt muutosvahti kertoo, mikä juliste vanhenee ja milloin, mutta ei
      eroa. Tarkista ensin, mitä muutosvahdin data (`changeWatchPromise`, `docs/muutosvahti/`) sisältää. Jos lähtöajat tai
      tiivisteen lähdeaineisto ovat datassa, näytä pysäkin muutosrivillä enintään 5 eroa ("linja 4 klo 7.34 -> 7.36",
      "linja 24 uusi lähtö 6.02", "linja 3 klo 22.10 poistuu"). Jos ero vaatii muutosvahdin ajon muuttamista tiedostossa,
      joka ei ole sallittujen listalla, älä koodaa: kirjaa "⚠️ EHDOTUS" tämän rivin alle ja lopeta. Todennus: smoke-lisäys
      vakioaineistolla (malli tests/smoke.test.js:1089, `changeWatchPromise`), eroluettelon elementti näkyy ja sisältää
      odotetut rivit rakenteena. (tuotekehityksen kärki 2026-10-08, P2, lähde: auditointi)
      Pisteet: arvo 2/3 · kiire 1/3 · työ L · myynti 1/3 = 4
      Mittari: muutosvahdin seuraavassa ajossa (muutosvahti-työnkulku, docs/muutosvahti/) muuttuneen pysäkin rivillä
      on eroluettelo tuotannossa (demo.reittari.fi) · tarkistus 2026-12-10 (pisteet ja mittari: CoS 10.10., tarkennettu 26.11.)
      Oikea data: kahdella oikealla muuttuneella pysäkillä (vilkas ja hiljainen) jokainen näytetty ero löytyy kahden
      peräkkäisen muutosvahtiajon datasta (docs/muutosvahti/<kaupunki>.json, git-historia) tai feedistä samalle päivälle.
- [x] (PR, 2026-11-27) index.html + tests/smoke.test.js: julisteen laatuvahti ennen painoa. Auditointi: iso solmupysäkki tulostuu 3 sivuna,
      minuutit 8 pt ja sivu 1 alkaa "jatkuu"-otsakkeella. Korjaa: ensimmäisellä sivulla ei "jatkuu"-otsaketta. Smokeen
      tarkistus print-mediassa (`page.emulateMediaType("print")`) Lahden suurimmalle testipysäkille: (1) ensimmäisen sivun
      alussa ei ole jatkuu-otsakkeen luokkaa, (2) minuuttisolujen laskettu fonttikoko on vähintään 10,67 px (8 pt),
      (3) yhtään tyhjää sivua ei synny (jokaisessa sivulohkossa on vähintään yksi aikarivi). Assertoi rakennetta.
      (tuotekehityksen kärki 2026-10-08, P2, lähde: auditointi)
      Pisteet: arvo 3/3 · kiire 1/3 · työ M · myynti 1/3 = 7
      Mittari: prod-smoke tuotantoa vasten (sama print-median tarkistus Lahden suurimmalle pysäkille) vihreä
      viikkoajossa · tarkistus 2026-11-10 (pisteet ja mittari: CoS 10.10., tarkennettu 26.11.)
      Oikea data: Lahden suurin ja keskikokoinen pysäkki (depsNear) PDF:ksi koossa A4 ja A2 (`node tests/mittaa.cjs`,
      tulostaPdf): sivumäärä, sivun 1 alku ilman jatkuu-otsaketta ja jokaisella sivulla vähintään yksi aikarivi.
  - ⚠️ EHDOTUS/KYSYMYS (agentti 2026-11-03): "jatkuu"-merkintä lisätään funktiossa `markPosterContinuations`
    (index.html noin rivi 12741) jokaiselle rivilukuun alkavalle päivälohkolle, jonka alareuna ylittää arkin
    (`row.bottom - pageStart > POSTER_SHEET_PX`); vain `data-large="1"` ohittaa ensimmäisen rivin. Ensimmäinen
    lohko saa siis "jatkuu" silloin, kun se ei mahdu sivulle 1 ja `break-inside: avoid` siirtää sen sivulle 2, jolloin
    sivu 1 jää pelkäksi otsikoksi (kohta 3, tyhjä sivu). Ilman selainta en voi mitata, kumpaa auditointi tarkoitti:
    (a) ensimmäinen lohko jää sivulle 1 ja saa silti "jatkuu"-rivin, vai (b) lohko siirtyy sivulle 2. Korjaus on
    eri: (a) ohita ensimmäinen rivi aina, (b) pienennä tai jaa ensimmäinen lohko, ettei sivu 1 jää tyhjäksi. Kerro
    pysäkki ja tuloste (sivumäärä ja mikä sivu alkaa "jatkuu"-rivillä), niin rivi voidaan jakaa kahdeksi tehtäväksi.
  - VASTAUS (CoS 2026-11-26): mittaa itse. Agentilla on nyt selain: `node tests/mittaa.cjs /tmp/mittaus.cjs` ja
    tulostaPdf (ohje tiedoston alussa). Tulosta Lahden suurin pysäkki (docs/muutosvahti/lahti.json, suurin depsNear,
    26.11. Kansanopisto E Lahti:103614: A4 6 arkkia, A2 5 arkkia) ja lue PDF:stä, mikä sivu alkaa "jatkuu"-rivillä
    ja onko sivu 1 pelkkä otsikko. Tilanne (a) -> korjaus (a), tilanne (b) -> korjaus (b). Mittaus PR:n runkoon.
- [x] (vaihe 1 tehty: reitti, pysäkit ilman linjoja ja ilman tunnusta, CSV; loput vaiheet alla) index.html: datan laaturaportti kunnalle henkilöstönäkymään (uusi reitti `#/laatu`, lisää `STAFF_ROUTES`iin).
      Listaa feedistä: (1) pysäkit, joilta ei lähde yhtään vuoroa seuraavan 7 päivän aikana, (2) pysäkit, joiden kaikki
      vuorot vain saapuvat (pickupType NONE) mutta nimi on sama kuin lähtöpysäkillä (esim. Kauppatori A), (3) kaksikielisessä
      kaupungissa pysäkit ilman ruotsinkielistä nimeä. Jokaisesta pysäkin nimi, tunnus ja linkki pysäkkisivulle sekä
      CSV-vienti. Kyselyt eräinä, ettei Digitransit-kiintiö kuormitu (enintään 1 kysely sekunnissa). Todennus: smoke
      henkilöstötilassa: `#/laatu` aukeaa, kolme osiota on olemassa (voivat olla tyhjiä) ja CSV-nappi on olemassa;
      kuntalaistilassa reitti ohjaa etusivulle. (tuotekehityksen kärki 2026-10-08, P3, lähde: auditointi)
      Pisteet: arvo 2/3 · kiire 1/3 · työ L · myynti 1/3 = 4
      Mittari: #/laatu-näkymän avaukset (view-tapahtuma laatu, admin-tilasto Analytics Enginestä) ja smoke-tarkistus
      vihreä CI:ssä · tarkistus 2026-12-10 (pisteet ja mittari: CoS 10.10.) (PR, 2026-10-22; kärkivuoro, vaihe 1)
- [x] index.html: laaturaportti vaihe 2, pysäkit ilman lähtöjä. Lisää `#/laatu`-näkymään (`viewQuality`, `laatuRaportti`)
      osio pysäkeistä, joilta ei lähde yhtään vuoroa seuraavan 7 päivän aikana. Haku erinä (enintään 1 kysely sekunnissa,
      esim. `stoptimesWithoutPatterns(numberOfDepartures: 1, startTime, timeRange)` 50 pysäkin erissä), osio täydentyy
      etenemisen mukaan ja virhe kertoo osion jääneen kesken. Todennus: smoke: `laatuRaportti` saa kolmannen kentän
      (`eiLahtoja`) kiinteällä aineistolla; Lahden `#/laatu`-sivulla osio on olemassa. (laaturaportin vaihe 1, 2026-10-22)
      Pisteet: arvo 2/3 · kiire 1/3 · työ M · myynti 1/3 · uutuus 2/2 = 7
      Mittari: smoke-tarkistus (eiLahtoja-kenttä ja osio) vihreä CI:ssä · tarkistus 2026-12-10 (PR, 2026-10-27; kärkivuoro)
- [x] index.html: laaturaportti vaihe 3, saapuvien pysäkit ja ruotsinkieliset nimet. Lisää osiot: (a) pysäkit, joiden kaikki
      vuorot vain saapuvat mutta joilla on sama nimi kuin lähtöpysäkillä (esim. Kauppatori A); (b) kaksikielisessä
      kaupungissa pysäkit, joiden `name(language: "sv")` on sama kuin suomenkielinen nimi. Todennus: smoke kiinteällä
      aineistolla; osiot ovat sivulla. (laaturaportin vaihe 1, 2026-10-22; edellyttää vaihetta 2)
      Pisteet: arvo 2/3 · kiire 1/3 · työ M · myynti 1/3 · uutuus 2/2 = 7
      Mittari: smoke-tarkistus (osioiden luokittelu kiinteällä aineistolla) vihreä CI:ssä · tarkistus 2026-12-10 (PR, 2026-10-30; kärkivuoro)
- [x] index.html: tiskin pysäkkihaku järjestää lähtöjä tarjoavat pysäkit ensin. Auditointi: Kauppatori-haun ensimmäinen osuma
      on pelkkien saapuvien pysäkki, ja Enterin jälkeen näkyy "Ei tulevia lähtöjä". Järjestä osumat niin, että pysäkit,
      joilta lähtee vuoroja, tulevat ensin; saapuvien pysäkin kohdalla kerro "Päätepysäkki: lähdöt pysäkiltä X" ja linkki.
      Todennus: smoke tiskillä Lahden "Kauppatori"-haulla: ensimmäinen osuma ei ole saapuvien pysäkki (tarkista
      rakenteesta, ei tekstistä). (tuotekehityksen kärki 2026-10-08, P3, lähde: auditointi)
      Pisteet: arvo 3/3 · kiire 1/3 · työ M · myynti 1/3 = 7
      Mittari: smoke-tarkistus (tiskin Kauppatori-haun ensimmäinen osuma on lähtöpysäkki, rakenteesta) vihreä CI:ssä
      · tarkistus 2026-11-10 (pisteet ja mittari: CoS 10.10.) (PR, 2026-11-04)
- [x] index.html: julisteiden jakelutieto tulostekeskukseen. Weaselin generaattori antaa jakelutiedon (koko pysäkeittäin,
      määrät ja painojärjestys); Reittarissa on vain uusintapainatuslista. Lisää tulostekeskuksen julisteosioon CSV-vienti:
      pysäkin tunnus, nimi, ehdotettu koko (A4, A3 tai A2 sivumäärän ja linjojen määrän mukaan, säännöt koodin
      kommenttiin), sivumäärä, painojärjestys (alueittain tai linjoittain) ja muuttunut-sarake muutosvahdista. Todennus:
      smokessa CSV-napin tuottama sisältö luetaan `page.evaluate`illa: otsikkorivi oikein ja vähintään yksi datarivi.
      (tuotekehityksen kärki 2026-10-08, P4, lähde: auditointi)
      Pisteet: arvo 2/3 · kiire 1/3 · työ M · myynti 1/3 = 5
      Mittari: smoke-tarkistus (CSV:n otsikkorivi ja vähintään yksi datarivi) vihreä CI:ssä
      · tarkistus 2026-12-10 (pisteet ja mittari: CoS 10.10.) (PR, 2026-11-26)
- [x] index.html: saavutettavuus, näppäimistö ja ruudunlukija. (1) "Siirry sisältöön" -ohituslinkki ensimmäiseksi
      fokusoitavaksi; (2) reittihaun ja hakukentän fokus 3 px renkaaksi kuten muualla (nyt `outline:none`, rivit noin 1879
      ja 2007); (3) reaaliaikamerkille "●" tekstivastine (`sr-only` "reaaliaikainen" + `aria-hidden` merkille, rivit noin
      11627, 11660, 13731). Todennus: smoke: ensimmäinen Tab vie ohituslinkkiin, hakukentän `:focus`-tilan outline- tai
      box-shadow-leveys on vähintään 2 px, reaaliaikamerkin vieressä on sr-only-elementti. (tuotekehityksen kärki 2026-10-08, P5, lähde: auditointi)
      Pisteet: arvo 3/3 · kiire 1/3 · työ M · myynti 1/3 = 7
      Mittari: smoke-tarkistus (ensimmäinen Tab ohituslinkkiin, hakukentän fokus vähintään 2 px, reaaliaikamerkillä
      sr-teksti) vihreä CI:ssä · tarkistus 2026-11-10 (pisteet ja mittari: CoS 10.10.) (PR, 2026-11-06)
- [x] index.html: saavutettavuus, kapea näyttö. Suurimmalla tekstikoolla 320 px:ssä lähtötaulukko `table.deps` ei saa
      vieriä vaakasuunnassa (WCAG 1.4.10): pinoutuva asettelu kapealla. Todennus: smoke 320 px + suurin tekstikoko:
      `document.documentElement.scrollWidth <= innerWidth`. (tuotekehityksen kärki 2026-10-08, P5, lähde: auditointi)
      Pisteet: arvo 3/3 · kiire 1/3 · työ S · myynti 1/3 · uutuus 0/2 = 8
      Mittari: smoke 320 px suurimmalla tekstikoolla vihreä CI:ssä · tarkistus 2026-11-10 (pisteet ja mittari: CoS 7.11.) (PR, 2026-11-13)
- [x] index.html: ehdotuslistojen combobox, vaihe 1 (ylläpitäjän päätös 2026-11-07, vaihtoehto a). Jaa tiskin haun combobox-
      apufunktio (rivi noin 21159) ja siirrä `bindPlaceInput` (rivi noin 17666) siihen etusivun lähtö- ja määränpääkentässä:
      fokus pysyy kentässä, `aria-activedescendant`, lista `role="listbox"`, rivit `role="option"`. Muut kentät säilyvät
      ennallaan tässä vaiheessa. Todennus: smoke etusivulla: kentällä `role="combobox"`, listalla `role="listbox"` kun
      ehdotuksia näkyy, nuolinäppäimet ja Enter valitsevat ehdotuksen. (P5, lähde: auditointi)
      Pisteet: arvo 3/3 · kiire 1/3 · työ L · myynti 1/3 · uutuus 0/2 = 6
      Mittari: combobox- ja listbox-roolit ja näppäinpolku vihreänä smokessa CI:ssä · tarkistus 2026-12-07 (pisteet ja mittari: CoS 7.11.) (PR, 2026-11-24)
- [x] index.html: ehdotuslistojen combobox, vaihe 2: reittihaun lähtö- ja määränpääkenttä ja pysäkkihaut samaan apufunktioon.
      Aloita vasta, kun vaihe 1 on tuotannossa. (PR, 2026-12-02; vain reittihaun kentät `#fromInput` ja `#toInput`,
      pysäkkihaut jäävät vaiheeseen 3 alla)
      Pisteet: arvo 3/3 · kiire 1/3 · työ L · myynti 1/3 · uutuus 0/2 = 6
      Mittari: tuloksettomien hakujen osuus (search_fail suhteessa hakuihin, admin-tilasto) ei kasva 30 päivää ennen
      ja jälkeen; prod-smoke vihreä · tarkistus 2027-01-11 (pisteet ja mittari: CoS 7.11., tarkennettu 26.11.)
      Oikea data: oikeilla nimillä (Lahti "Matkakeskus" ja kaksikielisen kaupungin ruotsinkielinen nimi) jokainen kenttä
      valitsee näppäimistöllä saman pysäkin tai paikan (gtfsId tai koordinaatit) kuin ennen muutosta.
- [x] (PR, 2026-12-04) index.html: ehdotuslistojen combobox, vaihe 3: loput hakukentät (tulostekeskuksen `posterStopQ`, `rpStopQ`, `nearQ`
      ja tiskin A->B `bindDeskPlace`) ARIA-comboboxeiksi. Nämä käyttävät omaa ehdotuskoodia, joten selvitä ensin,
      voiko ne siirtää `bindPlaceInput`iin. Todennus: smoke, kuten etusivun combobox-tarkistus. (vaihe 2, 2026-12-02)
      Pisteet: arvo 3/3 · kiire 1/3 · työ M · myynti 1/3 · uutuus 0/2 = 7
      Mittari: combobox- ja listbox-roolit jokaisessa hakukentässä vihreänä smokessa CI:ssä · tarkistus 2027-01-11
- [x] (PR, 2026-12-01) worker/admin-page.js: suunnittelijan näkymä tuloksettomiin hakuihin. Tarkista ensin, mitä tilastonäkymä jo näyttää
      (`admin/api/stats`, `failedSearches`, admin-page.js rivi noin 1036). Lisää tai täydennä: 30 päivän 20 yleisintä
      tuloksetonta hakua määrineen, vertailu edelliseen 30 päivään ja CSV-vienti. Vain `searchSignal`-säännön läpäisseet
      arvot (tietosuojarivi tämän listan alussa ensin). Todennus: worker/*.test.js:ään rivi, joka tarkistaa näkymän HTML:n
      sisältävän top-listan ja CSV-napin elementit; `cd worker && npm test` = 0. (tuotekehityksen kärki 2026-10-08, P6, lähde: auditointi)
      Pisteet: arvo 2/3 · kiire 1/3 · työ M · myynti 1/3 = 5
      Mittari: tuloksettomat haut (search_fail, Analytics Engine) näkyvät admin-näkymän top 20 -listana worker-deployn
      jälkeen · tarkistus 2026-12-10 (pisteet ja mittari: CoS 10.10., tarkennettu 26.11.)
      Oikea data: näkymän top 20 -listan määrät täsmäävät admin/api/stats-rajapinnan raakavastaukseen samalta 30 päivältä
      kolmella haulla (suurin ja listan viimeinen mukana). Vaatii admin-tunnuksen: CoS mittaa katselmoinnissa.
- [x] (PR, 2026-12-05) worker/admin-page.js: häiriötiedotteen käännösehdotus. Ylläpitäjä kirjoittaa tiedotteen suomeksi; "Ehdota käännös"
      -nappi täyttää ruotsin- ja englanninkieliset kentät (titleSv, titleEn ja vastaavat kuvauskentät, rivi noin 255)
      selaimen omalla käännösrajapinnalla (`Translator`, ominaisuustunnistus), ja ihminen tarkistaa ennen tallennusta. Jos
      rajapintaa ei ole, nappia ei näytetä. Ei maksullista rajapintaa eikä palvelinpuolen käännöstä. Todennus:
      worker/*.test.js: sivun HTML sisältää napin, joka on oletuksena piilossa, ja skriptin ominaisuustunnistuksen;
      `cd worker && npm test` = 0. (tuotekehityksen kärki 2026-10-08, P7, lähde: auditointi)
      Pisteet: arvo 2/3 · kiire 1/3 · työ M · myynti 1/3 = 5
      Mittari: ei tuotantomittaria, koska käyttöä ei tilastoida (worker-testi on hyväksymiskriteeri)
      · tarkistus 2026-12-10 (pisteet ja mittari: CoS 10.10., tarkennettu 26.11.)
      Oikea data: Chromessa, jossa Translator-rajapinta on, kaksi oikeaa aiempaa häiriötiedotetta (lyhyt ja pitkä) täyttävät
      sv- ja en-kentät eivätkä tallennu ilman ihmisen hyväksyntää; Chromessa ilman rajapintaa nappia ei näy.
- [x] (vaihe 1 tehty: pysäkkikortin "Suora yhteys" -osio, `directConnections`, 5 seuraavaa lähtöä ja saapumisaika; loput alla)
      (PR, 2026-12-12; kärkivuoro) index.html: tiski vastaa suoraan yhteyteen. Asiakaspalvelija valitsee kaksi pysäkkiä (mistä, mihin) ja näkee
      seuraavat enintään 5 lähtöä linjoilla, joiden reitti kulkee molempien kautta oikeassa järjestyksessä, saapumisaikoineen
      ja tulostettavana. Vain suorat yhteydet samalla linjalla (TUOTEPERIAATTEET: ei reittiopasta, ei vaihtoja). Data vain
      feedistä, lähde näkyy. Todennus: smoke tiskillä kahdella saman Lahden linjan pysäkillä: vähintään yksi tulosrivi
      rakenteena; kahdella pysäkillä ilman yhteistä linjaa tulos on tyhjä ja kertoo ohjauksen reittioppaaseen.
      (tuotekehityksen kärki 2026-10-08, P8, lähde: auditointi)
      Pisteet: arvo 2/3 · kiire 1/3 · työ L · myynti 1/3 = 4
      Mittari: prod-smoke tiskillä tuotantoa vasten (saman linjan pysäkit -> tulosrivi, ei yhteistä linjaa -> ohjaus
      reittioppaaseen) vihreä viikkoajossa · tarkistus 2026-12-10 (pisteet ja mittari: CoS 10.10., tarkennettu 26.11.)
      Oikea data: kolmella pysäkkiparilla (tavallinen, yksisuuntainen linja, väärä järjestys B ennen A) lähtö- ja
      saapumisajat täsmäävät feedin vastaukseen samalle vuorolle, ja väärä järjestys ei anna tulosriviä.
- [x] (PR, 2026-12-15) index.html: tiski vastaa suoraan yhteyteen, vaihe 2: tulostus ja ehdotuslista. Suoran yhteyden tulos (pysäkkikortin
      "Suora yhteys") tulostuu paperille (print-tyyli: otsikko, lähdöt, saapumisajat, lähde ja hakuhetki) ja määräpysäkin
      kenttä käyttää samaa ARIA-comboboxia kuin muut hakukentät (`bindPlaceInput`-apufunktio) nykyisen "ensimmäinen osuma" -haun
      sijaan, jolloin asiakaspalvelija näkee ehdotukset ja valitsee oikean pysäkin. Todennus: smoke: ehdotuslistassa
      `role="listbox"` ja valinta päivittää tuloksen; print-mediassa tulosrivit ja lähderivi näkyvät, lomake piilossa.
      (kärkivuoro 2026-12-12, vaihe 1:n jatko, lähde: teema 8)
      Pisteet: arvo 2/3 · kiire 1/3 · työ M · myynti 1/3 · uutuus 1/2 = 5
      Mittari: prod-smoke tiskillä (saman linjan pysäkit -> tulosrivi) vihreä viikkoajossa · tarkistus 2027-01-11
      Oikea data: Lahden kahdella pysäkkiparilla tulosteen rivit täsmäävät feedin vuoron pysäkkijonoon.
- [x] (PR, 2026-12-19; kaikki neljä kohtaa tehty vaiheina 1-4 alla, ei uutta koodia) index.html: monitori valmiiksi infonäytölle. (1) Rivimäärä ruudun korkeudesta, ettei 12. rivi ja alatunniste
      leikkaudu 1920x1080:ssa, ja LÄHTEE-otsikko samaan sarakkeeseen (auditointi L1); (2) kaksikielisessä kaupungissa
      otsikot vuorottelevat fi/sv 10 s välein; (3) voimassa oleva häiriötiedote bannerina; (4) `?eink=1` harmaasävy ilman
      animaatioita e-paper-näytöille. Todennus: smoke 1920x1080: viimeinen rivi ja alatunniste ovat kokonaan näkyvissä;
      `?eink=1` lisää body-luokan ja animaatiot ovat pois (`getAnimations().length === 0`). (tuotekehityksen kärki 2026-10-08, P9, lähde: auditointi)
      Pisteet: arvo 2/3 · kiire 1/3 · työ L · myynti 2/3 = 5
      Mittari: monitorin avaukset (view-tapahtuma monitori, admin-tilasto Analytics Enginestä); prod-smoke 1920x1080
      vihreä viikkoajossa · tarkistus 2026-12-10 (pisteet ja mittari: CoS 10.10., tarkennettu 26.11.)
      Oikea data: Lahden vilkkaimmalla pysäkillä ja kaksikielisen kaupungin pysäkillä tuotantodatalla 1920x1080:
      viimeinen rivi ja alatunniste kokonaan ruudussa (getBoundingClientRect), kaksikielisessä otsikko vaihtuu fi/sv.
- [x] index.html: monitori valmiiksi infonäytölle, vaihe 3: rivimäärä ruudun korkeudesta ja LÄHTEE-otsikko oikeaan
      sarakkeeseen (monitoririvin kohta 1). Taulun viimeiset rivit piilotetaan, kunnes sivu ei vieri; otsikko oikealle
      reunalle kuten aikasolut. Todennus: smoke 1920x1080 (ei vieritystä, viimeinen rivi ja alatunniste ruudussa).
      (kärkivuoro 2026-12-09, lähde: teema 9 ja HILMA-signaali infonäytöistä)
      Pisteet: arvo 3/3 · kiire 1/3 · työ S · myynti 2/3 · uutuus 1/2 = 9
      Mittari: monitorin avaukset (view-tapahtuma monitori, admin-tilasto) ja prod-smoke vihreä viikkoajossa
      · tarkistus 2027-01-11
      Oikea data: Lahden Kansanopisto E (103614) ja Anianmetsä I (88993) 1920x1080 ja 1366x768: alatunniste ruudussa. (PR, 2026-12-09; kärkivuoro)
- [x] (PR, 2026-12-10) index.html: monitori valmiiksi infonäytölle, vaihe 4: kaksikielisessä kaupungissa otsikot vuorottelevat fi/sv 10 s
      välein (monitoririvin kohta 2; ilman animaatiota, ei e-paper-tilassa useammin kuin 60 s). Todennus: smoke
      kaksikielisessä kaupungissa, otsikon kieli vaihtuu fi -> sv. (agentin ehdotus 2026-12-09, lähde: teema 9)
      Pisteet: arvo 2/3 · kiire 1/3 · työ S · myynti 2/3 · uutuus 2/2 = 8
      Mittari: monitorin avaukset (view-tapahtuma monitori, admin-tilasto) · tarkistus 2027-01-11
      Oikea data: kaksikielisen kaupungin pysäkillä tuotantodatalla otsikko vaihtuu fi/sv.
- [x] index.html: monitori valmiiksi infonäytölle, vaihe 1: `?eink=1` e-paper-näytöille (kärkivuoro, vaihe 1 yllä olevasta
      monitoririvistä; sen kohdat 1-3 jäävät sen avoimiksi vaiheiksi). `#/monitori/<id>?eink=1` lisää body-luokan
      `monitor-eink`: harmaasävy, animaatiot ja siirtymät pois, kello ilman sekunteja, linjamerkille reunus. Todennus: smoke
      (ilman parametria luokkaa ei ole; parametrilla luokka, `getAnimations().length === 0`, kello HH:MM, grayscale).
      (tuotekehityksen kärki 2026-11-05, teema 9: näytöt, lähde: HILMA-signaali infonäytöistä)
      Pisteet: arvo 2/3 · kiire 1/3 · työ S · myynti 2/3 · uutuus 2/2 = 8
      Mittari: smoke-tarkistus (?eink=1: luokka, ei animaatioita, kello HH:MM) vihreä CI:ssä · tarkistus 2026-12-10 (PR, 2026-11-05; kärkivuoro, vaihe 1)
- [x] index.html: monitori valmiiksi infonäytölle, vaihe 2: häiriöbanneri. Monitorinäkymä näyttää pysäkkiä tai sen
      lähtölinjoja koskevat aktiiviset häiriöt (enintään 2) bannerina taulun alla, samalla kohdistuksella kuin tiski
      (`deskMatchAlerts`); päivittyy 30 s välein. Todennus: smoke (testikoukku `window.__hairioTesti`: pysäkin häiriö näkyy,
      muu ei, tyhjällä listalla ei banneria). (kärkivuoro, monitoririvin kohta 3; agentin ehdotus 2026-12-03, lähde: teema 9 ja
      HILMA-signaali infonäytöistä)
      Pisteet: arvo 2/3 · kiire 1/3 · työ S · myynti 2/3 · uutuus 2/2 = 9
      Mittari: monitorin avaukset (view-tapahtuma monitori, admin-tilasto) ja prod-smoke monitori vihreä viikkoajossa
      · tarkistus 2027-01-11
      Oikea data: Lahden kahdella pysäkillä (Kansanopisto E 103614, Männiköntie L 88988) banneri vastaa feedin häiriöitä. (PR, 2026-12-03; kärkivuoro, vaihe 1)
- [x] index.html + tests/smoke.test.js: saavutettavuus, kapea näyttö kaikissa näkymissä, vaihe 1 (kärkivuoro 2026-12-17,
      teema 5). Mittaus oikealla Lahden datalla 320 px + suurin tekstikoko: vaakavuoto poikkeukset (scrollWidth 563),
      monitori (363) ja tulostekeskus (467); korjattu CSS:llä, smoke-tarkistus lisätty. Muut 10 näkymää olivat jo 320.
      Pisteet: arvo 3/3 · kiire 1/3 · työ S · myynti 1/3 · uutuus 1/2 = 8
      Mittari: smoke-tarkistus (3 näkymää, scrollWidth <= 320) vihreä CI:ssä · tarkistus 2027-01-16 (PR, 2026-12-17; kärkivuoro, vaihe 1)
- [x] (PR, 2026-12-18; mitattu 5 asetusta x 26 reittiä, 33 vuotoa korjattu CSS:llä, smokeen 27 reittiä; Raasepori pysäkki ja monitori sekä vihko, tiskin pysäkkikortti ja reittihaun tulokset jäävät mittaamatta) index.html + tests/smoke.test.js: saavutettavuus, kapea näyttö, vaihe 2: mittaa 320 px + suurin tekstikoko myös
      kaksikielisessä kaupungissa (ruotsinkieliset pitkät sanat), kuntalaistilassa ja tummalla teemalla, sekä loput
      reitit (`#/kaupunki/*`, vihko, tiskin pysäkkikortti, reittihaun tulokset). Korjaa vuodot CSS:llä ja laajenna
      smoke-tarkistusta. Todennus: smoke vihreä; mittaus mittaa.cjs:llä ennen ja jälkeen PR:n runkoon.
      (kärkivuoro 2026-12-17, vaihe 1:n jatko, lähde: teema 5)
      Pisteet: arvo 3/3 · kiire 1/3 · työ M · myynti 1/3 · uutuus 1/2 = 7
      Mittari: smoke-tarkistus (jokainen mitattu näkymä scrollWidth <= 320) vihreä CI:ssä · tarkistus 2027-01-16
      Oikea data: Lahti ja kaksikielinen kaupunki tuotantodatalla, jokainen reitti 320 px: scrollWidth <= 320.
- [ ] index.html: kuntalaisen etusivu aloittaa vastauksesta. Mobiilissa (360 px) pysäkkihaku ja lähimmät lähdöt
      ensimmäiseen ruutuun (nyt 980 ja 907 px), A->B toiseksi; yläpalkki enintään 12 % ruudun korkeudesta (nyt 20 %):
      kieli, tekstikoko ja kontrasti yhden valikkonapin taakse, yksinäinen "Etusivu"-välilehti pois kuntalaistilassa.
      Henkilöstötila ei muutu. Todennus: smoke 360x780 mobiiliemulaatiolla kuntalaistilassa: pysäkkihaun kentän ja
      lähimmät lähdöt -napin `getBoundingClientRect().top < 780`; yläpalkin korkeus alle 94 px. (tuotekehityksen kärki 2026-10-08, P9, lähde: auditointi)
      Pisteet: arvo 2/3 · kiire 1/3 · työ L · myynti 1/3 = 4
      Mittari: stop-tapahtumat suhteessa etusivun view-tapahtumiin (admin-tilasto) 30 päivää ennen ja jälkeen;
      prod-smoke 360x780 vihreä · tarkistus 2026-12-10 (pisteet ja mittari: CoS 10.10., tarkennettu 26.11.)
      Oikea data: 360x780 mobiiliemulaatiolla kolmessa kaupungissa (Lahti, kaksikielinen ja pisin kaupungin nimi)
      tuotantodatalla: haun kenttä ja lähimmät lähdöt -nappi ensimmäisessä ruudussa, yläpalkki alle 94 px.
- [x] tests/prod-smoke.test.js: mikkelin `posterStopId` "Mikkeli:310514" -> "Mikkeli:310523" (Hallitustori 1T)
      ja kommenttiin syy. 310514 (Hallitustori Raatihuone I) antaa pysäkkijulisteeseen vain 1 lähdön,
      koska muut sen vuorot päättyvät viereiselle laiturille, ja julistetarkistus hyväksyy sen
      (`poster.days >= 1`), joten vahti ei huomaisi julisteen tyhjenemistä. Mitattu ylläpitäjän
      ajossa 2026-10-08 tuotannosta (demo.reittari.fi, sama klikkaussekvenssi kuin kohdassa 5):
      310514 = 1 lähtö, 310523 = 34/14/11 lähtöä (Ma-Pe/La/Su). Älä muuta index.html:n
      `deskHomeStop`ia. Todennus: `node --check tests/prod-smoke.test.js` ja kausivaihtovahdin
      (kohta 4b) logiikalla 310523:lla on lähtöjä seuraavana arkipäivänä (proxyn
      `stoptimesWithoutPatterns`, Origin https://demo.reittari.fi). (ylläpitäjä 2026-10-08) (PR, 2026-10-08)
- [x] worker/worker.js: `/feedback/list` ottaa avaimen vastaan myös `Authorization: Bearer <avain>`
      -otsakkeesta (query-parametri `key` jää toistaiseksi toimimaan), ja CORS sallii
      `Authorization`-otsakkeen. Syy: query-parametrina avain päätyy lokeihin, selainhistoriaan ja
      Refereriin (ks. HUOM `handleFeedbackList`issa). Todennus: uusi rivi worker/write-guard.test.js:ään:
      oikea avain otsakkeessa 200, väärä 403, ilman avainta 403, query-avain toimii yhä.
      (agentin ehdotus 2026-10-06, lähde: koodi/HUOM worker.js) (PR, 2026-10-06)
- [x] (PR, 2026-12-08) README.md: lisää Ominaisuudet-osioon lyhyt kohta pysäkkimonitorista (`#/monitori/<pysäkkiId>`):
      koko ruudun live-lähtötaulu, jonka kaupunki voi avata infonäytölle tai kioskiselaimeen ilman
      ylläpitoa. Todennus: kohta näkyy README.md:ssä, URL-muoto täsmää index.html:n reittiin ja
      kohdassa ei ole hintoja. (agentin ehdotus 2026-10-06, lähde: signaalit 2025-05-27 ja 2023-12-20,
      markkinasignaalit infonäytöistä ja pysäkkinäytöistä)
      Pisteet: arvo 1/3 · kiire 1/3 · työ S · myynti 2/3 = 5
      Mittari: dokumentaatio, ei käyttömittaria: README:n URL-muoto täsmää index.html:n monitorireittiin
      (katselmointi) · tarkistus 2026-12-10 (pisteet ja mittari: CoS 10.10.)
- [ ] README.md: lisää Tekniikka-osioon testien ajo-ohje (worker-yksikkötestit, `node --check
      tests/smoke.test.js`, kausivalidoinnin luokitintesti `node tests/kausivalidointi-luokitin.test.js`),
      koska README ei mainitse testejä lainkaan. Todennus: jokainen mainittu komento ajettuna
      repon juuressa tai worker-kansiossa päättyy koodiin 0. (agentin ehdotus 2026-10-06, lähde: koodi/testit)
      Pisteet: arvo 1/3 · kiire 1/3 · työ S · myynti 1/3 = 4
      Mittari: dokumentaatio, ei käyttömittaria: README:n jokainen testikomento päättyy koodiin 0 (ajettu
      katselmoinnissa) · tarkistus 2026-12-10 (pisteet ja mittari: CoS 10.10.)

- [x] `tests/kausivalidointi.js`: serviceId-luokitin tuntee vain koulun ja loman
      (`/koul/i`, `\bKP\b`, `/loma/i`, `\bLP\b`), joten kausi- ja viikonpaivavariantit
      putoavat luokittelemattomiksi ja jokainen kausivaihdos tuottaa WARN-riveja joita ei voi
      erottaa aidosta muutoksesta. Ajossa 2026-08-25 tuli 7 WARNia, 22 uutta serviceId:ta,
      joista 15 ilman luokkaa. Lisaa luokat "kausi" (talvi, kesa, syksy, kevat) ja "viikonpaiva"
      (la-su, ma-pe, ma-to, MaPe, MaTo, La, Su) ja jata WARN vain sille mika jaa yha
      tuntemattomaksi. Todennus: uusi yksikkotesti joka syottaa luokittimelle 2026-08-25 ajon
      oikeat serviceId:t fixtureina ja odottaa, etta jouluaatto ja joulupaiva luokittuvat
      lomaksi, talvi- ja la-su-variantit uusiin luokkiin, ja tuntemattomien maara putoaa
      15:sta korkeintaan kahteen.
      (tutkimuskierros 2026-08-31, lahde: kausivalidointi-ajo 2026-08-25, run 32812513577)
      TARKENNUS 2026-09-25 (PR #21 suljettu, katselmointi): (1) fixtuurit poimitaan ajon 32812513577
      lokin serviceId-uudet-riveilta sellaisinaan, ei keksita; (2) koul/loma kopioidaan index.html:n
      saannosta (ei koulp ja koulujen loma-ajat = loma, 25.9.2026); (3) tapahtumavuorot jaavat
      tuntemattomiksi: "Lahti:2026-2027 La Historic Rally" EI saa luokittua viikonpaivaksi pelkan
      La-sanan takia (rally, fest, lisat, yksittainen paivamaara); (4) WARN muuttuu PASS-riviksi vain
      kun kaikki uudet serviceId:t luokittuvat, muuten WARN kuten ennen.
      FIXTUURIT 2026-10-01 (yllapitaja poimi, vastaus PR #28:n kysymykseen): ajon 32812513577
      22 uutta serviceId:ta sellaisinaan. Lahde: artefakti kausivalidointi-raportti
      (kausivalidointi-tulos.json, baselineEhdotus miinus tests/kausivalidointi-baseline.json
      commitissa 5a7dd9e), tasmaa lokin serviceId-uudet-riveihin (lokissa Oulun lista katkeaa
      kuuden jalkeen). Kopioi merkkijonot tasmalleen, myos aakkoset:
        lahti: "Lahti:2026-2027 La Historic Rally"
        salo: "Salo:Koulup_2026_lisävuorot_syksy"
        kajaani: "Kajaani:Koulu p keskiviikko", "Kajaani:koulup ma,ke,to,pe"
        kotka: "Kotka:2026-2027 TALVI Jouluaatto2026", "Kotka:2026-2027 TALVI Joulupäivä2026"
        raasepori: "Raasepori:BOSSE_talvi_ma-to", "Raasepori:BOSSE_talvi_pe",
          "Raasepori:ME_kesaAW_la-su", "Raasepori:ME_talviAW_la-su"
        jyvaskyla: "LINKKI:SEUTU L talvi"
        oulu: "OULU:T_T 26-27 59 La", "OULU:T_T 26-27 59 MaPe", "OULU:T_T 26-27 59 Su",
          "OULU:T_T 26-27 La alk 14_9", "OULU:T_T 26-27 La alk 24_8",
          "OULU:T_T 26-27 MaTo KP alk 14_9", "OULU:T_T 26-27 MaTo KP alk 24_8",
          "OULU:T_T 26-27 Pe KP alk 14_9", "OULU:T_T 26-27 Pe KP alk 24_8",
          "OULU:T_T 26-27 Su alk 14_9", "OULU:T_T 26-27 Su alk 24_8"
      Nykyinen luokitin: 7 koul (Salo 1, Kajaani 2, Oulun 4 KP-tunnistetta), 15 ilman luokkaa
      (ajon WARN-rivien summa). Tarkennuksen (3) mukaan "La Historic Rally" jaa tuntemattomaksi. (PR, 2026-10-02)
- [x] index.html: lomaviikon linjakooste feedistä `#/poikkeukset`-sivulle. Nyt `viewExceptions` (rivi noin 15160)
      näyttää vain `CONFIG.exceptions`-listan ja yleiset pyhäpäivät, joten kaupungissa, jolla listaa ei ole, koulujen
      lomaviikosta ei kerrota mitään, vaikka feed tietää sen. Lisää puhdas funktio `vertaaPaivat(a, b)`: saa kahden päivän
      vuorot linjoittain (linjatunnus -> joukko vuoron koko `scheduledDeparture`-sarjoja) ja palauttaa
      `{ eiAja, muuttuu, ennallaan, vainUusi }` linjatunnuksina. Vertaa koko sarjaa, ei ensimmäistä lähtöä: välipysäkin
      kahden minuutin siirto on muutos. Hae vuorot yhdellä kyselyllä kahdelle päivälle (malli: `loadRoutes` rivi noin 8414
      ja `tripsForDate { stoptimes { scheduledDeparture } }` rivi noin 13463). Näkymään päivävalitsin, joka vertaa valittua
      päivää saman viikonpäivän päivään viikkoa aiemmin, kolme listaa fi/sv/en ja lause, että lista on laskettu
      aikataulutiedosta. Älä muuta poikkeussivun muita osia. Todennus: smokessa `page.evaluate` syöttää `vertaaPaivat`ille
      kiinteän aineiston (linja A: 2 vuoroa -> 0, linja B: identtiset vuorot, linja C: yhden välipysäkin aika +2 min) ja
      odottaa A `eiAja`, B `ennallaan`, C `muuttuu`; Lahden `#/poikkeukset`-sivulla vertailuosion elementti on olemassa.
      Assertoi rakennetta, ei UI-tekstiä. `node --check` pääskriptille. (tutkimuskierros 2026-10-11, lähde: kuntien
      sivuilla lomaviikon linjalistat kirjoitetaan käsin; feedistä laskettu "ei aja" -lista täsmäsi mitattuun listaan.
      Täydentää lomajaksot-rivejä, ei korvaa niitä)
      Pisteet: arvo 3/3 · kiire 3/3 · työ M · myynti 1/3 = 9
      Mittari: view-tapahtuma poikkeukset (admin-tilasto) 30 päivää ennen joululomaa vs. 30 päivää ennen syyslomaa; smoke
      vihreä CI:ssä · tarkistus 2027-01-10 (pisteet ja mittari: CoS 11.10.) (PR, 2026-10-14)
- [x] tests/kausivalidointi.js: solmupysäkin pulssi ei hälytä yksittäisestä lomaviikosta. Nyt tarkistus 3 vertaa kahta
      yksittäistä päivää (`dNear` = D+7 ja `dFar` = D+35, rivi noin 280), joten kun D+7 osuu koulujen lomaviikolle, ajo
      raportoi "kausivaihto tulossa", vaikka kausi ei vaihdu: 6.10.2026 ajon 12 WARNista 3 oli tätä (lomaviikon tiistai
      vs. 10.11.). Hae samassa kyselyssä myös D+14 ja D+42 (sama viikonpäivä; kaksi kenttää lisää, ei uusia kutsuja) ja
      tee päätös puhtaalla funktiolla `pulssiTulos(n7, n14, f35, f42)`: near = max(n7, n14), far = max(f35, f42); FAIL jos
      near on 0, WARN jos far on 0 tai |far - near| / near > 0.4, muuten PASS; jos n7 ja n14 eroavat yli 40 %,
      PASS-tekstiin "(lomaviikko?)". Lisää funktio `module.exports`iin (rivi noin 300), ja ajo käyttää sitä. Todennus: uusi
      tests/kausivalidointi-pulssi.test.js tests/package.json:n test-ketjuun kausivalidointi-luokitin-testin perään:
      (48, 110, 114, 112) -> PASS ja lomaviikko-merkintä, (110, 110, 50, 52) -> WARN, (110, 112, 0, 0) -> WARN,
      (0, 0, 5, 5) -> FAIL; `node --check tests/kausivalidointi.js`. (tutkimuskierros 2026-10-11, lähde:
      kausivalidointi-ajo 37457243951)
      Pisteet: arvo 2/3 · kiire 2/3 · työ S · myynti 1/3 = 7
      Mittari: solmupysäkki-WARNit, joissa vain toinen lähipäivä on lomaviikolla: 0 ajossa, jonka D+7 osuu joululomalle
      (Actions-loki, kausivalidointi) · tarkistus 2026-12-22 (pisteet ja mittari: CoS 11.10.) (PR, 2026-11-14)
- [x] index.html: linjakohtainen muutosseloste päivävertailuun. Nyt `#/poikkeukset`-sivun päivävertailu
      (`vertaaPaivat`, `exCmpLoad`) kertoo vain, ETTÄ linjan aikataulu muuttuu, ei mitä muuttuu. Lisää puhdas funktio
      `linjanEro(a, b)`, joka saa yhden linjan vuorot suunnittain (suunta = patternin `directionId`, kilpi `headsign`,
      vuoro = sen kaikkien `scheduledDeparture`-aikojen sarja) valittuna päivänä (a) ja vertailupäivänä (b) ja palauttaa
      suunnittain `{ poistuu, uusi, siirtyy, valiajat }`: vuoro, jonka ensimmäinen lähtöaika on vain b:ssä = poistuu,
      vain a:ssa = uusi; poistuvan ja uuden pari samassa suunnassa enintään 10 min erolla (lähin ensin) = siirtyy
      ("7.34 -> 7.36"); sama ensimmäinen lähtöaika mutta eri sarja = valiajat (välipysäkkien ajat muuttuvat). Laajenna
      `exCmpLoad`in kyselyn patternit kentillä `directionId headsign` (ei uutta kyselyä). "Aikataulu muuttuu" -ryhmän
      linjamerkki avautuu `<details>`-elementiksi: suunnittain enintään 8 riviä ja "ja N muuta" (fi/sv/en). Ajat samalla
      muotoilulla kuin muualla sovelluksessa (sekunteja vuorokauden alusta, yli 24 h vuorot). Päivävalitsimen oletus on
      kaupungin muutosvahdin `voimaan`-päivä (`docs/muutosvahti/index.json`), jos se on tulevaisuudessa, muuten huominen
      kuten nyt. Ei tulosteisiin eikä muutosvahdin ajoon. Todennus: smoke-lisäys `vertaaPaivat`-tarkistuksen viereen
      (tests/smoke.test.js noin rivi 3374): kiinteällä aineistolla yksi poistuva, yksi uusi, yksi siirtyvä ja yksi
      välipysäkkimuutos luokittuvat oikein, eikä yli 10 min eroa pariuteta. Assertoi rakennetta, ei feedin määriä.
      (ylläpitäjän ehdotus 2026-10, lähde: kausivaihdot; muutosvahti ennakoi muutoksia useaan kaupunkiin 26.10.-2.11.)
      Pisteet: arvo 3/3 · kiire 3/3 · työ M · myynti 1/3 · uutuus 2/2 = 11
      Mittari: smoke-tarkistus (linjanEro: poistuu, uusi, siirtyy ja valiajat kiinteällä aineistolla) vihreä CI:ssä;
      tuotannossa Lahden päivävertailu avautuu muutosvahdin voimaantulopäivään ja näyttää muuttuvan linjan eroluettelon
      (käsin) · tarkistus 2026-11-03 (pisteet ja mittari: CoS 15.10.) (PR, 2026-10-16)
- [x] index.html: reittimuutokset linjan muutosselosteeseen (edellyttää edellistä riviä). Laajenna `exCmpLoad`in
      patternit kentällä `stops { gtfsId code name }`. Suunnittain pysäkkijoukko a = niiden patternien pysäkit, joilla on
      vuoroja valittuna päivänä, b = vertailupäivänä. Lisää `linjanEro`n tulokseen kentät `pysakitPois` ja `pysakitUudet`
      (nimi ja koodi) ja eroluetteloon rivi "Reitti muuttuu: ei enää pysäkeillä X, Y; uutena Z" (fi/sv/en, enintään 6
      pysäkkiä ja "ja N muuta"). Linja, jonka pysäkkijoukko muuttuu, kuuluu muuttuvien ryhmään, vaikka vuorosarjat olisivat
      samat; ryhmän otsikko "Aikataulu tai reitti muuttuu". Todennus: smoke kiinteällä aineistolla: suunnasta poistuu
      pysäkki ja tulee uusi -> molemmat kentät täynnä; sama pysäkkijoukko -> kentät tyhjät; pelkkä reittimuutos samoilla
      ajoilla luokittuu muuttuvaksi. Assertoi rakennetta.
      (ylläpitäjän ehdotus 2026-10, lähde: kausivaihdot)
      Pisteet: arvo 2/3 · kiire 3/3 · työ M · myynti 1/3 · uutuus 2/2 = 9
      Mittari: smoke-tarkistus (pysakitPois ja pysakitUudet kiinteällä aineistolla, reittimuutos luokittuu muuttuvaksi)
      vihreä CI:ssä · tarkistus 2026-12-10 (pisteet ja mittari: CoS 15.10.) (PR, 2026-10-17)
- [x] index.html: pyhäpäivän liikennetyyppi feedistä `#/poikkeukset`-listaan. Nyt kaupunki, jolla ei ole omaa
      `CONFIG.exceptions`-listaa, saa yleistekstin `exIntro` (rivi noin 5360): "tavallisesti sunnuntai- tai erillisen
      juhlapyhäaikataulun mukaan". Kahden kaupungin listat (kommentit rivit noin 4016 ja 4506) syntyivät juuri siksi, että
      yleinen lista väitti joulupäivänä ajettavan sunnuntaiaikataululla, vaikka liikennettä ei ole, ja sama jouluaatto on
      niillä eri viikonpäivän liikennettä. Lisää puhdas funktio `pyhaLuokka(pyha, viikko)`: saa pyhän vuorojoukon (vuoro =
      koko `scheduledDeparture`-sarja kuten `vertaaPaivat`issa) ja lähimmän edeltävän pyhättömän viikon arkipäivän,
      lauantain ja sunnuntain joukot; tyhjä pyhä -> `{ tyyppi: "ei" }`, Jaccard vähintään 0,9 jonkin päivän kanssa ->
      `{ tyyppi: "ma-pe" | "la" | "su", osuus }`, muuten `{ tyyppi: "poikkeava", lahin, n, m }`. Pyhät `namedHolidays`ista
      (rivi noin 15246) väliltä tänään..+84 pv (activeDates-ikkuna), vuorot yhdellä kyselyllä `exCmpLoad`in mallilla (rivi
      noin 15387). `viewExceptions` (rivi noin 15493) näyttää luokan pyhän rivillä vain kaupungeille, joilla ei ole
      `CONFIG.exceptions`ia, merkintä `data-ex-type`-attribuuttiin, tekstit fi/sv/en ja lause, että tieto on laskettu
      aikataulutiedosta. `CONFIG.exceptions`-kaupungit ennallaan, ei tulosteisiin. Todennus: smoke `page.evaluate`
      kiinteällä aineistolla: lauantain kanssa identtinen -> "la", tyhjä -> "ei", puolet lauantain vuoroista ->
      "poikkeava"; Lahden `#/poikkeukset`-sivulla vähintään yksi `[data-ex-type]`, kun `namedHolidays` antaa ikkunaan
      pyhän (muuten tarkistus kirjaa ohituksen syyn). Assertoi rakennetta, ei feedin määriä. `node --check` pääskriptille.
      (tutkimuskierros 2026-10-19, lähde: kahden kaupungin omat poikkeuslistat ja Waltti-alueiden pyhäpäiväsivut kertovat
      eri liikennetyypit samalle päivälle; joulun pyhät ovat jo 84 päivän data-ikkunassa)
      Pisteet: arvo 3/3 · kiire 3/3 · työ M · myynti 2/3 · uutuus 2/2 = 12
      Mittari: smoke-tarkistus (pyhaLuokka kiinteällä aineistolla) vihreä CI:ssä; käsin: kaupunki ilman omaa listaa näyttää
      joulupäivälle feedin mukaisen luokan · tarkistus 2026-12-01 (pisteet ja mittari: CoS 19.10.) (PR, 2026-10-20)
- [x] index.html: päivävertailun vertailupäivä ohittaa lomaviikon, ja valitun päivän voi linkittää. Nyt `exCmpLoad`
      (rivi noin 15387) vertaa aina 7 päivää aiempaan, joten kun valittu päivä on heti koulujen lomaviikon jälkeen
      (syyslomaviikon jälkeinen maanantai on yleinen muutospäivä), lomalla ajamatta jääneet koulupäivävuorot näkyvät
      uusina ja oikeat muutokset hukkuvat niiden alle. Muutosvahti hoitaa saman jo omalla viikkologiikallaan
      (tests/muutosvahti.js `firstChangeDay`, rivi noin 158), päivävertailu ei. (1) Lisää samaan kyselyyn kolmas alias
      päivälle -14. (2) Puhdas funktio `valitseVertailu(a, b7, b14)`: palauttaa "b7" tai "b14" sen mukaan, kummassa
      `vertaaPaivat(a, b)`:n eiAja + muuttuu + vainUusi -linjoja on vähemmän; tasapelissä tai tyhjällä b14:llä "b7".
      `exCmpVs` näyttää valitun vertailupäivän kuten nyt. (3) `#/poikkeukset?pvm=VVVV-KK-PP` avaa vertailun sille päivälle
      ja voittaa muutosvahdin oletuspäivän (rivi noin 15486); kyselyosa luetaan `route()`ssa (rivi noin 26302), ja päivän
      vaihto päivittää osoitteen `history.replaceState`illa. Todennus: smoke kiinteällä aineistolla: b7, josta yksi linja
      puuttuu, ja b14 identtinen a:n kanssa -> "b14"; tyhjä b14 -> "b7"; `#/poikkeukset?pvm=X` -> päivävalitsimen arvo on
      X. Assertoi rakennetta. `node --check` pääskriptille. (tutkimuskierros 2026-10-19, lähde: kolmen Waltti-alueen
      tiedotteet, joissa muutokset tulevat voimaan heti syyslomaviikon jälkeen; kuntien lomauutiset ohjaavat yleiseen
      reittioppaaseen ilman suoraa linkkiä muutoslistaan)
      Pisteet: arvo 2/3 · kiire 3/3 · työ M · myynti 1/3 · uutuus 1/2 = 8
      Mittari: smoke-tarkistus (valitseVertailu ja ?pvm) vihreä CI:ssä; käsin: joululoman jälkeisen maanantain
      vertailupäivä on kahden viikon takainen · tarkistus 2027-01-11 (pisteet ja mittari: CoS 19.10.) (PR, 2026-10-24)
- [x] tests/muutosvahti.js: nykytilan viikon (W1) pyhäkorvaus ei saa tehdä viikon alussa alkavasta pysyvästä muutoksesta
      poikkeusviikkoa. Viikkoajossa 2026-10-25 `representativeDays(7)` korvasi isänpäivän su 8.11. viikkoa aiemmalla
      su 1.11.:llä (lokissa `INFO [lahti] near sun 2026-11-08 on pyhäpäivä -> 2026-11-01`). Su 1.11. on ennen ma 2.11.
      alkavaa uutta linjaa 28, joten W1 sekoitti vanhan ja uuden tilan, ja `classifyNear` (rivi noin 278) luokitteli
      54 pysäkkiä poikkeusviikoksi (`docs/muutosvahti/lahti.json`, esimerkiksi Kansanopisto P ja E:
      `"muuttunut":true,"poikkeus":"near"`). Yhteenveto sanoo silloin `changesWeek`-tekstillä "Yhden viikon poikkeus ...
      ei pysyvä muutos, ei tulosteta uudelleen", vaikka muutos on pysyvä. Rivin 131 kommentti ennakoi saman W2:lle; W1:llä
      sama tapahtuu, kun ajopäivä on viikkoa myöhemmin. Korjaa niin, että pelkästään korvatusta päivästä johtuva W1:n ja
      W2:n ero ei tee pysäkistä poikkeusviikkoa, kun korvaava päivä on ankkuriviikon (ti) maanantaita aiemmin. Toteutustapa
      on vapaa (esimerkiksi W1:n ja W2:n vertailu ilman korvattua päivää, tai W1:n korvaus eteenpäin vain tässä
      tapauksessa), kunhan alla olevat testit pitävät. Ei tuotantoajoa (viikkoajo hoitaa). Todennus:
      tests/muutosvahti-luokittelu.test.js saa uuden tapauksen "ajo 25.10.: linja alkaa ma 2.11. ja ajaa sunnuntaisin,
      su 8.11. isänpäivä -> ei poikkeusviikkoa, muuttunut" kiinteällä aineistolla (kuten rivin noin 40 tapaus); nykyiset
      tapaukset (rivit noin 79, 83, 84-86 ja 97-101: la 31.10. pyhä, isänpäivän lisälähtö, lauantaimuutos 7.11.) pysyvät
      vihreinä; `node --check tests/muutosvahti.js`. (tutkimuskierros 2026-10-26, lähde: muutosvahdin viikkoajo
      2026-10-25, sen loki ja docs/muutosvahti/lahti.json)
      Pisteet: arvo 3/3 · kiire 2/3 · työ M · myynti 1/3 · uutuus 0/2 = 8
      Mittari: luokittelutesti vihreä CI:ssä; käsin: seuraavassa viikkoajossa, jonka nykytilan viikolla on korvattu pyhä
      (su 6.12. ajossa 22.11.), poikkeusviikkoluku ei sisällä pysyvän muutoksen pysäkkejä (docs/muutosvahti/index.json) ·
      tarkistus 2026-12-14 (pisteet ja mittari: CoS 26.10.) (PR, 2026-10-29)
- [x] (PR, 2026-12-11) tests/datavahti.js: uusi tarkistus 9, rajapinnan vanhentuvat kentät. Digitransitin OpenTripPlanner-julkaisu
      2026-10-20 ("Deprecate serviceId in GTFS API and stop populating it", HSLdevcom/OpenTripPlanner #7991) tyhjensi
      kentän, jolla sovellus erotteli koulu- ja lomavuorot. Digitransitin kehittäjien muutoslistalla ei ollut tiedotetta,
      ja katko löytyi vasta kolmen päivän päästä (PR #132). Lisää collect()-vaiheeseen yksi introspektiokysely proxyn läpi
      samalla reitillä kuin muut kyselyt (`__schema { types { name fields(includeDeprecated: true) { name isDeprecated
      deprecationReason } } }`, kerran per router, ei per kaupunki) ja evaluate()-vaiheeseen puhdas päätös: vanhentunut
      kenttä, jonka nimi esiintyy index.html:n GraphQL-kyselymerkkijonoissa sanana ja jota ei ole uudessa tiedostossa
      `tests/datavahti-vanhentuneet.json` (toteutushetkellä tunnetut, kukin perusteluineen) -> WARN, jossa tyyppi, kenttä
      ja deprecationReason. Ei FAILia, koska kenttä vastaa vielä. Introspektion virhe tai tyhjä vastaus -> WARN
      "rajapinnan kuvausta ei saatu", ei koskaan hiljainen OK. Jos introspektio ei toimi proxyn tai Digitransitin päässä
      (TODENTAMATTA 26.10.), kirjaa se PR:n runkoon ja lue sen sijaan julkaisutiedotteet
      (`https://api.github.com/repos/HSLdevcom/OpenTripPlanner/releases?per_page=5`): viimeisen 14 päivän julkaisun rivi,
      jossa on "Deprecate" tai "Remove" ja jokin index.html:n kyselyjen kentän nimi -> WARN. Todennus:
      tests/datavahti.test.js: evaluate saa kiinteän skeeman (tai kiinteän julkaisutekstin), jossa käytössä oleva kenttä
      on vanhentunut eikä listalla -> WARN; sama kenttä listalla -> ei WARNia; haun virhe -> WARN; `node --check
      tests/datavahti.js`. (tutkimuskierros 2026-10-26, lähde: OpenTripPlannerin julkaisutiedote 2026-10-20 ja oma katko
      20.-23.10.2026)
      Pisteet: arvo 2/3 · kiire 1/3 · työ M · myynti 1/3 · uutuus 0/2 = 5
      Mittari: datavahdin raportissa tarkistus 9 näkyy joka ajossa (OK tai WARN, ei puuttuvana); seuraava Digitransitin
      deprekointi näkyy WARNina vuorokauden sisällä · tarkistus 2027-01-15 (pisteet ja mittari: CoS 26.10.)
      Oikea data: introspektio oikeaa proxya vasten tunnistaa tunnetun tapauksen: serviceId (vanhentunut 20.10.2026)
      näkyy isDeprecated = true ja nousee WARNiksi, kun se poistetaan datavahti-vanhentuneet.json-listalta.
- [x] tests/muutosvahti.js + index.html: pysäkit, jotka putoavat pois kaupungin pysäkkijoukosta, omaksi listakseen.
      Nyt pysäkkijoukko luetaan joka ajossa nykyisten linjapatternien pysäkeistä (rivi noin 392), rivit suodatetaan
      `depsNear || depsFar` -ehdolla (rivi noin 453) ja `hashes` kirjoitetaan vain nykyisille pysäkeille (rivi noin 470).
      Pysäkki, jonka ainoa linja tai linjaversio lakkaa, katoaa raportista ja historiasta ilman mainintaa, vaikka sen
      katoksessa on yhä juliste. Mitattu repon omasta historiasta: viiden peräkkäisen viikkoajon vertailussa 15 pysäkkiä,
      joilla oli edellisessä ajossa lähtöjä, katosi neljässä kaupungissa. Lisää puhdas funktio
      `poistuneetPysakit(prev, rows, ajettu)`: edellisen raportin `pysakit`-rivit, joiden id ei ole uusissa riveissä,
      muodossa `{ id, name, code, lines, poistui: ajettu }`, sekä edellisen raportin `poistuneet`-rivit, joiden `poistui`
      on alle 28 päivää vanha ja jotka eivät ole palanneet riveihin. Kirjoita lista raporttiin kenttänä `poistuneet` (myös
      tyhjänä) ja määrä `yhteenveto.poistuneet`. Muutosvahti-välilehdelle lohko "Pysäkit ilman lähtöjä: poista tai vaihda
      juliste" (fi/sv/en), joka näkyy vain kun lista ei ole tyhjä. Todennus: tests/muutosvahti-luokittelu.test.js:
      (1) pysäkki edellisessä, ei uudessa -> listalla; (2) palannut pysäkki -> ei listalla; (3) yli 28 päivää sitten
      poistunut -> pois; (4) edellinen raportti puuttuu -> tyhjä lista; smoke: välilehti näyttää lohkon kiinteällä
      raportilla eikä näytä sitä tyhjällä listalla; `node --check tests/muutosvahti.js`. (tutkimuskierros 2026-10-30,
      lähde: docs/muutosvahti/*.json git-historia 2026-10-04...2026-10-25)
      Pisteet: arvo 2/3 · kiire 1/3 · työ S · myynti 1/3 · uutuus 1/2 = 7
      Mittari: sunnuntain ajon jälkeen jokaisen kaupungin raportissa on kenttä `poistuneet` · tarkistus 2026-12-06 (pisteet ja mittari: CoS 30.10.) (PR, 2026-11-19)
- [x] index.html: tulostekeskuksen Muutosvahti-välilehdelle lohko "Pysäkit poissa käytöstä tai siirretty" live-häiriöistä.
      Julistekoodi (`stopPosterBlocks`, rivi noin 13611) ja muutosvahti eivät lue häiriöitä, joten kuukausiksi suljettu
      pysäkki näyttää tulostekeskuksessa ajan tasalla olevalta, jos aikataulusyöte antaa sille yhä lähtöjä. Mitattu
      Digitransitin häiriörajapinnasta: 59 häiriöstä 22 kohdistuu pysäkkeihin ja kestää vähintään 14 vrk, 9 syötteessä;
      yksi pysäkki on suljettu viideksi kuukaudeksi ja syöte antaa sille silti 95 lähtöä arkipäivänä. Lisää puhdas funktio
      `pitkatPysakkihairiot(raw, nytSek)`: käyttää olemassa olevaa `alertTargets(a)`-funktiota (rivi noin 11495), ottaa
      häiriöt, joilla on vähintään yksi pysäkki kohteena ja joiden `effectiveEndDate - effectiveStartDate` on vähintään
      14 vrk (tai loppu puuttuu ja alku on yli 14 vrk sitten), ja palauttaa `[{ stopId, otsikko, alku, loppu }]` loppupäivän
      mukaan. Lähde on `loadAlerts()` (rivi noin 11190), ei uutta palvelinkutsua. Lohko näyttää pysäkin nimen ja linkin sen
      julisteeseen, häiriön otsikon ja loppupäivän (fi/sv/en). Häiriöhaun virhe -> teksti "Häiriötietoja ei saatu", ei tyhjä
      lista. Todennus: smoke `page.evaluate` syöttää kiinteän häiriölistan: 14 vrk pysäkkihäiriö -> listalla; 3 vrk -> ei;
      linjahäiriö ilman pysäkkiä -> ei; loppu puuttuu ja alku 20 vrk sitten -> listalla; virhetila -> virheteksti, ei
      onnistumista. (tutkimuskierros 2026-10-30, lähde: Digitransitin häiriörajapinta 2026-10-30 ja julistekoodi)
      Pisteet: (lukittu) arvo 2/3 · kiire 1/3 · työ M · myynti 2/3 · uutuus 1/2 = 7 (lukitus: ylläpitäjä 2026-11-11, retro 9.11.: virhe näkyy
      tuotannossa, muutosvahti 8.11. piti Kuopion poistuneen pysäkin muuttumattomana)
      Mittari: Muutosvahti-välilehdellä lohko näkyy tuotannossa vähintään kahdessa kaupungissa · tarkistus 2026-12-06 (pisteet ja mittari: CoS 30.10.) (PR, 2026-11-12)
- [x] tests/kausivalidointi.js: uusi tarkistus 5, hinnaston tarkistuspäivä. Lippujen hinnat ovat CONFIGSissa käsin luettuja:
      19 kaupungin `fares.checked` on 25.8.-11.10.2026, kahdessa muodossa ("4.10.2026" ja "2026-09-23"), ja tiski tulostaa ne
      (`table.desk-fares`). Mikään ajo ei kerro, kun hinnasto vanhenee: yksi CONFIGS-kaupunki käsitteli 3.11.2026 lippujen
      asiakashinnat 1.1.2027 alkaen, ja saman kaupungin kaksi edellistä korotusta tulivat voimaan vuodenvaihteessa. Lisää puhdas
      funktio `hinnastoTulos(checked, tanaan)` ja vie se `module.exports`iin (rivi noin 366); runCity kutsuu sitä jokaiselle
      kaupungille, jolla on `fares`, ilman verkkokutsuja. Päätös: päivä ei jäsenny -> WARN; tarkistettu ennen kuluvan vuoden 1.1. ja
      tänään on 1.1.-31.3. -> WARN "vuodenvaihde: hinnat tarkistamatta (tarkistettu X)"; yli 180 vrk vanha -> WARN; yli 365 vrk -> FAIL;
      muuten PASS ja päivä. Älä muuta hintoja äläkä `checked`-päiviä (ne ovat ylläpitäjän). Todennus: uusi
      tests/kausivalidointi-hinnasto.test.js tests/package.json:n test-ketjuun: ("4.10.2026", 10.11.2026) -> PASS;
      ("4.10.2026", 5.1.2027) -> WARN vuodenvaihde; ("2026-09-23", 1.4.2027) -> WARN yli 180 vrk; ("1.1.2025", 1.3.2026) -> FAIL;
      ("syksy 2026", mikä tahansa) -> WARN; `node --check tests/kausivalidointi.js`. (tutkimuskierros 2026-11-09, lähde: päätösvahti
      2026-11-02 ja index.html CONFIGS `fares.checked`)
      Pisteet: arvo 2/3 · kiire 2/3 · työ S · myynti 1/3 · uutuus 0/2 = 7
      Mittari: kausivalidoinnin lokissa on hinnastorivi jokaiselle kaupungille, jolla on `fares`, ja ti 5.1.2027 ajossa vuodenvaihde-WARN
      näkyy jokaiselle kaupungille, jonka hintoja ei ole tarkistettu 1.1. jälkeen · tarkistus 2027-01-12 (pisteet ja mittari: CoS 9.11.) (PR, 2026-11-20)
- [x] index.html: pyhäkooste etusivulle, vaihe 1 (kärkivuoro, agentin ehdotus 2026-11-17, lähde: teema 1 poikkeukset ennen kuin
      matkustaja huomaa ne; `#/poikkeukset`-sivun `pyhaLoad` laskee pyhän liikennetyypin feedistä, mutta kuntalainen näkee sen
      vain jos osaa avata sivun). Kun nimetty pyhä on 7 vrk:n sisällä, etusivun `#lomaNotice`-elementissä on rivi "Joulupäivä
      25.12.: Ei liikennettä" (tai arkipäivän, lauantain, sunnuntain tai oma poikkeava aikataulu), linkki `#/poikkeukset`.
      Kaupungit, joilla on oma `CONFIG.exceptions`-lista, eivät saa riviä. Puhdas `pyhaNoticeHtml`, täyttö `fillPyhaNotice`,
      smoke-koukku `window.__pyhaTesti`. Todennus: smoke (pyhaNoticeHtml kiinteällä aineistolla ja etusivun rivi koukulla).
      Pisteet: arvo 3/3 · kiire 3/3 · työ S · myynti 1/3 · uutuus 2/2 = 11
      Mittari: smoke-tarkistus (pyhaNoticeHtml ja etusivun rivi) vihreä CI:ssä; käsin: joulupäivää edeltävällä viikolla etusivulla
      on pyhärivi kaupungissa ilman omaa poikkeuslistaa · tarkistus 2026-12-26 (PR, 2026-11-17; kärkivuoro, vaihe 1)
- [x] index.html: pyhäkooste vaihe 2, sama rivi monitoriin (`#mLoma`) ja linkki pysäkkisivulle. Käytä `fillPyhaNotice`a ja
      `pyhaNoticeHtml`ia; monitorin päivitys ei saa hakea pyhää joka kierroksella (pyhaCache). Todennus: smoke koukulla monitorissa.
      Pisteet: arvo 2/3 · kiire 3/3 · työ S · myynti 2/3 · uutuus 2/2 = 9
      Mittari: smoke-tarkistus (pyhärivi monitorissa koukulla) vihreä CI:ssä · tarkistus 2027-01-12 (PR, 2026-11-18)
- [x] index.html: pyhä- ja lomarivi pysäkkisivulle (kärkivuoro, agentin ehdotus 2026-11-28, lähde: teema 1 poikkeukset ennen kuin
      matkustaja huomaa ne; etusivu ja monitori näyttävät rivin, mutta pysäkkisivun lähtölista, jonne QR-koodi ja haku vievät, ei).
      Pysäkkisivun kortissa on `#stopNotice`, jonka täyttävät `fillPyhaNotice` ja `fillLomaNotice` (omaSivu: linkki
      `#/poikkeukset`, ei pysäkkisivulle itselleen). Todennus: smoke pysäkkisivulla koukuilla `__pyhaTesti` ja `__lomaTesti`: molemmat
      rivit ja linkit `#/poikkeukset`; tyhjillä koukuilla ei riviä.
      Pisteet: arvo 3/3 · kiire 3/3 · työ S · myynti 1/3 · uutuus 1/2 = 11
      Mittari: smoke-tarkistus (pysäkkisivun pyhä- ja lomarivi koukuilla) vihreä CI:ssä; käsin: joulupäivää edeltävällä viikolla
      Lahden pysäkkisivulla on pyhärivi · tarkistus 2026-12-26 (PR, 2026-11-28; kärkivuoro)
- [x] (PR, 2026-12-16) tests/kausivalidointi.js: uusi tarkistus 6, käsin tarkistetun poikkeuslistan tuoreus. Kahdella CONFIGS-kaupungilla on oma
      `CONFIG.exceptions`-lista (`checked` 2026-09-23 ja 2026-09-25, viimeinen päivä 2027-05-06), ja silloin pyhäkooste
      (`fillPyhaNotice` rivi noin 9468) ja `#/poikkeukset` (rivi noin 16638) käyttävät vain listaa eivätkä laske pyhää feedistä.
      Mikään ajo ei kerro, kun lähellä olevaa pyhää ei ole tarkistettu uudelleen tai kun lista loppuu: 14.12.2026 toisen kaupungin
      virallinen poikkeussivu kertoi uudenvuodenaatolle lisävuoroja, joita listassa ei ole, ja toisen listan kommentissa oli
      syyskuulta auki jäänyt ristiriita, joka oli jo ratkennut. Lisää puhdas funktio `poikkeusTulos(exceptions, tanaan)`
      `module.exports`iin (rivi noin 430) ja kutsu sitä runCityssä kaupungeille, joilla lista on, ilman verkkokutsuja. Päätös:
      `checked` ei jäsenny -> WARN; listan jokin päivä (`from`) on 0-30 vrk:n päässä ja `checked` yli 60 vrk vanha -> WARN
      "poikkeuslista tarkistamatta ennen <name> (tarkistettu X)"; listan viimeinen päivä (`to` tai `from`) on alle 45 vrk:n
      päässä tai mennyt -> WARN "poikkeuslista loppuu X: pyhiä ei lasketa feedistä"; muuten PASS. Ei FAILia. Älä muuta listoja
      äläkä `checked`-päiviä (ne ovat ylläpitäjän). Lisää tarkistus otsakekommenttiin (rivit noin 6-22). Todennus: uusi
      tests/kausivalidointi-poikkeus.test.js tests/package.json:n test-ketjuun kiinteillä listoilla: ({checked "2026-09-23",
      päivät 2026-12-24 ja 2027-05-06}, 2026-12-14) -> WARN tarkistamatta; (sama, 2026-10-01) -> PASS; ({checked "2026-09-25",
      viimeinen 2027-05-06}, 2027-04-15) -> tulos sisältää loppuu-WARNin; ("syksy 2026", mikä tahansa) -> WARN; lisäksi ajo
      nykyisillä CONFIGSilla (`extractConfigs`) ja sen tulos PR:ssä; `node --check tests/kausivalidointi.js`.
      (tutkimuskierros 2026-12-14, lähde: kahden kaupungin viralliset poikkeussivut 14.12.2026 verrattuna CONFIG.exceptionsiin)
      Pisteet: arvo 2/3 · kiire 2/3 · työ S · myynti 1/3 · uutuus 0/2 = 7
      Mittari: kausivalidoinnin lokissa on poikkeuslistarivi molemmille kaupungeille, ja huhtikuun 2027 ajossa loppuu-WARN näkyy
      ennen kuin lista päättyy 6.5.2027 · tarkistus 2027-04-15 (pisteet ja mittari: CoS 14.12.)
      Oikea data: WARN-rivit verrataan kaupunkien virallisiin poikkeussivuihin kahdessa tapauksessa (tarkistamaton pyhä ja
      loppuva lista); 14.12.2026 vertailu on tämän rivin lähde.
- [x] (PR, 2026-12-22) tests/kausivalidointi.js: tarkistus 5 (hinnaston tarkistuspäivä) varoittaa jo joulukuussa. Nyt `hinnastoTulos` (rivi noin 178)
      antaa vuodenvaihde-WARNin vasta 1.1. alkaen, joten joulukuussa julkaistu hinnanmuutos ehtii voimaan ennen ensimmäistä
      varoitusta. Mitattu 21.12.2026: kahden CONFIGS-kaupungin viralliset hinnastosivut kertovat uudet hinnat 1.1. ja 4.1.2027 alkaen,
      kummallakaan ei ollut `fares.next`iä (lisätty samana päivänä, #230), ja ajo 49736093502 (16.12.) antoi molemmille PASS "hinnat tarkistettu 4.10.2026". Lisää
      `hinnastoTulos`iin sääntö nykyisten 365 ja 180 vrk:n sääntöjen jälkeen: kun `tanaan` on 1.-31.12., `checked` on ennen saman
      vuoden 1.12. eikä `voimaan` ole tänään tai myöhemmin -> WARN "vuodenvaihde lähestyy: tarkista, onko ensi vuoden hinnasto
      julkaistu (tarkistettu X)". runCity lisää WARN-rivin loppuun `cfg.fares.url`in. Tammikuun sääntö ja muut ennallaan. Älä muuta
      hintoja, `checked`-päiviä äläkä `fares.next`-lohkoja (ne ovat ylläpitäjän). Päivitä otsakekommentin kohta 5 (rivi noin 21).
      Todennus: tests/kausivalidointi-hinnasto.test.js: ("4.10.2026", 15.12.2026) -> WARN "lähestyy"; ("4.10.2026", 30.11.2026) ->
      PASS; ("16.12.2026", 22.12.2026) -> PASS; ("4.10.2026", 15.12.2026, "2027-01-04") -> PASS; ("4.10.2026", 15.12.2026,
      "2026-06-01") -> WARN; nykyiset tapaukset vihreinä; mutaatio (joulukuun ehto pois) -> FAIL (ei committiin); `node --check
      tests/kausivalidointi.js`. (tutkimuskierros 2026-12-21, lähde: 13 kaupungin viralliset hinnastosivut 21.12.2026 verrattuna
      CONFIGSin `fares`-lohkoihin ja kausivalidoinnin ajo 49736093502)
      Pisteet: arvo 2/3 · kiire 3/3 · työ S · myynti 1/3 · uutuus 0/2 = 8
      Mittari: joulukuun ajossa WARN jokaiselle kaupungille, jonka hintoja ei ole tarkistettu 1.12. jälkeen eikä tulevaa hinnastoa ole
      kirjattu (ti 29.12.2026, jos rivi on siihen mennessä masterissa, muuten joulukuun 2027 ensimmäinen ajo) · tarkistus 2026-12-30
      (pisteet ja mittari: CoS 21.12.)
      Oikea data: sääntö ajetaan nykyisillä CONFIGSilla (`extractConfigs`) päivällä 2026-12-22, ja tulos on PR:ssä. Kaupungit, joilla
      on `fares.next`, saavat PASSin. 21.12.2026 luetut kaksi muuttuvaa hinnastoa ovat WARN-listalla, ellei niitä ole jo kirjattu.

## Tehdyt

- [x] worker/worker.js: toteuta admin-kirjautumiselle Cloudflare Access -JWT-varmennus
      (`Cf-Access-Jwt-Assertion`) kun `env.ADMIN_ACCESS_AUD` on asetettu, nykyisen
      salasanaistunnon rinnalle (ks. TODO-kommentti `isAdmin`-funktiossa). Todennus: uusi
      yksikkötestirivi worker/*.test.js:ään, joka hyväksyy kelvollisen JWT:n oikealla `aud`:lla
      ja hylkää väärän `aud`:n tai peukaloidun allekirjoituksen.
      (agentin ehdotus 2026-08-29, lähde: koodi/TODO) (PR, 2026-09-04)
- [x] README.md: lisää lyhyt kohta joka vastaa suoraan kysymykseen "missä data on ja mitä
      tapahtuu jos toimittaja katoaa" (data luetaan aina suoraan kaupungin omasta
      Digitransit/Waltti-GTFS-syötteestä avoimella standardilla, Reittari ei tallenna omaa
      kopiota aikatauluista mihinkään, syötteen vaihto on `CONFIG`-muutos, ei koodimuutos).
      Todennus: kohta näkyy README.md:ssä Tekniikka-osion yhteydessä.
      (agentin ehdotus 2026-08-29, lähde: signaali 2026-08-24) (PR, 2026-09-03)
- [x] Livekartan tyhjätila: kun kaupungin feedissä ei ole reaaliaikaa (esim. `?city=raasepori`),
      kartta näyttää nyt tyhjän ruudun. Näytä kartan päällä lyhyt tila "Tässä kaupungissa ei ole
      ajoneuvojen reaaliaikaseurantaa" ja pidä pysäkit näkyvissä. Todennus: smoke-lisäys joka
      avaa livekartan Raaseporissa ja odottaa tilatekstiä; Lahdessa tekstiä ei saa näkyä. (PR, 2026-08-28)
- [x] Pysäkkimonitori (kioski, `#/monitori`): kun verkkoyhteys katkeaa, jalkatekstin "Päivittyy
      reaaliajassa" jäi näyttöön ja lähtöjen minuuttilaskuri jäätyi hetkeen jolloin yhteys
      katkesi, vaikka data ei enää päivittynyt. Näytä nyt sama "ei yhteyttä, viimeksi päivitetty"
      -tila kuin pysäkkisivulla; lähdöt pysyvät ruudulla mutta tila ei enää väitä olevansa
      reaaliaikainen. Todennus: smoke simuloi yhteyskatkon (`page.setOfflineMode`)
      monitorinäkymässä ja odottaa `#mLive`:n vaihtuvan ei yhteyttä -tilaan lähtörivien
      säilyessä. (agentin ehdotus 2026-08-29, lähde: koodi/käyttäjäpolku) (PR, 2026-08-29)
