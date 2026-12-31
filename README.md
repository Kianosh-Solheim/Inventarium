# Inventarium

Et inventarregister for Android og datamaskin, bygd rundt et Obsidian-hvelv. Hver eiendel er ett
Markdown-notat med taggen `Inventarium`, og appen leser og skriver de samme filene som Obsidian.

## Hva appen gjør

- Oversikt som liste, tabell (datamaskin) eller kort, med totalverdi, søk, sortering og filter på plassering.
- Eiendelside med bildegalleri, felter, kvittering (PDF vises i appen) og notater.
- Ny eiendel og redigering: bilder fra kamera eller galleri, rekkefølge, plassering, kvitteringer, notater.
- Bøker som omslag, liste eller **hylle**: en 3D-bokhylle i eik der hver bok får en egen rygg tegnet ut fra tittel og
  forfatter (13 innbindinger). Grupperingen vises som skilt på hyllekanten, og et trykk på en bok åpner den.
  Three.js og ryggskriftene ligger i appen (`lib/three/`, `fonts/shelf/`) og lastes først når hylla vises.
- Eksport til en interaktiv nettside i én HTML-fil, eller til en zip for Obsidian. Begge med logo, navn og
  eksporttidspunkt på forsiden.
- Import av zip-filer, der du velger hva som skal skje med det du har fra før.
- Backup av hele hvelvet som zip-fil eller speilet mappe, manuelt eller automatisk, og gjenoppretting.
- Kan styres med D-pad, spillkontroll eller piltastene: pilene flytter en tydelig ring til nærmeste knapp, lenke eller
  felt i den retningen, midtknappen (eller A) trykker, og B går tilbake. I hylla går venstre og høyre fra bok til bok.
- **3D-visning** av bøker, gaver og andre ting: se avsnittet under.
- Slettede eiendeler flyttes til `.trash` i hvelvet, som i Obsidian.

## Feltene i notatene

| Felt | Innhold |
| --- | --- |
| `Plassering` | Liste, for eksempel `Fantoft` |
| `Photo` | Forsidebildet, `"[[fil.jpg]]"` (brukes av `Inventarium.base`) |
| `Bilder` | Alle bildene når det er flere enn ett |
| `Verdi (kr)` | Tall |
| `Anskaffelse` | Dato, `2025-10-17` |
| `Kvittering/Bankutskrift` | `"[[kvittering.pdf]]"` |
| `tags` | Må inneholde `Inventarium` |

Felt appen ikke kjenner, blir stående urørt. Navn og logo for samlingen lagres i `.inventarium/` i hvelvet.

### Egen mappe til hver ting

Hver ting og bok har sin egen mappe med notatet og filene bare den bruker: bilder, kvittering og 3D-filer. Bilder som
bare 3D-visningen bruker (papir, kort, rygg og bakside), ligger i undermappen `3D-bilder`; er forsiden også omslaget, ligger den ved notatet.

```
Inventarium/Inventarium - alle eiendeler/Lampe/Lampe.md, Lampe.jpg, kvittering.pdf
Inventarium/Inventarium - alle eiendeler/Maleri/Maleri.md
Inventarium/Inventarium - alle eiendeler/Maleri/Ramme/Ramme.md      en del av samlingen Maleri
Inventarium/Bøker/Momo/Momo.md, Momo (omslag).jpg, 3D-bilder/Momo (3D rygg).jpg
Inventarium/Filer/                                                  filer flere ting deler
```

Får tingen nytt navn, flytter hele mappen med. Eldre notater som ligger side om side, leses som før og får egen mappe
når de lagres på nytt, eller alle på én gang med **Rydd i mapper** i innstillingene, som først viser hva som
flyttes. Filer som flere notater bruker, eller som noe lenker til med full sti, blir liggende. Obsidian-tabeller
(`.base`) som bare viser notater rett i mappen (`file.folder == "…"`), endres til å se i undermappene også (`file.inFolder("…")`).

Nye felt (valgfrie, vises som vanlige egenskaper i Obsidian):

| Egenskap | Eksempel | Brukes til |
|---|---|---|
| `Kategori` | `Lyd og bilde` | Verdifall per kategori og statistikk |
| `Garanti til` | `2027-10-17` | Garantivarsel i appen og på telefonen |
| `Strekkode` | `"4548736132597"` | Skanning og oppslag av navn |
| `Anskaffet som` | `Brukt` eller `Gave` | Merke i listen, filter, rapport. Mangler feltet, er tingen kjøpt ny |
| `Nypris (kr)` | `8990` | Hva en brukt ting (eller gave) kostet ny. `Verdi (kr)` er da det du betalte brukt, eller gavens verdi |
| `Kjøpt fra` | `"Finn.no: Ola N."` | Hvem du kjøpte den brukte tingen av |
| `Original kvittering` | `"[[original.pdf]]"` | Første eiers kvittering. Kvitteringen for ditt kjøp (Finn, Vipps, bankutskrift) står i `Kvittering/Bankutskrift` |
| `Gave fra` | `Mormor` | Hvem gaven er fra |
| `Anledning` | `Jul`, `Bursdag`, `Jul 2026` | Hva gaven var til. Året trengs bare når `Anskaffelse` ikke sier det; en julegave med dato i januar regnes til året før |
| `Lapp` | `"God jul!\nKlem, mormor"` | En liten lapp, vist som en papirlapp på tingen |
| `Antall` | `6` | Hvor mange som er igjen av noe som brukes opp. `Verdi (kr)` gjelder alle til sammen |
| `Best før` | `2027-03-01` | Varsel i appen og på telefonen |
| `Brukt opp` | `2027-02-10` | Tingen regnes ikke med lenger, men notatet blir liggende |
| `Årgang`, `Vintype` | `2015`, `Rødvin, Rioja` | Vin: grunnlaget for forslagene fra vinguiden |
| `Drikkes fra`, `Drikkes til` | `2021`, `2030` | Årene vinen er best. Varsel det siste året |
| `Passer til`, `Servering`, `Vininfo fra` | `Lam, vilt`, `16–18 °C`, `Vinguiden i appen (anslag)` | Mat, temperatur og hvor opplysningene er fra |
| `Minst` | `2` | Sier fra når det er så få igjen |
| `Avhendet` | `Solgt`, `Gitt bort`, `Mistet`, `Stjålet`, `Kastet` | Tingen regnes ikke med lenger, men notatet blir liggende |
| `Avhendet dato`, `Avhendet til`, `Fikk igjen (kr)` | `2027-01-03`, `Ola`, `500` | Når, til hvem, og prisen eller erstatningen |
| `Vedlikehold` | `Avkalke, hver 3. måned, sist 2026-10-01` | Én linje per oppgave (dag, uke, måned eller år). Varsel når det er på tide |
| `Dokumenter` | `"[[Bruksanvisning.pdf]]"` | Bruksanvisninger, garantibevis og annet som ikke er kvitteringer |
| `Egen forsikring` | `Selskap, avtale 123` | Holdes utenfor når innboforsikringen sjekkes |

## Mat, vin og annet som brukes opp

Kategoriene **Mat og drikke**, **Vin og brennevin** og **Forbruksvarer** taper ikke verdi med årene og får ingen garantidato.
Andre ting kan også få antall og best før. På siden til tingen er det knapper for **Brukt én** og **Brukt opp**; begge skriver en
linje i historikken, og verdien synker med antallet. Det som er brukt opp, finnes igjen under **Brukt opp** i oversikten.

For vin foreslår appen hva den passer til, serveringstemperatur og når den bør drikkes, ut fra type, område, drue og årgang.
Vinguiden ligger i `js/wine.js` og trenger ikke nett. Årene er vanlige anslag for vintypen, ikke for den enkelte flasken, og det
som står i notatet går alltid foran. Knappene til Vinmonopolet, Vivino og Wine-Searcher åpner et søk i nettleseren.

## Gaver

**Gaver** i oversikten viser alt du har fått, ting og bøker sammen, og kan snevres inn etter anledning, år og hvem gaven
er fra. En gave fra flere (`Gave fra: Filip, Emilie og Teddy`) finnes under hver av dem. Mangler anledningen, men lappen
eller datoen røper den («God jul», 24. desember), foreslår appen den, og den settes først når du trykker.

**Se gavene i 3D** legger gavene fra filteret under juletreet (`Jul`), ved siden av bursdagskaken (`Bursdag`), eller bare
sammen med noen ballonger. Gaver med bilder av innpakningen ser ut som de gjorde, de andre får papir fra appen. Trykk på en
gave for å se hva den er, pakke den opp eller åpne siden dens. Scenen ligger i `js/gifts3d.js`.

## Handleliste, forsikring og flere på én gang

- **Handleliste:** notatet `Handleliste.md` i hvelvet, med én avkrysning per linje, så den kan også brukes i Obsidian. Ting som er
  tomme eller nede på `Minst`, foreslås. Kryss av en ting fra beholdningen, så legges det du kjøpte til antallet og verdien.
- **Forsikring:** under *Statistikk*. Summen og grensen for én ting skriver du inn fra polisen. Appen regner med nyprisen for ting
  som er kjøpt brukt eller fått, og ellers kjøpesummen. Har du LOfavør Innboforsikring, som studentmedlem eller vanlig medlem,
  velger du den i stedet. Da vises grenser og egenandel, og hver ting får delen *Dekning*. Tallene ligger i `js/policy.js`, er lest
  27. desember 2026 og må oppdateres når vilkårene endres.
- **Velg flere** i oversikten setter plassering og kategori på mange ting samtidig, og kan angres.
- **Widget** til startskjermen på telefonen: skann, ny, handleliste, og de tre tingene som haster mest. Den oppdateres når du
  forlater appen, og én gang i døgnet.

## Statistikk, verdifall, garantier og rapport

- **Anslått verdi i dag:** kjøpesum minus en fast prosent per år for kategorien (avtagende, aldri under 10 %).
  Prosentene endres under *Innstillinger → Verdifall* og lagres i `.inventarium/innstillinger.json`.
- **Statistikk:** verdi per kategori, plassering og år, og kjøpt verdi og anslått verdi over tid.
- **Garantier:** varsel i oversikten, og på telefonen et varsel når garantien nærmer seg og igjen en uke før.
- **Strekkode:** skann med telefonen (Googles skanner, ingen kameratilgang for appen). Med nett slås navnet opp
  hos UPCitemdb (gratis, 100 oppslag i døgnet) og ellers Open Products Facts og Open Food Facts. Kan slås av.
- **QR-etiketter:** *Eksport → QR-etiketter*, ark med 3 × 8 etiketter (70 × 37 mm). Skann en etikett for å åpne eiendelen.
- **Forsikringsrapport:** *Eksport → Forsikringsrapport*, velg «Lagre som PDF» i utskriftsvinduet.

## Oppbygning

- `app/src/main/assets/web/` – hele grensesnittet (HTML, CSS, JavaScript). Samme kode kjører i appen og
  i nettleseren.
- `app/src/main/java/no/kianosh/inventarium/` – Android-skallet: én WebView, mappetilgang (SAF),
  filvelger og kamera, lagring av eksporter og backup.
- `tools/lag-rompakke.py` – lager zip-filene til siden *Rom*, se [3D-rom](#3d-rom).
- `web-tests/` – tester av notatlesingen: `node --test web-tests/*.test.js`.
- `app/src/test/` – tester av tilgangen for KI-assistenter og av rompakkene: `gradle :app:testDebugUnitTest`.

## Bygg og installasjon

GitHub Actions bygger appen ved hver push til `main`.

1. Uten signeringsnøkkel lages en test-APK (signert med en debug-nøkkel). Den ligger under
   *Actions → siste kjøring → Artifacts* og kan installeres direkte.
2. For ordentlige versjoner som appen kan oppdatere selv, legg inn tre secrets under
   *Settings → Secrets and variables → Actions*: `KEYSTORE_BASE64`, `STORE_PASSWORD` og `KEY_PASSWORD`.
   Lag nøkkelen slik, og ta vare på `.jks`-filen og passordene:

   ```sh
   keytool -genkeypair -v -keystore release.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
   base64 -w0 release.jks   # dette er KEYSTORE_BASE64
   ```

   Da lages en GitHub Release med `Inventarium-<versjon>.apk` og `Inventarium-web-<versjon>.zip`.
   Test-APK-en og den signerte appen har ulik signatur, så avinstaller test-versjonen før du installerer den signerte.

### Oppdateringer i appen

Appen ser selv etter nye versjoner blant utgivelsene i dette repoet (én gang om dagen, og når den åpnes),
og kan slås av under *Innstillinger → Oppdateringer*. Det er det eneste appen bruker nettet til.

- Den nye APK-en lastes ned, og appen sjekker at den er signert med samme nøkkel som appen som er installert.
- Første gang spør Android om Inventarium får installere apper, og du bekrefter installasjonen.
- Fra Android 12 går senere oppdateringer uten spørsmål, så lenge appen er lukket. Er appen åpen,
  vises «Versjon X er klar» med en knapp, så ingenting lukkes midt i en redigering.
- Bare signerte utgivelser (punkt 2) kan installeres slik. Test-APK-er fra Artifacts oppdateres ikke.

## Bøker og samlinger

Hver bok er et eget notat med taggen `Bok` (ikke `Inventarium`, så bøkene holder seg utenfor hovedlisten):

```
Inventarium/Bøker/<samling>/<tittel>/<tittel>.md    bøker i en samling
Inventarium/Bøker/<tittel>/<tittel>.md              enkeltbøker
```

Egenskaper: `Forfatter`, `Utgitt`, `ISBN`, `Lest`, `Lest dato`, `Samling: "[[<eiendelen med kvitteringen>]]"`, `Photo` (omslag),
og for enkeltbøker gjerne `Verdi (kr)`, `Anskaffelse` og `Kvittering/Bankutskrift`. Bøker kan også merkes `Anskaffet som`, med de samme feltene som eiendeler. Bøker i en samling telles ikke i totalen; samlingens kjøpesum dekker dem.
ISBN kan skannes, og med nett hentes tittel, forfatter, år og omslag fra Open Library eller Google Books.
Ved eksport velger du hvilke bøker i hver samling som skal være med; de vises på en egen side som et rutenett.

## Importer en zip

**Ny** → **Importer zip**, eller del en zip til appen fra Filer, e-post eller nettleseren. Alle slags zip-filer kan brukes: en backup eller eksport herfra, en Obsidian-mappe med en annen oppbygning, løse notater, eller mapper med bare bilder og kvitteringer (hver mappe blir en eiendel). Notater uten taggen Inventarium eller Bok gjenkjennes på feltene sine, og du kan endre hva de skal være.

Før noe lagres, vises hva som er nytt, hva som er helt likt (hoppes over) og hva som finnes fra før med forskjeller. En ting kjennes igjen på navnet, ellers på ISBN, serienummer, IMEI eller strekkode. For hver kollisjon vises begge versjonene side om side, med fire valg:

- **Behold min**: ingenting endres.
- **Bruk den fra zip**: den gamle versjonen, og filer bare den brukte, går til `.trash`.
- **Slå sammen**: tomme felt fylles fra zip-filen, bilder, kvitteringer og historikk fra begge beholdes, og der begge har en verdi, gjelder din med mindre du trykker på den andre. Det gamle notatet går til `.trash`.
- **Behold begge**: den fra zip-filen får et tall i navnet.

Hver ting legges i sin egen mappe med filene sine, og 3D-bildene i undermappen `3D-bilder`. En fil med et navn som er i bruk, får et nytt navn, og lenkene følger med. Skjulte mapper (`.obsidian`, `.inventarium`) hentes ikke, så innstillingene endres ikke. Koden ligger i `js/zipimport.js`.

## Importer bøker fra CSV

På Bøker-siden: **Importer CSV**. Appen leser eksport fra Libib, Goodreads og StoryGraph, og vanlige regneark med en tittelkolonne (komma, semikolon eller tabulator). Den finner ut hvilke rader som er bøker (Libibs `item_type`, ISBN, eller en forfatterkolonne) og hopper over filmer, musikk og spill. Bøker som allerede finnes (samme ISBN, eller samme tittel og forfatter) er ikke valgt.

Hver bok blir et eget notat i Bøker-mappen, eventuelt i en samling, med Forfatter, Utgitt, ISBN, Lest, Lest dato og Verdi (kr) når filen har dem, pluss Forlag, Sider, Serie, Emner og Lagt til. Beskrivelsen blir teksten i notatet. Når oppslag på nett er slått på, hentes omslag og manglende år og forfatter fra Open Library og Google Books. Bøker som mangler omslag kan hentes senere med **Hent manglende omslag** på samme side. Koden ligger i `js/csv.js`.

## Les kvittering

*Les kvittering* (på oversikten, og når du legger en kvittering på en eiendel) finner butikk, kjøpsdato,
ordrenummer, totalbeløp og varelinjene, og foreslår en eiendel per vare med verdi og kategori. Står det
flere varer på kvitteringen, velger du hvilke som legges inn; ligner en vare på noe du allerede har,
foreslås det å legge kvitteringen til den i stedet. Alt leses på enheten: teksten i PDF-en direkte, og
bilder med tekstgjenkjenning (ML Kit i appen og i nettleser via telefonen, Tesseract i PC-versjonen,
bygget av `tools/make-ocr.js`). Tolkingen ligger i `js/receipt.js` og er den samme overalt.

## 3D-visning

*Vis i 3D* på en bok eller ting. Dra for å snu, også opp og ned, så alle sider kan ses. *Snu* viser baksiden eller undersiden med ett trykk. Knip for å zoome. I skjemaet, under *3D-visning*, legger du inn det som skal vises:

Bøker i seriene **Penguin Classics** og **Little Black Classics** får rygg og bakside i seriens egen stil når de ikke er fotografert (`js/penguin.js`): farger, hvitt bånd, pingvin og nummer hentes fra bildet av forsiden, og forfatter, tittel, omtale og strekkode fra notatet. Serien kjennes igjen på omslaget, eller på `Serie`, `Samling` eller `Forlag`. Uten bilde lages også forsiden. Egne bilder av rygg og bakside går foran. De samme omslagene brukes på hyllen.

| Egenskap | Innhold |
|---|---|
| `3D forside`, `3D rygg`, `3D bakside` | Bilde av hver side av boken eller esken. En bok uten disse vises med omslaget og en rygg i samme farge |
| `3D topp` | Toppen av en eske, for eksempel med etiketten |
| `3D brett` | Når tingen er et brettet ark: felter bortover og nedover, som `2 x 4`. Arket ligger brettet i pakken og brettes ut når den pakkes opp. Trenger bare `3D forside` |
| `3D innpakning`, `3D innpakning side`, `3D innpakning ende`, `3D innpakning bak` | Gaven slik den var pakket inn. Bare forsiden trengs. *Pakk opp* bretter ut papiret |
| `3D innpakningstype` | `Pose` når gaven lå i en gavepose: innholdet løftes opp av den, og kortet henger på hanken. `Rull` når pakken er lang og avrundet: ett bånd går rundt midten, og bare over- og underside trengs |
| `3D sløyfe` | Bånd og sløyfe rundt pakken: `Rød`, `Vinrød`, `Gull`, `Sølv`, `Grønn`, `Blå`, `Hvit`, `Svart`, `Naturbrun` eller en fargekode som `"#a80f1e"`, eller flere bånd sammen, som `Rød, hvit og grønn`. Pakken ligger da med sløyfen opp, og bildene tas uten båndet |
| `3D papir` | `Blankt`, `Matt`, `Blankt og slitt`, `Matt og slitt` eller `Folie`: papiret får runde bretter, små krøller og gjenskinn, båndet blir krøllet med saks, og med `slitt` får papiret slitte kanter og hjørner. Gjelder pakker, ruller og gaveposer. `3D innpakning høyre side` kan legges til når høyre side er ulik venstre, og `3D innpakning topp` når øvre ende er ulik den nedre |
| `3D sløyfetype` | `Enkel` når ett bånd går rundt pakken og er knyttet for hånd med én løkke, `Lange krøller` når båndet går begge veier og har lange ender i spiral, med lappen hengende i båndet, `Hyssing` når pakken er knyttet med hyssing begge veier. Brukes sammen med `3D papir` |
| `3D konvolutt` | Forsiden av konvolutten som ligger under hyssingen. Med `Lange krøller` ligger den på skrå under båndet, og krøllene samler seg til høyre for den. Trykk på konvolutten eller velg «Konvolutten» for å se den lukket fra alle sider. «Ta ut kortet», eller et trykk til, åpner den, og kortet glir ut |
| `3D kort`, `3D kort innside`, `3D kort bakside` | Kortet som fulgte med. Det kan åpnes. Uten bilde av innsiden står teksten fra `Lapp` der. Med forside og bakside, men ingen innside, er det et kort uten brett som kan snus, og et bilde med gjennomsiktig bakgrunn (PNG, WebP) gir kortet sin egen form |
| `3D kort overflate` | `Rød glitter` (eller en annen farge fra listen over) dekker forsiden av et kort uten brett med glitter som glimter når kortet snus. Omrisset hentes fra bildet i `3D kort` |
| `3D kort folie` | Hvor det er gullfolie på forsiden av et brettet kort: et bilde like stort som `3D kort`, hvitt der folien er, blått der det er gullglitter og svart ellers. Folien speiler rommet, og glitteret glimter når kortet snus |
| `3D eske`, `3D eske bak`, `3D eske over`, `3D eske under`, `3D eske ende`, `3D eske bortre ende`, `3D eske klaff` | Pappesken gaven ble sendt i. Bare forsiden (med adressen) trengs. *Åpne esken* åpner enden til venstre, og den innpakkede gaven glir ut. Er bildet av forsiden høyere enn det er bredt, står esken og åpnes i toppen. Et kort som ikke henger på pakken, ligger ved siden av den i esken og kommer ut sammen med den, men ikke når det har sin egen konvolutt. Bildene av sidene står med adressesiden opp, og klaffen, som var brettet inn, har bretten mot esken nederst |
| `3D-modell` | GLB-, STL- eller OBJ-filer, for eksempel fra en skanneapp (uten Draco-komprimering, høyst 60 MB). Metall og blankt glass i en GLB speiler et rom med vinduer, så gull og folie glimter når tingen snus. Har en bok en modell, vises den som boken i stedet for bildene av sidene. Flere modeller får navn etter det som står i parentes i filnavnet: `Tittel (uten bånd).glb` blir *Uten bånd* |

Bildene kan tas på skrå: dra fire hjørner på plass, så rettes siden opp, og målene regnes ut fra perspektivet
(`js/straighten.js`). Visningen ligger i `js/view3d.js`. 3D-visningen er ikke med i HTML-eksporten, men filene er med i
Obsidian-zipen og i backupen.

## 3D-rom

Siden *Rom* på telefonen åpner 3D-rom som er laget som nettsider med three.js: en gang med dører, og stedene bak dem.
Rommene følger ikke med appen og ligger ikke her. De hentes på telefonen som en **rompakke**, én eller flere zip-filer, med
*Hent rompakke* eller ved å dele zip-filene til Inventarium. De legges i appens eget lager på telefonen, og er ikke med i hvelvet, eksporten
eller backupen. Med *Åpne i nettleser* kan de også åpnes på en datamaskin på samme Wi-Fi, etter innlogging med PIN-koden. **Legg aldri rom, bilder eller data fra et hjem i dette repoet; det er åpent for alle.**

Et rom vises i full skjerm i en egen prosess (`RoomActivity.kt`), uten tilgang til hvelvet og uten internett. three.js r128 og skriftene kommer
fra appen. Det rommet lagrer i `localStorage`, blir på telefonen. Tilbake-knappen går fra et sted ut i gangen, og fra gangen til appen.
I nettleseren åpnes rommet i en egen fane, og det som lagres, blir i den nettleseren. Skriptene i rommene får bare hente filer fra rompakken.
Kartet kan skjules i alle rom; rom som ikke har knappen (`#mapH`) selv, får den av `web/rom/start.js`, og valget gjelder overalt.

Pakken lages med `python3 tools/lag-rompakke.py <mappe med sidene> <beskrivelse.json> <mappe til zip-filene> [--maks MB]`. Beskrivelsen er:

```json
{
  "rom": [
    { "id": "gang", "navn": "Gangen", "tekst": "Døren til alle stedene", "side": "index.html", "bilde": "view.webp" },
    { "id": "stue", "navn": "Stuen", "side": "stue/index.html", "bilde": "view_stue.webp" }
  ],
  "lenker": { "https://eksempel.no/stue": "stue/index.html" },
  "lagret": "lagret.json"
}
```

`lenker` (kan utelates) sier hvilke nettadresser som er et rom i pakken. `lagret` (kan utelates) er en fil med det som var lagret i rommene fra før,
fra nøkkel i `localStorage` til innhold; det brukes når telefonen ikke har noe nyere (feltet `t`). Med `--maks` blir pakken delt i flere zip-filer.

## Finn bilde

*Finn bilde* i skjemaet åpner Google Bilder med navnet på eiendelen. På telefonen trykker du lenge på
bildet, velger *Del* og *Inventarium*, så havner det på eiendelen du holder på med (eller en ny).
På PC kopierer du bildet og limer det inn i skjemaet (Ctrl+V), eller drar en bildefil inn.

## Åpne i nettleser (PIN-kode)

Under *Innstillinger → Åpne i nettleser* kan telefonen gjøre inventaret tilgjengelig for en nettleser på
samme Wi-Fi, som i Marginalia Lectoris. Telefonen viser en adresse (`http://inventarium.local:8080` eller
en IP-adresse) og en sekskifret PIN-kode, også i varselet. Nettleseren husker innloggingen i 30 dager.
Alt går over det lokale nettet; serveren slås av etter en time uten bruk, eller fra varselet.
Fem feil PIN-koder på rad låser i ett minutt.

## KI-assistenter

En KI-assistent på samme Wi-Fi kan lese inventaret og foreslå nye ting og endringer mens *Åpne i nettleser* er på. Den kan
ikke lagre noe: forslagene legger seg under *Forslag* i appen, der hvert av dem godkjennes, endres først eller avvises.

1. Åpne inventaret i nettleseren på datamaskinen, gå til *Innstillinger → KI-assistenter* og lag en nøkkel.
2. Kopier det som passer assistenten. Nøkkelen vises bare da, og kan fjernes igjen når som helst.

| Adresse | Til |
|---|---|
| `/mcp` | Assistenter som snakker MCP (Streamable HTTP, både 2026-07-28 og de tidligere utgavene), for eksempel Claude Code |
| `/ai` | Alle andre: en veiledning i klartekst, og de samme verktøyene som vanlige nettkall med JSON (`/ai/openapi.json`) |

Nøkkelen sendes som `Authorization: Bearer <nøkkel>`. Assistenten ser bare notater med taggene `Inventarium` og `Bok` og filene de
lenker til, ikke resten av hvelvet, og den kan ikke foreslå sletting. Forslag og filer som følger med, ligger i appens eget lager til de er besvart.
Trafikken på Wi-Fi-et er ikke kryptert, akkurat som når nettleseren brukes, så bruk det bare på et nett du stoler på.
Koden ligger i `Assistant.kt`, `Suggestions.kt`, `Notes.kt`, `AssistantAccess.kt` og `js/suggest.js`.

## På datamaskinen

Pakk ut `Inventarium-web-<versjon>.zip`, åpne `index.html` i Chrome eller Edge og velg hvelvmappen.
Nettleseren spør om lov til å lese og skrive i mappen. Backup lastes ned som en zip-fil.
