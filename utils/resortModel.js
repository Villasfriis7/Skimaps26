import { buildGraph, findRoute } from './routing';
import { buildPisteGroups } from './pisteGroups';
import { cleanPisteName, pisteKind } from './pistes';
import { placeCategory } from './places';
import { distanceMeters, lineLengthMeters, bearingDegrees } from './geo';

// ALT, APPEN VED OM DET VALGTE SKIOMRÅDE
//
// Et skiområde (data/resorts/verbier.js eller et hentet fra
// utils/resortData.js) er rå data: lifter, pister, steder. buildModel() lægger
// alt det afledte ovenpå - opslag, "nærmeste lift", hele pister samlet af
// stykker, grafen til rutefinding, hvor ruter starter - så skærmene ikke selv
// skal regne det ud, og så intet i appen længere antager, at vi er i Verbier.
//
// Skærmene får modellen via useResort() (context/ResortContext.js).

const VILLAGE_RADIUS_M = 350;
const VILLAGE_MIN_PLACES = 4;
const MAIN_LIFT_TYPES = ['gondola', 'cable_car', 'mixed_lift', 'chair_lift'];

// Tæller hurtigt steder i nærheden af et punkt (gitter på ca. 400 m).
function placeCounter(places) {
  const CELL = 0.004;
  const grid = new Map();
  for (const place of places) {
    const key = `${Math.floor(place.latitude / CELL)}:${Math.floor(place.longitude / CELL)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(place);
  }
  return (point, radius) => {
    const lat0 = Math.floor(point.latitude / CELL);
    const lon0 = Math.floor(point.longitude / CELL);
    let count = 0;
    for (let i = -1; i <= 1; i++) {
      // Tre celler til hver side i øst-vest: cellerne er smalle langt mod nord.
      for (let j = -3; j <= 3; j++) {
        for (const place of grid.get(`${lat0 + i}:${lon0 + j}`) || []) {
          if (distanceMeters(place, point) <= radius) count += 1;
        }
      }
    }
    return count;
  };
}

// Eksempel-venner til skiområder uden håndlavet indhold: de samme fire
// opdigtede personer, stillet ved rigtige steder i området, så "venner på
// kortet" kan prøves overalt. (Verbier har sine egne i data/friends.js.)
const DEMO_FRIENDS = [
  { id: 'f1', name: 'Emma', initials: 'E', color: '#c2410c', online: true },
  { id: 'f2', name: 'Lucas', initials: 'L', color: '#1d6f8f', online: true },
  { id: 'f3', name: 'Oliver', initials: 'O', color: '#17734a', online: true },
  { id: 'f4', name: 'Sophie', initials: 'S', color: '#7d3c98', online: false },
];

// En ven "på ski": en tredjedel nede ad en navngivet pist (ikke den,
// demo-placeringen står på) tæt på midten af hovedliften. Stod vennen i
// stedet midt på liften, endte ruten hen til dem med en lang gåtur.
// `reachable(point)` svarer 'ski' (man kan køre helt derhen), 'walk' (ruten
// slutter med et stykke til fods) eller null (ingen rute). Den nærmeste pist,
// man kan køre hen til, vælges - ellers den nærmeste, man kan nå til fods.
// Højst de 40 nærmeste prøves; kan ingen nås, returneres null.
function friendOnPiste(pistes, near, avoid, reachable) {
  const candidates = [];
  for (const piste of pistes) {
    if (pisteKind(piste) !== 'downhill' || piste === avoid) continue;
    const name = cleanPisteName(piste.name);
    if (!name || !['novice', 'easy', 'intermediate'].includes(piste.difficulty)) continue;
    if (lineLengthMeters(piste.coordinates) < DEMO_MIN_PISTE_M) continue;
    const point = piste.coordinates[Math.floor(piste.coordinates.length / 3)];
    candidates.push({ meters: distanceMeters(point, near), point, name });
  }
  candidates.sort((a, b) => a.meters - b.meters);
  let best = null;
  let onFoot = null;
  for (const candidate of candidates.slice(0, 40)) {
    const how = reachable(candidate.point);
    if (how === 'ski') {
      best = candidate;
      break;
    }
    if (how === 'walk' && !onFoot) onFoot = candidate;
  }
  // Kan ingen af dem nås, står vennen på liften i stedet (se demoFriends).
  best = best || onFoot;
  if (!best) return null;
  return {
    // "Skiing piste 6", men "Skiing Plein Sud".
    status: /^\d/.test(best.name) ? `Skiing piste ${best.name}` : `Skiing ${best.name}`,
    latitude: best.point.latitude,
    longitude: best.point.longitude,
  };
}

function demoFriends({ allPlaces, defaultLift, liftBottom, pistes, demoLocation, reachable }) {
  if (!defaultLift) return [];
  const base = liftBottom(defaultLift);
  const nudge = (point) => ({ latitude: point.latitude + 0.00017, longitude: point.longitude + 0.00029 });
  const byDistance = (list) =>
    [...list].sort((a, b) => distanceMeters(a, base) - distanceMeters(b, base));
  const eating = allPlaces.filter((p) => ['restaurant', 'cafe'].includes(placeCategory(p)));
  const bars = allPlaces.filter((p) => placeCategory(p) === 'apres_ski');
  const inVillage = byDistance(eating)[0];
  const onMountain = byDistance(eating).reverse().find((p) => distanceMeters(p, base) < 6000);
  const bar = byDistance(bars)[0] || byDistance(eating)[1];
  // Midt på liften - dér omkring står vennen "på ski" (eller på selve liften,
  // hvis området ingen navngivne pister har). Mange lifter er kun tegnet med
  // to punkter (bund og top); så er "det midterste punkt" topstationen.
  const line = defaultLift.coordinates;
  const middle =
    line.length === 2
      ? {
          latitude: (line[0].latitude + line[1].latitude) / 2,
          longitude: (line[0].longitude + line[1].longitude) / 2,
        }
      : { latitude: line[Math.floor(line.length / 2)].latitude, longitude: line[Math.floor(line.length / 2)].longitude };

  const skiing = friendOnPiste(pistes, middle, demoLocation?.piste, reachable);

  const spots = [
    inVillage && { status: `At ${inVillage.name}`, ...nudge(inVillage) },
    skiing || { status: `On the ${defaultLift.name} lift`, ...middle },
    onMountain && onMountain !== inVillage && { status: `At ${onMountain.name}`, ...nudge(onMountain) },
    bar && bar !== inVillage && { status: `Last seen at ${bar.name}`, ...nudge(bar) },
  ];
  return DEMO_FRIENDS.map((friend, i) => (spots[i] ? { ...friend, ...spots[i] } : null)).filter(Boolean);
}

// DEMO-PLACERING
//
// I en demo står ingen i skiområdet. Så kan appen vise brugeren på en pist i
// stedet (context/LocationContext.js): på en let, navngivet pist tæt på
// toppen af hovedliften - dér, man typisk står efter den første tur op.
// Punktet er et af pistens egne punkter, så rutefindingen kan starte derfra.
// Det ligger to tredjedele nede ad pisten: på midten står pistens navn på
// kortet, og øverst ligger liftstationen med sine markører.
// Virker i alle områder, fordi det kun bruger lift- og pistedataene.
const DEMO_EASE = ['easy', 'intermediate', 'advanced'];
const DEMO_MIN_PISTE_M = 300;
// En sværere pist vælges kun, hvis den lette ligger mere end 1 km længere væk
// pr. trin; en pist uden navn "koster" 500 m.
const DEMO_HARDER_M = 1000;
const DEMO_UNNAMED_M = 500;

function pickDemoLocation(pistes, near) {
  const candidates = [];
  for (const piste of pistes) {
    if (pisteKind(piste) !== 'downhill') continue;
    const ease = DEMO_EASE.indexOf(piste.difficulty === 'novice' ? 'easy' : piste.difficulty);
    if (ease < 0 || lineLengthMeters(piste.coordinates) < DEMO_MIN_PISTE_M) continue;
    const index = Math.floor((piste.coordinates.length * 2) / 3);
    const point = piste.coordinates[index];
    const score =
      (near ? distanceMeters(point, near) : 0) +
      ease * DEMO_HARDER_M +
      (cleanPisteName(piste.name) ? 0 : DEMO_UNNAMED_M);
    candidates.push({ score, point, piste, index });
  }
  candidates.sort((a, b) => a.score - b.score);
  const best = candidates[0];
  if (!best) return null;
  // Hvilken vej kigger man? Ned ad pisten: OpenStreetMap tegner pister i
  // køreretningen, så det er retningen mod pistens næste punkt.
  const line = best.piste.coordinates;
  const heading =
    best.index + 1 < line.length
      ? bearingDegrees(best.point, line[best.index + 1])
      : bearingDegrees(line[best.index - 1], best.point);
  return { latitude: best.point.latitude, longitude: best.point.longitude, piste: best.piste, heading };
}

// VEJR OPPE PÅ BJERGET
//
// Brugertests viste, at skiløbere vil kende vind, temperatur og sne dér, hvor
// de står på ski - ikke nede i landsbyen. Derfor finder vi op til tre højder
// at hente vejr for: landsbyen, midt på bjerget og toppen. Liftstationerne er
// de eneste punkter på bjerget, vi kender højden på, så dem vælger vi imellem.
//
// Er toppen under 150 m over landsbyen, er vejret det samme begge steder, og
// så nøjes vi med landsbyen. Det samme gør vi, når vi ingen højder kender.
const TOP_MIN_RISE_M = 150;
// To stationer under 50 m fra hinanden er samme sted (fx to lifter, der
// mødes på samme plateau) - dem viser vi aldrig som to forskellige højder.
const SAME_PLACE_M = 50;
// Højderne kommer fra en højdemodel med ca. 90 m opløsning, så stationer
// inden for 50 m af "halvvejs" er lige gode. Blandt dem tager vi den, der
// ligger mellem landsbyen og toppen - i store, sammenbyggede områder havnede
// "midt på bjerget" ellers i en helt anden dal (Verbier: 11 km væk i Thyon).
const MID_TOLERANCE_M = 50;

const lowest = (list, score) =>
  list.reduce((best, item) => (score(item) < score(best) ? item : best), list[0]) || null;

// `village` er { point, elevation } (højden må gerne mangle), `stations` er
// liftstationerne fra buildModel(). Returnerer landsby -> midt -> top.
export function pickWeatherLevels(village, stations) {
  const villageLevel = {
    id: 'village',
    label: 'Village',
    point: village.point,
    elevation: Number.isFinite(village.elevation) ? Math.round(village.elevation) : null,
  };
  const known = stations.filter((station) => Number.isFinite(station.elevation));
  if (!village.point || known.length === 0) return [villageLevel];

  // Kender vi ikke landsbyens højde, regner vi fra den lavest liggende station.
  const base = villageLevel.elevation ?? Math.min(...known.map((station) => station.elevation));
  const top = lowest(known, (station) => -station.elevation);
  const rise = top.elevation - base;
  if (rise < TOP_MIN_RISE_M || distanceMeters(top, village.point) < SAME_PLACE_M) return [villageLevel];

  // Midt på bjerget: stationen tættest på halvvejs i højde. Den skal ligge i
  // den midterste halvdel af stigningen - ellers ville "Mid-mountain" i små
  // områder blive et børnebånd lige ved landsbyen eller en nabo til toppen.
  const half = base + rise / 2;
  const off = (station) => Math.abs(station.elevation - half);
  const detour = (station) => distanceMeters(village.point, station) + distanceMeters(station, top);
  const candidates = known.filter(
    (station) =>
      off(station) <= rise / 4 &&
      distanceMeters(station, top) >= SAME_PLACE_M &&
      distanceMeters(station, village.point) >= SAME_PLACE_M
  );
  const halfway = candidates.filter((station) => off(station) <= MID_TOLERANCE_M);
  const mid = halfway.length ? lowest(halfway, detour) : lowest(candidates, off);

  const level = (id, label, station) => ({
    id,
    label,
    point: { latitude: station.latitude, longitude: station.longitude },
    elevation: Math.round(station.elevation),
  });
  return [villageLevel, mid && level('mid', 'Mid-mountain', mid), level('top', 'Top', top)].filter(Boolean);
}

// Uden håndplukkede steder viser Explore de spisesteder, vi ved mest om.
function bestDocumented(allPlaces) {
  const score = (p) => (p.openingHours ? 2 : 0) + (p.website ? 1 : 0) + (p.phone ? 1 : 0) + (p.cuisine ? 1 : 0);
  return allPlaces
    .filter((p) => ['restaurant', 'cafe'].includes(placeCategory(p)))
    .map((place) => ({ place, score: score(place) }))
    .sort((a, b) => b.score - a.score || a.place.name.localeCompare(b.place.name))
    .slice(0, 5)
    .map(({ place }) => place);
}

// En linje, der er mærket "extreme" - eller "expert" uden navn uden for
// Nordamerika, hvor "expert" er dobbelt sort - er ikke en præpareret pist.
// I Verbier er det fx en 9 km lang nedkørsel fra Rosablanche uden en eneste
// lift i nærheden. Den tegnes og regnes som off-piste: stiplet på kortet,
// ikke med i "km pister", og kun i ruter på off-piste-niveau.
function asMarked(piste, convention) {
  if (pisteKind(piste) !== 'downhill') return piste;
  const unpisted =
    piste.difficulty === 'extreme' ||
    (piste.difficulty === 'expert' && convention !== 'north_america' && !cleanPisteName(piste.name));
  return unpisted ? { ...piste, difficulty: 'freeride' } : piste;
}

const MOUNTAIN_ABOVE_BASE_M = 150;

export function buildModel(resort) {
  const { lifts } = resort;
  const pistes = resort.pistes.map((piste) => asMarked(piste, resort.convention || 'europe'));
  const elevations = resort.elevations || {};
  const pois = resort.pois || [];

  // Ét samlet opslag over alle steder: de kuraterede (pois) plus OSM-stederne.
  // Et kurateret sted erstatter sin OSM-udgave via `replaces`, så det samme
  // sted aldrig optræder to gange.
  const replacedIds = new Set(pois.map((poi) => poi.replaces).filter(Boolean));
  const osmPlaces = (resort.places || []).filter((place) => !replacedIds.has(place.id));
  const allPlaces = [...pois, ...osmPlaces];
  const placesById = new Map(allPlaces.map((place) => [place.id, place]));
  const findPlace = (id) => placesById.get(id) || null;

  // Alle liftstationer (bund og top) med navn - til "nærmeste lift".
  const stations = lifts.flatMap((lift) => {
    const first = lift.coordinates[0];
    const last = lift.coordinates[lift.coordinates.length - 1];
    const [startElev, endElev] = elevations[lift.id] || [];
    const firstIsBottom = startElev === undefined || startElev <= endElev;
    // Højden følger punktet (første punkt = første højde), også når liften er
    // tegnet oppefra og ned - ellers får topstationen bundens højde.
    return [
      { lift, end: firstIsBottom ? 'bottom' : 'top', elevation: startElev, ...first },
      { lift, end: firstIsBottom ? 'top' : 'bottom', elevation: endElev, ...last },
    ];
  });

  // Nærmeste liftstation til et punkt: { lift, end: 'bottom'|'top', meters }.
  // En bundstation foretrækkes, når den ligger næsten lige så tæt på: folk
  // kender et sted som "ved Médran", ikke som "ved toppen af gondolen fra
  // dalen", selvom den station ligger 100 m nærmere.
  const PREFER_BOTTOM_M = 150;
  const nearestLiftStation = (point) => {
    let best = null;
    let bestBottom = null;
    for (const station of stations) {
      const meters = distanceMeters(point, station);
      if (!best || meters < best.meters) best = { lift: station.lift, end: station.end, meters };
      if (station.end === 'bottom' && (!bestBottom || meters < bestBottom.meters)) {
        bestBottom = { lift: station.lift, end: station.end, meters };
      }
    }
    return bestBottom && bestBottom.meters <= best.meters + PREFER_BOTTOM_M ? bestBottom : best;
  };

  // Øverste ende af en pist eller kælkebane - der, hvor man starter.
  const pisteTop = (group) => {
    let top = null;
    for (const piste of group.pistes) {
      const [startElev, endElev] = elevations[piste.id] || [];
      const first = piste.coordinates[0];
      const last = piste.coordinates[piste.coordinates.length - 1];
      // Uden højder: OpenStreetMap tegner pister i køreretningen.
      const candidates =
        startElev === undefined ? [{ point: first, elevation: 0 }] : [
          { point: first, elevation: startElev },
          { point: last, elevation: endElev },
        ];
      for (const candidate of candidates) {
        if (!top || candidate.elevation > top.elevation) top = candidate;
      }
    }
    return top ? { latitude: top.point.latitude, longitude: top.point.longitude } : null;
  };

  // Bundstationen for en lift - bruges som startpunkt i rutefindingen.
  const liftBottom = (lift) => {
    const station = stations.find((s) => s.lift.id === lift.id && s.end === 'bottom');
    return { latitude: station.latitude, longitude: station.longitude };
  };

  const { groups: pisteGroups, groupOf: pisteGroupOf } = buildPisteGroups(pistes, elevations);

  // "Ligger punktet i en by?" - der er mange hoteller og spisesteder lige
  // omkring. Bruges til gå-forbindelser mellem liftstationer (kun i byer) og
  // til at finde områdets hovedlift.
  const placesNear = placeCounter(allPlaces);
  const isVillage = (point) => placesNear(point, VILLAGE_RADIUS_M) >= VILLAGE_MIN_PLACES;

  // Grafen over lifter og pister bygges første gang, nogen beder om en rute
  // (omkring 20 ms for Verbier), og genbruges derefter.
  let graph = null;
  const getGraph = () => {
    if (!graph) {
      graph = buildGraph({ lifts, pistes, elevations, isVillage, pedestrianLifts: resort.pedestrianLifts || null });
    }
    return graph;
  };

  // Hvor starter en rute, når vi ikke kender brugerens position? Ved
  // hovedliften: den navngivne (Verbier: Médran), ellers den lift, hvis
  // bundstation ligger midt i flest steder - altså nede i byen.
  let defaultLift = resort.defaultLiftName
    ? lifts.find((lift) => lift.name.startsWith(resort.defaultLiftName))
    : null;
  if (!defaultLift) {
    // Kun rigtige lifter (gondol, kabelbane, stolelift), hvis området har
    // nogen - ellers kunne et børnebånd midt i byen blive "hovedliften".
    const hasMain = lifts.some((lift) => MAIN_LIFT_TYPES.includes(lift.liftType));
    let bestScore = -1;
    for (const station of stations) {
      if (station.end !== 'bottom') continue;
      if (hasMain && !MAIN_LIFT_TYPES.includes(station.lift.liftType)) continue;
      const score = placesNear(station, 400);
      if (score > bestScore) {
        bestScore = score;
        defaultLift = station.lift;
      }
    }
  }
  defaultLift = defaultLift || lifts[0] || null;

  // "Oppe på bjerget": ikke i en by, og nærmeste liftstation ligger et godt
  // stykke over hovedliftens bundstation. Så tæller hverken landsbyens
  // udkant eller gårdene nede i dalen med, når nogen leder efter et sted at
  // spise frokost på pisten.
  const baseStation = stations.find((s) => s.lift.id === defaultLift.id && s.end === 'bottom');
  const mountainFrom = Number.isFinite(baseStation?.elevation) ? baseStation.elevation + MOUNTAIN_ABOVE_BASE_M : null;
  const onMountain = (place) => {
    if (isVillage(place)) return false;
    let nearest = null;
    for (const station of stations) {
      if (!Number.isFinite(station.elevation)) continue;
      const meters = distanceMeters(place, station);
      if (!nearest || meters < nearest.meters) nearest = { meters, elevation: station.elevation };
    }
    if (!nearest || mountainFrom === null) return true;
    return nearest.elevation >= mountainFrom;
  };

  // Kun rigtige alpine pister tæller med i tallet - ikke skitur-ruter,
  // kælkebaner og off-piste. Vi viser samlet længde og ikke et antal, fordi
  // OpenStreetMap deler hver pist op i mange stykker.
  const pisteKm = Math.round(
    pistes
      .filter((piste) => pisteKind(piste) === 'downhill' && piste.difficulty !== 'freeride')
      .reduce((sum, piste) => sum + lineLengthMeters(piste.coordinates), 0) / 1000
  );

  const sledRun =
    pisteGroups.filter((group) => group.kind === 'sled').sort((a, b) => b.meters - a.meters)[0] || null;

  const demoLocation = pickDemoLocation(
    pistes,
    defaultLift ? stations.find((s) => s.lift.id === defaultLift.id && s.end === 'top') : null
  );

  // Vennerne findes først, når nogen spørger efter dem: at vælge en pist, man
  // kan køre hen til, kræver rutegrafen, og den skal ikke bygges, bare fordi
  // modellen bliver til.
  const skiTo = (point) => {
    if (!demoLocation) return 'ski';
    const way = findRoute(getGraph(), demoLocation, point, {
      skill: 'intermediate',
      convention: resort.convention || 'europe',
    });
    if (!way) return null;
    const last = way.steps[way.steps.length - 1];
    return last && last.kind === 'walk' && last.meters >= 100 ? 'walk' : 'ski';
  };
  let friends = null;
  const getFriends = () => {
    if (!friends) {
      friends =
        resort.friends ||
        demoFriends({ allPlaces, defaultLift, liftBottom, pistes, demoLocation, reachable: skiTo });
    }
    return friends;
  };

  // Eksempelbilleder (utils/photos.js): hvert sted får et nummer, og billedet
  // vælges ud fra det. Numrene deles ud inden for hver kategori i rækkefølge
  // efter afstand til demo-placeringen. Listerne er som standard sorteret
  // "nærmeste først" derfra, så de ikke viser det samme billede to gange i træk.
  const photoNumbers = new Map();
  const photoBase = demoLocation || (defaultLift ? liftBottom(defaultLift) : resort.region);
  const perCategory = new Map();
  for (const place of [...allPlaces].sort((a, b) => distanceMeters(a, photoBase) - distanceMeters(b, photoBase))) {
    const category = placeCategory(place);
    const number = perCategory.get(category) || 0;
    photoNumbers.set(place.id, number);
    perCategory.set(category, number + 1);
  }
  // Explore: håndplukkede steder, hvis området har nogen - ellers de bedst
  // beskrevne spisesteder. De står side om side på forsiden og får derfor
  // hvert sit billede (de håndplukkede vælger selv med `photo`).
  const featured = pois.length ? pois : bestDocumented(allPlaces);
  const featuredSoFar = new Map();
  for (const place of featured) {
    const category = placeCategory(place);
    const number = featuredSoFar.get(category) || 0;
    photoNumbers.set(place.id, number);
    featuredSoFar.set(category, number + 1);
  }
  const photoNumber = (place) => photoNumbers.get(place.id) || 0;

  // Vejret vises som "i landsbyen". Verbier har sit punkt skrevet ind; i
  // hentede områder er landsbyen dér, hvor hovedliften starter (den lavest
  // liggende lift kan være en dalstation langt fra byen).
  const weatherPoint =
    resort.weatherPointFixed || !defaultLift ? resort.weatherPoint : liftBottom(defaultLift);

  // Landsbyens højde følger punktet: det indskrevne punkt har sin egen højde,
  // ellers er det højden på hovedliftens bundstation.
  const villageElevation =
    resort.weatherPointFixed || !defaultLift
      ? resort.weatherElevation
      : stations.find((s) => s.lift.id === defaultLift.id && s.end === 'bottom').elevation;
  const weatherLevels = pickWeatherLevels({ point: weatherPoint, elevation: villageElevation }, stations);

  return {
    resort,
    id: resort.id,
    name: resort.name,
    convention: resort.convention || 'europe',
    timeZone: resort.timeZone || null,
    region: resort.region,
    weatherPoint,
    // Landsby, midt på bjerget og top (se pickWeatherLevels) - kun landsbyen,
    // hvis området er fladt, eller vi ikke kender højderne.
    weatherLevels,
    towns: resort.towns || [],
    lifts,
    pistes,
    elevations,
    toilets: resort.toilets || [],
    partners: resort.partners || [],
    get friends() {
      return getFriends();
    },
    // Et punkt på en let pist, som appen kan vise brugeren på i en demo.
    demoLocation,
    photoNumber,
    allPlaces,
    findPlace,
    featured,
    curated: pois.length > 0,
    nearestLiftStation,
    liftBottom,
    pisteTop,
    isVillage,
    onMountain,
    pisteGroups,
    pisteGroupOf,
    getGraph,
    defaultLift,
    pisteKm,
    sledRun,
  };
}

// Modellen for et skiområde bygges én gang og genbruges.
const cache = new Map();
export function modelFor(resort) {
  const key = `${resort.id}:${resort.fetchedAt || 0}`;
  if (!cache.has(key)) {
    cache.clear(); // kun ét skiområde ad gangen i hukommelsen
    cache.set(key, buildModel(resort));
  }
  return cache.get(key);
}
