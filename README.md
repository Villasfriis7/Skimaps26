# Skimaps

Skimaps er en "Google Maps til skisportsområder" - en React Native/Expo-app, der lader
brugeren finde vej i et skiområde via lifter og pister (ikke veje), finde restauranter,
caféer, après-ski, hoteller og ski rental, se venner på kortet og udnytte partner-rabatter.

Appen starter i Verbier, som den er bygget omkring, men man kan skifte til et hvilket som
helst skiområde i verden (se "Skift af skiområde" nedenfor).

Appens tekster er på engelsk (målgruppen er internationale skigæster); kode-kommentarer
og denne README er på dansk.

## Funktioner

- **Explore** - overblik over skiområdet med rigtigt, live vejr (Open-Meteo), seks genveje og
  søgning på tværs af steder, lifter og pister. Søgningen ser bort fra accenter ("medran"
  finder Médran), forstår kategoriord som "hotels", "pizza" og "toilets" og flere ord ad
  gangen ("w hotel", "sled run"). Står man i skiområdet, vises de nærmeste træf først.
- **Steder som liste** - "Restaurants" og "Après-ski" åbner en liste med nærmeste først og
  "Open now", hvor åbningstiderne kendes. Listen kan filtreres til det, man kan nå uden ski
  eller kun på blå pister (så står rutens tid i hver række) og til steder oppe på bjerget.
- **Map** - interaktivt kort over Verbier med ægte geodata fra OpenStreetMap/OpenSkiMap:
  45 lifter, 134 km pister (farvet efter rigtig sværhedsgrad), 322 steder
  (restauranter/caféer/après-ski/hoteller/ski rental) og 20 offentlige toiletter.
  Kortet fylder hele skærmen; søgefelt, filtre og knapper ligger oven på det.
  Baggrunden er et snedækket terrænkort i hele verden (hvidt relief med højdekurver og veje
  fra EOX), med telefonens eget kort nedenunder som reserve og til stednavne; en knap skifter
  til satellit. I Schweiz lægges swisstopos skarpere terrænskygge ovenpå. EOX-kortet er kun
  skarpt til zoom 14-15, så helt tæt på vises i stedet telefonens eget kort (skarpe gader og
  bygninger) under et tyndt hvidt slør. Kortet kan drejes med to fingre, og en kompasknap
  drejer det tilbage med nord op. Den blå prik har en kegle, der viser, hvilken vej man
  kigger (telefonens kompas; demo-placeringen kigger ned ad pisten, til kompasset kan læses).
  Nederst til venstre står vennernes portrætter - et tryk flyver hen til vennen.
  Zoomet ind har pisterne små pile i køreretningen, så man kan se, hvilken vej de går.
  Stregtykkelse og detaljer følger zoom: på afstand er steder små prikker, tæt på får de
  ikoner, og lifter og pister får navne; steder, der ligger oven i hinanden, samles i en
  klynge med et tal. Et tryk på et sted, en lift, en pist, en ven eller et toilet viser ét
  info-kort nederst med handlinger (rute, detaljer, gem) - også pister og kælkebanen, som får
  "Route to the top/start"; et tryk på tomt kort lukker det. Står man i skiområdet, åbner
  kortet omkring ens egen position, som tegnes oven på alle andre markører.
  Signaturforklaringen ligger bag en knap.
- **Rutefinding** - "Route"/"Route here" beregner den hurtigste vej via lifter og pister
  til et sted, en lift, en ven eller et toilet: vælg startpunkt (din position eller en
  liftstation) og niveau - uden ski, blå, rød, sort eller off-piste - og få en
  trin-for-trin-rute, som også kan vises på kortet. Fra kortet tegnes ruten med det samme
  (fra ens position på det gemte niveau), og niveauet kan skiftes på rutekortet; den fulde
  rute-side åbnes med "Steps". "Start" på rutekortet zoomer ind på ens position, drejer
  kortet, så ruten peger opad, og følger med, når man flytter sig; flytter man selv kortet,
  fører "Re-centre" tilbage, og "Overview" viser hele ruten igen. Niveauet huskes; har man aldrig valgt et,
  vises den letteste vej, og appen beder en vælge. Mens ruten vises på kortet, står "Now" og
  "Then" på rutekortet ud fra ens position. Detaljesiden for et sted fortæller, hvor svært det
  er at komme derhen ("Needs a red piste", "27 min by lift - no skiing needed").
- **Friends** - venneliste (eksempeldata, da appen ikke har login endnu). Vennerne vises på
  kortet med profilbilleder, og afstanden til dem regnes ud fra din egen position.
- **Partners** - rabatter hos lokale partnere, filtrérbart efter kategori. Tilbuddene er
  eksempler - der er ingen rigtige aftaler endnu, og det står også i appen.
- **Profile** - demo-profil, skiniveau, **gemte steder** (rigtige, se nedenfor) og kontakten
  "Demo location".

## Demo: placering og billeder

Appen bliver mest vist frem langt fra et skiområde, så to ting er lavet til demoen:

- **Demo-placering:** Står man ikke i det valgte skiområde, viser appen en blå prik på en let
  pist tæt på toppen af hovedliften, og "your location" i ruter, afstande og søgning bruger
  den. Punktet findes ud fra områdets lift- og pistedata, så det virker i alle skiområder.
  Står man faktisk i området (under 30 km fra midten), bruges den rigtige position.
  Kan slås fra under Profile. Se `context/LocationContext.js` og `pickDemoLocation` i
  `utils/resortModel.js`.
- **Eksempelbilleder:** Steder vises med et foto i lister, på kortets info-kort, på Explore
  og øverst på detaljesiden. Fotoene er 18 frit licenserede billeder (restauranter, caféer,
  barer, hoteller, skiudlejning), og de viser **ikke** stederne selv - OpenStreetMap har
  ingen billeder. Det står som "Example photo" på detaljesiden. Vennerne har portrætter fra
  randomuser.me. Se `utils/photos.js` og `assets/photos/CREDITS.md`.

## Skift af skiområde

Øverst på Explore (og under Profile) vælger man skiområde.

- **Klar i appen:** Verbier plus ti områder, der er hentet på forhånd og lagt ind som filer
  i `data/resorts/`: Val Thorens-Orelle, Alpe d'Huez, Zermatt-Cervinia, Ischgl/Samnaun,
  Sölden, Åre, Hemsedal, Trysil, Whistler Blackcomb og Niseko United. De virker med det
  samme og uden net.
- **Alle andre:** Søgefeltet finder skiområder i hele verden via OpenSkiMap. Første gang man
  vælger et, henter appen lifter, pister, steder og toiletter fra OpenStreetMap (Overpass API)
  og højder fra Open-Meteo - typisk 30-60 sekunder - og gemmer området på telefonen, så det
  virker uden net bagefter (`utils/resortData.js`, `utils/resortStore.js`).

Pistefarverne følger landet: blå/rød/sort i Europa, grøn/blå/sort i Nordamerika og
grøn/rød/sort i Japan (`utils/pistes.js`).

Kun Verbier har håndlavet indhold: de fem udvalgte steder og eksempel-partnerne. I andre
områder viser Explore de bedst beskrevne spisesteder, eksempel-vennerne stilles ved rigtige
steder i området, og Partners-fanen siger, at tilbuddene kun findes for Verbier.

De gratis servere har grænser: Overpass er til tider overbelastet (så fejler hentningen, og
man må prøve igen), og Open-Meteo tillader ca. 5.000 højdeopslag i timen pr. forbindelse -
nok til 5-10 områder. Meget store sammenhængende områder (over 16 km i radius) hentes ikke.

## Sådan virker rutefindingen

`utils/routing.js` bygger en graf af lift- og pistedataene: hvert punkt på en pist og hver
liftstation er en knude. Pister kan kun køres nedad, lifter kun opad (gondoler, kabelbaner og
kombinerede lifter også ned), og liftstationer/pist-ender tæt på hinanden forbindes med korte
gå-stykker. Derefter finder Dijkstras algoritme den hurtigste vej. En skiløber sendes kun ned
med en lift, når der ikke er en pist, der er højst syv minutter langsommere.

Uden ski kan man tage lifter med lukkede kabiner. For Verbier er listen i stedet slået op hos
liftselskabet (`pedestrianLifts` i `data/resorts/verbier.js`): den rummer også en stolelift,
men ikke kabelbanen til Mont-Gelé, som kun betjener off-piste.

Tiderne er skøn ud fra typiske ski- og lifthastigheder (hver lift tæller fire minutter til kø
og påstigning), og appen ved ikke, om en lift eller pist er åben i dag.

## Rigtige datakilder (ikke hardcoded)

- **Vejr:** Live data fra [Open-Meteo](https://open-meteo.com) for skiområdets landsby
  (temperatur, snedybde, snefald, 6-dages udsigt) og for midten og toppen af bjerget
  (temperatur, vind, snedybde, frostgrænse). Hentes, når Explore-fanen åbnes, og
  igen når man vender tilbage til den, hvis tallene er over 10 minutter gamle.
- **Gemte steder:** Brugeren kan trykke på hjerte-ikonet på et steds detaljeside for at
  gemme det. Gemte steder gemmes lokalt med `AsyncStorage` og huskes, selv efter appen
  lukkes og genåbnes (se `context/SavedPlacesContext.js`).
- **Position:** Brugerens GPS-position via `expo-location` (se `context/LocationContext.js`).
  Uden for skiområdet bruges demo-placeringen, hvis den er slået til (se ovenfor).
- **Kort-/stedsdata:** For Verbier er lifter, pister, steder og toiletter hentet fra
  OpenStreetMap og OpenSkiMap.org's åbne datasæt under research-fasen af projektet. Andre
  skiområder hentes af appen selv fra de samme kilder. Steder og toiletter er
  afgrænset til dem, der ligger højst 1 km fra en lift eller pist. Pistedatasættet rummer
  også 14 stykker skitur-rute, 11 stykker kælkebane og 7 linjer uden sværhedsgrad; de
  tegnes med deres egen farve og indgår ikke i rutefindingen.
- **Højder:** Start- og sluthøjde for hver lift og pist (`data/elevations.js`) er slået op
  i Open-Meteos Elevation API. Højdemodellen rammer op til 75 m forkert ved stejle toppe, så
  de vigtigste stationer i Verbier har fået de officielle tal (`data/resorts/verbier.js`,
  hvor også to "lifter", der ikke er skilifter, er taget ud).
- **Åbningstider:** "Open now" på et steds detaljeside regnes ud fra OSM's åbningstider
  (i skiområdets tidszone). Kun de almindelige formater forstås - ellers vises teksten uændret.
  Kun hvert femte spisested har åbningstider i OpenStreetMap; mangler de, er rækken en genvej
  til at slå dem op på nettet.

Mock-data (opdigtet eksempeldata): venner, partner-rabatter og brugerprofilen.

## Kildeangivelse

- Kort- og stedsdata © [OpenStreetMap](https://www.openstreetmap.org/copyright)-bidragydere
  (ODbL), lift- og pistedata via [OpenSkiMap](https://openskimap.org).
- Baggrundskort i hele verden: [EOX::Maps](https://maps.eox.at) "Terrain Light"
  { Data © OpenStreetMap contributors and others, Rendering © EOX }. Gratis og uden
  API-nøgle; EOX beder om kildeangivelse og et link tilbage, og serveren er "best effort".
- Baggrundskort i Schweiz: terrænskygge fra Federal Office of Topography
  [©swisstopo](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices):
  gratis og uden API-nøgle, men med en fair use-grænse.
- Nederst ligger Apple Maps (iOS) eller Google Maps (Android), som krediteres af kortet selv.
- Vejr- og højdedata fra [Open-Meteo](https://open-meteo.com) (CC BY 4.0).
- Eksempelbilleder af steder fra [Wikimedia Commons](https://commons.wikimedia.org) under
  frie licenser; fotograf, licens og link for hvert billede står i
  [assets/photos/CREDITS.md](assets/photos/CREDITS.md). Portrætter fra
  [randomuser.me](https://randomuser.me).

Alle krediteres også inde i appen (under kortet, med links ved tryk, og på vejrsiden).

## Tech stack

- Expo (React Native), React Navigation (bund-navigation med 5 faner + stack-navigation
  til detaljesider ovenpå)
- `react-native-maps` til det interaktive kort
- `expo-location` til brugerens position
- `@react-native-async-storage/async-storage` til lokal, persistent lagring
- `@expo/vector-icons` til ikoner

## Mappestruktur

- `screens/` - én fil pr. skærm
- `components/` - små fælles byggeklodser (billeder af steder, profilbilleder)
- `context/` - delt tilstand: valgt skiområde, gemte steder, position og aktiv rute
- `utils/` - ren logik uden UI: rutefinding, søgning, afstande, åbningstider, links, oprydning
  i data, hentning og lagring af skiområder. `utils/resortModel.js` samler alt, appen ved om
  det valgte område
- `data/` - Verbiers geodata, steder og eksempeldata; `data/resorts/` de indbyggede skiområder
- `styles/styles.js` - fælles farver og styles; designreglerne står øverst i filen

## Kom i gang

```bash
npm install
npx expo start
```

## Tests

`npm test` kører godt 700 automatiske tests på 10-15 sekunder (Jest med `jest-expo`) - uden
net og uden telefon. De dækker den rene logik i `utils/` og `data/weather.js`: rutefinding
(i alle 11 indbyggede skiområder, fra hovedliften til hvert sted på hvert niveau), søgning,
åbningstider, pistefarver pr. land, lagring af hentede områder og hentning fra
OpenStreetMap/Open-Meteo med efterlignede svar (`__tests__/fixtures/`). Skærmene, kortet,
`context/` og alt, der kræver en telefon (GPS, rigtige netværkskald), er ikke dækket.

Demovideo: https://youtube.com/shorts/dreyhnMPcoo?is=fh6kMi-d8DRQtNp1
