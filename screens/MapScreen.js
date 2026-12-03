import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Alert,
  ScrollView,
  TouchableOpacity,
  Platform,
  PixelRatio,
  Keyboard,
  Linking,
  ActivityIndicator,
  BackHandler,
  Image,
  Animated,
  Dimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Polyline, Circle, Marker, UrlTile, Polygon } from 'react-native-maps';
import { categoryMeta } from '../data/categoryMeta';
import { useLocation } from '../context/LocationContext';
import { describeStep, routeProgress, routeHeading } from '../utils/routeSteps';
import { useRoute } from '../context/RouteContext';
import { useSavedPlaces } from '../context/SavedPlacesContext';
import { useResort } from '../context/ResortContext';
import { placeCategory } from '../utils/places';
import {
  pisteKind,
  pisteLabel,
  pisteColor,
  pisteLegend,
  liftTypeLabels,
  shortDifficulty,
  skillLabel,
  skillColor,
  OFF_PISTE_COLOR,
  UNKNOWN_PISTE_COLOR,
} from '../utils/pistes';
import { groupCoordinates } from '../utils/pisteGroups';
import { search } from '../utils/search';
import { isOpenNow } from '../utils/openingHours';
import { friendPhoto } from '../utils/photos';
import { useFacing } from '../utils/useFacing';
import { pisteArrows } from '../utils/pisteArrows';
import { planRoute } from '../utils/reach';
import { skillLevels } from '../utils/routing';
import { PlaceThumb, Avatar } from '../components/Photos';
import {
  distanceMeters,
  lineLengthMeters,
  formatDistance,
  formatDuration,
  regionForCoordinates,
  uprightRegion,
  regionAspect,
} from '../utils/geo';
import { openLink } from '../utils/links';
import { clusterPoints, spreadMeters } from '../utils/cluster';
import { styles, colors } from '../styles/styles';

// Filter-chips øverst på kortet. "toilets" og "friends" er ikke
// stedkategorier fra places.js, men har deres egne datakilder.
const filterChips = [
  { id: 'restaurant', label: 'Restaurants', icon: categoryMeta.restaurant.icon },
  { id: 'cafe', label: 'Cafés', icon: categoryMeta.cafe.icon },
  { id: 'apres_ski', label: 'Après-ski', icon: categoryMeta.apres_ski.icon },
  { id: 'toilets', label: 'Toilets', icon: 'water-outline' },
  { id: 'hotel', label: 'Hotels', icon: categoryMeta.hotel.icon },
  { id: 'ski_rental', label: 'Ski rental', icon: categoryMeta.ski_rental.icon },
  { id: 'friends', label: 'Friends', icon: 'people-outline' },
];

const allOff = Object.fromEntries(filterChips.map((chip) => [chip.id, false]));

// Default: restauranter/caféer, toiletter og venner vist med det samme. De
// øvrige (hoteller er langt de fleste) slås til manuelt for at holde kortet roligt.
const defaultActive = { ...allOff, restaurant: true, cafe: true, toilets: true, friends: true };

// ANDROID (Google Maps) tegner tre ting anderledes end iOS (Apple Maps):
//  - stiplede linjer måles i skærmpunkter og ikke i dp, og med runde ender
//    bliver hver streg til en prik - derfor ganges mønsteret op, og enderne
//    er flade på de stiplede linjer;
//  - cirklers kant måles også i skærmpunkter;
//  - kortfliser hentes i halv opløsning, medmindre man beder om det dobbelte.
const ANDROID = Platform.OS === 'android';
const dashFor = (dash) => (dash && ANDROID ? dash.map((n) => n * PixelRatio.get()) : dash);

const LIFT_COLOR = '#2b3a42';
const LIFT_COLOR_ON_SATELLITE = '#ffffff'; // mørke lifter forsvinder på et satellitfoto

// BAGGRUNDSKORT - et snedækket landskab i hele verden, ikke kun i Verbier.
//
// Lagene i terrænvisningen, nederst først:
//   1. Telefonens eget kort (Apple Maps / Google Maps). Det ses kun, hvis
//      lagene ovenpå ikke kan hentes - så er der aldrig en tom flade - og det
//      leverer stednavnene, som Apple tegner oven på alt andet.
//   2. snowTerrain: EOX' "Terrain Light" - hvidt terræn med gråt relief,
//      højdekurver, veje og søer. Dækker hele kloden uden API-nøgle. EOX
//      tillader brug i egne apps mod kildeangivelse og et link til
//      maps.eox.at (se showMapSources). Deres server er "best effort" og kan
//      begrænse trafikken ved høj belastning.
//      Fliserne er kun tegnet til og med zoom 14. Tættere på sender serveren
//      forstørrede udgaver, og fra zoom 16 blev veje og bygninger til grove
//      klodser på en telefon. Derfor vises laget kun til zoom 15
//      (SNOW_MAX_ZOOM): én forstørrelse er til at leve med, og kortet åbner
//      stadig som snekort omkring brugeren. Tættere på ses lag 1 - telefonens eget kort, som er skarpt i alle zoom - under
//      et tyndt hvidt slør (CLOSE_UP_WASH), så det passer til det lyse
//      snekort. Sløret ligger under lag 2 og ses derfor kun, når lag 2 er væk.
//      (Afprøvet og forkastet: at lade telefonen forstørre zoom 14-fliserne
//      med maximumNativeZ - laget forsvandt helt på iOS; OpenSnowMap og
//      CARTO - kræver nøgle eller afviser andre apps.)
//   3. swissRelief: swisstopos terrænskygge - skarpere relief, men kun i
//      Schweiz. Uden for Schweiz er fliserne gennemsigtige, så lag 2 ses.
//      Kræver teksten "©swisstopo".
//
// (Et fjerde lag - swisstopos landkort, svagt ovenpå helt tæt på - er taget
// ud igen: de halvt synlige stednavne og bygninger lignede en fejl bag
// appens egne navne, og kortet så anderledes ud i Schweiz end alle andre steder.)
//
// Lag-knappen skifter til satellit: telefonens satellitfoto uden lagene ovenpå.
const nativeMapType = {
  terrain: Platform.OS === 'android' ? 'terrain' : 'mutedStandard',
  satellite: 'hybrid',
};

const EOX = 'https://tiles.maps.eox.at/wmts/1.0.0';
const snowTerrain = `${EOX}/terrain-light_3857/default/g/{z}/{y}/{x}.jpg`;
const SNOW_MAX_ZOOM = 15;
// Hvidt slør over telefonens eget kort, når man er zoomet tættere ind end
// snekortet rækker. Dækker et stort felt omkring skiområdet.
const CLOSE_UP_WASH = 'rgba(250,252,255,0.4)';
const washAround = (region) => {
  const south = Math.max(region.latitude - 4, -84);
  const north = Math.min(region.latitude + 4, 84);
  const west = region.longitude - 6;
  const east = region.longitude + 6;
  return [
    { latitude: south, longitude: west },
    { latitude: north, longitude: west },
    { latitude: north, longitude: east },
    { latitude: south, longitude: east },
  ];
};

const SWISSTOPO = 'https://wmts.geo.admin.ch/1.0.0';
const swissRelief = `${SWISSTOPO}/ch.swisstopo.leichte-basiskarte_reliefschattierung/default/current/3857/{z}/{x}/{y}.png`;
const MAX_TILE_ZOOM = 19;

// Hvor tæt er der zoomet ind? Styrer stregtykkelse og hvor mange detaljer,
// der vises, så oversigten ikke drukner i streger og nåle.
//   far:  hele skiområdet    mid: et delområde    near: en by / en lift
function zoomLevelFor(region) {
  if (region.latitudeDelta > 0.08) return 'far';
  if (region.latitudeDelta > 0.03) return 'mid';
  return 'near';
}
// 'mid' og 'near' har samme stregtykkelse med vilje: hver gang en streg skifter
// udseende, fjerner kortet den og tegner den igen, så et skift mellem de to
// trin (fx når navigationen zoomer ind) fik alle pister og lifter til at
// blinke. Kun oversigten ('far') har tyndere streger.
const PISTE_WIDTH = { far: 3, mid: 4.5, near: 4.5 };
const LIFT_WIDTH = { far: 1.5, mid: 2.5, near: 2.5 };
// Omtrentlig køretid for en lift (m/s), kun til info-kortet.
const LIFT_SPEED = { gondola: 5, cable_car: 7, mixed_lift: 5, chair_lift: 4, platter: 3, drag_lift: 3 };
// Lifter, hvis navn også vises på mellem-zoom (de store, man orienterer sig efter).
const MAIN_LIFTS = new Set(['gondola', 'cable_car', 'mixed_lift']);
// Liftstationernes ringe har radius i meter. Tæt på skal den være mindre,
// ellers fylder de som store bolde.
const STATION_RADIUS = { far: 26, mid: 18, near: 11 };

// Klynger (utils/cluster.js): steder, hvis markører ville dække hinanden,
// samles til én markør med et tal. Zoomet helt ind (udsnittet er under ca.
// 450 m højt) vises alle steder hver for sig - tættere på kommer man næsten ikke.
const CLUSTER_OFF_BELOW = 0.004;
// Pile i køreretningen på pisterne vises, når udsnittet er højst så højt
// (grader) - lidt mere end den visning, kortet åbner i omkring brugeren.
const ARROWS_BELOW = 0.04;
// Navigation: så mange meter af landskabet vises fra top til bund, når
// kortet følger brugeren.
const NAV_VIEW_METERS = 800;
// Steder, der ligger tættere end dette, bliver aldrig skilt ad af at zoome.
const CLUSTER_SAME_SPOT_METERS = 15;

const middleOf = (coordinates) => coordinates[Math.floor(coordinates.length / 2)];

// Midtpunktet på en lige linje - her står liftens navn, når man er zoomet ind.
function midpointOf(coordinates) {
  const first = coordinates[0];
  const last = coordinates[coordinates.length - 1];
  return {
    latitude: (first.latitude + last.latitude) / 2,
    longitude: (first.longitude + last.longitude) / 2,
  };
}

// Det, kortet tegner ud over selve linjerne, regnet ud én gang pr. skiområde:
// signaturforklaring, navneskilte og liftstationer.
function mapDataFor(model) {
  const { lifts, pisteGroups, convention } = model;

  // Signaturforklaringen følger landets pistefarver og viser kun de
  // linjetyper, området faktisk har.
  const kinds = new Set(pisteGroups.map((group) => group.kind));
  const hasOffPiste = pisteGroups.some((group) => group.difficulty === 'freeride');
  const legendItems = [
    { label: 'Lift', color: LIFT_COLOR, lift: true },
    ...pisteLegend(convention),
    hasOffPiste && { label: 'Off-piste route', color: OFF_PISTE_COLOR, dashed: true },
    (kinds.has('skitour') || kinds.has('other')) && { label: 'Ski tour (uphill)', color: UNKNOWN_PISTE_COLOR, dashed: true },
    kinds.has('sled') && { label: 'Sled run', color: colors.sled, dashed: true },
  ].filter(Boolean);

  // Navneskilte til pisterne (kun zoomet helt ind): ét pr. pistenavn, sat midt
  // på det længste stykke. OSM-navne som "Piste de Clambin, Hattey" (to navne
  // på samme stykke) forkortes til det første, og hvert navn vises kun én gang,
  // så skiltene ikke ligger oven i hinanden.
  const byName = new Map();
  for (const group of pisteGroups) {
    if (!group.name || group.meters < 400 || group.kind === 'skitour' || group.kind === 'other') continue;
    const label = group.name.split(',')[0].split('(')[0].trim();
    const key = `${label}|${group.difficulty}`;
    const best = byName.get(key);
    if (!best || group.meters > best.group.meters) byName.set(key, { group, label });
  }
  const pisteLabels = [...byName.values()].map(({ group, label }) => {
    const longest = group.pistes.reduce((x, y) => (y.coordinates.length > x.coordinates.length ? y : x));
    return { group, label, coordinate: middleOf(longest.coordinates) };
  });

  // Navneskilte til lifterne. Lifter, der løber side om side (Médran 2 og 4),
  // har samme midtpunkt - de deler ét skilt i stedet for to oven i hinanden.
  const liftLabels = [];
  for (const lift of lifts) {
    const coordinate = midpointOf(lift.coordinates);
    const near = liftLabels.find((label) => distanceMeters(label.coordinate, coordinate) < 90);
    if (near) {
      if (!near.names.includes(lift.name)) near.names.push(lift.name);
      near.main = near.main || MAIN_LIFTS.has(lift.liftType);
    } else {
      liftLabels.push({ lift, coordinate, names: [lift.name], main: MAIN_LIFTS.has(lift.liftType) });
    }
  }

  // Alle liftstationer (begge ender af hver lift) - tegnes som små ringe.
  const liftStations = lifts.flatMap((lift) => [
    { id: `${lift.id}-a`, ...lift.coordinates[0] },
    { id: `${lift.id}-b`, ...lift.coordinates[lift.coordinates.length - 1] },
  ]);

  return { legendItems, pisteLabels, liftLabels, liftStations };
}

const regionAround = (point, delta = 0.012) => ({
  latitude: point.latitude,
  longitude: point.longitude,
  latitudeDelta: delta,
  longitudeDelta: delta,
});

const inRegion = (point, region) =>
  Math.abs(point.latitude - region.latitude) <= region.latitudeDelta / 2 &&
  Math.abs(point.longitude - region.longitude) <= region.longitudeDelta / 2;

// Mens en rute vises, dæmpes alt andet, så ruten er det tydeligste på kortet.
// Det gøres med ÉT halvgennemsigtigt lag mellem løjpenettet og ruten - ikke
// ved at give hver pist og lift en svagere farve. Hver gang en streg skifter
// udseende, fjerner iOS den og tegner den igen; med flere hundrede streger på
// én gang forsvandt hele løjpenettet, når en rute blev lukket, og kom først
// tilbage, når kortet blev flyttet.
const ROUTE_DIM = { terrain: 'rgba(250,252,255,0.58)', satellite: 'rgba(8,16,28,0.45)' };

function pisteStyle(piste, level, convention) {
  const kind = pisteKind(piste);
  const width = PISTE_WIDTH[level];
  if (kind === 'sled') return { color: colors.sled, width: width - 1, dash: [6, 4] };
  if (kind !== 'downhill') return { color: UNKNOWN_PISTE_COLOR, width: 1.5, dash: [3, 5] };
  if (piste.difficulty === 'freeride') {
    // Off-piste: tyndere og stiplet, så den ikke ligner en præpareret pist.
    return { color: OFF_PISTE_COLOR, width: width - 1, dash: [7, 6] };
  }
  return { color: pisteColor(piste.difficulty, convention), width };
}

function liftSubtitle(model, lift) {
  const type = liftTypeLabels[lift.liftType] || liftTypeLabels.unknown;
  const length = formatDistance(lineLengthMeters(lift.coordinates));
  const [a, b] = model.elevations[lift.id] || [];
  const height = a !== undefined && Math.abs(a - b) >= 10 ? ` · ${Math.min(a, b)} → ${Math.max(a, b)} m` : '';
  const ride = Math.max(1, Math.round(lineLengthMeters(lift.coordinates) / (LIFT_SPEED[lift.liftType] || 3) / 60));
  return `${type} · ${length}${height} · about ${ride} min ride`;
}

function pisteSubtitle(model, group) {
  const drop =
    group.top !== undefined && group.top - group.bottom >= 10 ? ` · ↓ ${group.top - group.bottom} m` : '';
  return `${pisteLabel(group.pistes[0], model.convention)} · ${formatDistance(group.meters)}${drop}`;
}

function placeSubtitle(model, place) {
  const parts = [categoryMeta[placeCategory(place)]?.singular];
  const open = isOpenNow(place.openingHours, model.timeZone);
  if (open !== null) parts.push(open ? 'Open now' : 'Closed now');
  const nearest = model.nearestLiftStation(place);
  if (nearest) parts.push(`${formatDistance(nearest.meters)} from ${nearest.lift.name} lift`);
  return parts.filter(Boolean).join(' · ');
}

// Ét info-kort nederst på kortet. Alle typer (sted, lift, pist, ven, toilet,
// rute) bruger samme opbygning: titel + luk-knap øverst, handlinger nederst.
// `image` er et billede (stedets foto, vennens profilbillede) i stedet for ikonet.
function MapCard({ icon, iconColor, image, title, subtitle, accent, onClose, closeLabel, body, children }) {
  return (
    <View style={[styles.mapCard, accent && { borderLeftWidth: 4, borderLeftColor: accent }]}>
      <View style={styles.mapCardTop}>
        {image || null}
        {!image && icon ? (
          <Ionicons name={icon} size={20} color={iconColor || colors.primary} style={styles.mapCardIcon} />
        ) : null}
        <View style={styles.mapCardText}>
          <Text style={styles.mapCardTitle} numberOfLines={2} maxFontSizeMultiplier={1.4}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.mapCardSubtitle} maxFontSizeMultiplier={1.4}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <TouchableOpacity
          style={styles.mapCardClose}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={closeLabel || 'Close'}
        >
          <Ionicons name="close" size={22} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      {body || null}
      {children ? <View style={styles.mapCardActions}>{children}</View> : null}
    </View>
  );
}

// Brugerens egen position: en blå prik - og, når vi kender retningen, en
// kegle, der viser, hvilken vej brugeren kigger (som i Google Maps).
//
// Keglens vinkel på skærmen er kompasretningen minus kortets egen drejning.
// Begge ændrer sig ofte (kompasset mange gange i sekundet), så de ligger
// ikke i kortskærmens state: denne lille komponent lytter selv og tegner kun
// sig selv om. En animation inde i markøren blev ikke tegnet om af kortet.
function YouMarker({ coordinate, facing, mapTurn, mapHeading }) {
  const angles = useRef({ user: facing.latest.current, map: mapHeading });
  const [turn, setTurn] = useState(() => Math.round(angles.current.user - angles.current.map));
  useEffect(() => {
    const update = () => setTurn(Math.round(angles.current.user - angles.current.map));
    angles.current = { user: facing.latest.current, map: mapHeading };
    update();
    const userId = facing.value.addListener(({ value }) => {
      angles.current.user = value;
      update();
    });
    const mapId = mapTurn.addListener(({ value }) => {
      angles.current.map = value;
      update();
    });
    return () => {
      facing.value.removeListener(userId);
      mapTurn.removeListener(mapId);
    };
  }, [facing.value, facing.latest, mapTurn, mapHeading]);

  return (
    <Marker
      coordinate={coordinate}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={40}
      // Keglen drejer, så markøren skal tegnes om løbende (på Android er en
      // markør ellers et stillbillede). Uden kegle tegnes den én gang.
      tracksViewChanges={facing.shown}
      tappable={false}
      accessibilityLabel="Your location"
    >
      {facing.shown ? (
        <View style={styles.youFacing} collapsable={false} pointerEvents="none">
          <View style={[styles.youBeamBox, { transform: [{ rotate: `${turn}deg` }] }]}>
            <View style={styles.youBeam} />
          </View>
          <View style={styles.youDot} />
        </View>
      ) : (
        <View style={styles.youHalo} collapsable={false}>
          <View style={styles.youDot} />
        </View>
      )}
    </Marker>
  );
}

// En ven på kortet: profilbilledet i en cirkel med hvid kant (forbogstavet,
// hvis vennen ikke har et billede).
//
// Kortet tegner en markør én gang og genbruger tegningen
// (tracksViewChanges={false}) - ellers bliver kortet tungt. Men et billede er
// ikke indlæst i det øjeblik, markøren tegnes første gang, og så ville
// cirklen stå tom. Markøren følger derfor med, til billedet er der, og et
// øjeblik efter.
function FriendMarker({ friend, small, onPress }) {
  const photo = friendPhoto(friend);
  const [settled, setSettled] = useState(!photo);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onLoad = () => {
    timer.current = setTimeout(() => setSettled(true), 300);
  };
  return (
    <Marker
      coordinate={{ latitude: friend.latitude, longitude: friend.longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={14}
      tracksViewChanges={!settled}
      onPress={() => onPress('friend', friend)}
    >
      <View style={small ? styles.markerHitSmall : styles.markerHit} collapsable={false}>
        <View
          style={[
            styles.friendMarker,
            small && styles.friendMarkerSmall,
            { backgroundColor: friend.color, opacity: friend.online ? 1 : 0.6 },
          ]}
        >
          {photo ? (
            <Image
              source={photo}
              style={styles.friendMarkerPhoto}
              resizeMode="cover"
              fadeDuration={0}
              onLoad={onLoad}
              onError={onLoad}
            />
          ) : (
            <Text style={[styles.friendMarkerText, small && styles.friendMarkerTextSmall]} maxFontSizeMultiplier={1.2}>
              {friend.initials}
            </Text>
          )}
        </View>
      </View>
    </Marker>
  );
}

// "Nu" og "derefter" på rutekortet, så man kan følge ruten uden at åbne
// trin-listen med handsker på. Står man ikke på ruten (eller kender vi ikke
// positionen), vises de to første trin som "First" og "Then".
function RouteNextSteps({ route, progress, convention }) {
  if (progress.arrived) {
    return (
      <View style={styles.mapCardSteps}>
        <View style={styles.mapCardStep}>
          <Ionicons name="flag" size={18} color={colors.route} style={styles.mapCardStepIcon} />
          <Text style={styles.mapCardStepTitle}>You have arrived</Text>
        </View>
      </View>
    );
  }
  const now = route.steps[progress.index];
  const next = route.steps[progress.index + 1];
  if (!now) return null;
  const line = (step, label, strong) => {
    const info = describeStep(step, convention);
    return (
      <View
        style={styles.mapCardStep}
        accessible
        accessibilityLabel={`${label}: ${info.title}, ${info.subtitle}`}
      >
        <Text style={styles.mapCardStepLabel} maxFontSizeMultiplier={1.3}>
          {label}
        </Text>
        <Ionicons
          name={info.icon}
          size={step.kind === 'piste' ? 14 : 18}
          color={info.color || (step.kind === 'lift' ? colors.primary : colors.textMuted)}
          style={styles.mapCardStepIcon}
        />
        <Text
          style={[styles.mapCardStepTitle, !strong && styles.mapCardStepTitleNext]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
        >
          {info.title}
          <Text style={styles.mapCardStepDetail}>{`  ${info.subtitle}`}</Text>
        </Text>
      </View>
    );
  };
  return (
    <View style={styles.mapCardSteps}>
      {line(now, progress.onRoute ? 'Now' : 'First', true)}
      {next ? line(next, 'Then', false) : null}
    </View>
  );
}

function CardButton({ label, icon, primary, onPress }) {
  return (
    <TouchableOpacity
      style={[styles.mapCardButton, primary && styles.mapCardButtonPrimary]}
      onPress={onPress}
      accessibilityRole="button"
    >
      {icon ? (
        <Ionicons name={icon} size={16} color={primary ? colors.white : colors.primary} style={{ marginRight: 6 }} />
      ) : null}
      <Text
        style={[styles.mapCardButtonText, primary && styles.mapCardButtonTextPrimary]}
        maxFontSizeMultiplier={1.3}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

// Rigtigt interaktivt kort over Verbier. Lifter og pister er ægte geodata
// (data/verbierMap.js), steder kommer fra OpenStreetMap (data/places.js) og
// filtreres med chips øverst. Kortet fylder hele skærmen; søgefelt, filtre og
// knapper ligger oven på det.
//
// ÉN måde at vælge på: et tryk på et sted, en lift, en pist, en ven eller et
// toilet viser et info-kort nederst med handlinger. Et tryk på tomt kort
// lukker det igen.
//
// Andre skærme kan styre kortet via route.params (altid sammen med en ny
// `focusKey`, så samme genvej virker flere gange i træk):
//   { focusCategory }  vis kun én kategori ('lifts' = ingen steder)
//   { focusLiftId }    zoom til og markér en lift
//   { focusPlaceId }   zoom til og markér et sted
//   { focusFriendId }  zoom til og markér en ven
//   { showRoute }      zoom til den aktive rute fra RouteContext
export default function MapScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  // Alt om det valgte skiområde. Skifter brugeren område, bygges hele
  // navigationen forfra (se App.js), så denne skærm starter forfra med det nye.
  const { resort, model } = useResort();
  const {
    lifts,
    pistes,
    towns,
    toilets,
    friends,
    allPlaces,
    findPlace,
    nearestLiftStation,
    liftBottom,
    pisteGroupOf,
    pisteKm,
    convention,
    elevations,
  } = model;
  const resortRegion = model.region;
  const { legendItems, pisteLabels, liftLabels, liftStations } = useMemo(() => mapDataFor(model), [model]);
  const styleOf = useCallback((piste, zoom) => pisteStyle(piste, zoom, convention), [convention]);
  const isFocused = useIsFocused();
  const mapRef = useRef(null);
  const mapReady = useRef(false);
  const pendingRegion = useRef(null);
  const searchInput = useRef(null);
  // Tidspunktet for sidste tryk på en markør/linje - se onMapPress.
  const lastOverlayPress = useRef(0);
  const { permission, location, locate, requestLocation, demoHeading } = useLocation();
  const { activeRoute, setActiveRoute, clearRoute, skill: savedSkill, setSkill } = useRoute();
  // Er rækken med niveauer på rutekortet slået ud?
  const [levelOpen, setLevelOpen] = useState(false);
  const { savedPlaces, isSaved, toggleSave } = useSavedPlaces();

  const [active, setActive] = useState(defaultActive);
  // Det, brugeren har trykket på / er sendt hen til: { kind, item }, hvor
  // kind er 'lift' | 'piste' | 'place' | 'friend' | 'toilet'. For 'piste' er
  // item hele pisten (en gruppe af stykker, se utils/pisteGroups.js).
  const [selected, setSelected] = useState(null);
  const [region, setRegion] = useState(resortRegion);
  const washCoordinates = useMemo(() => washAround(resortRegion), [resortRegion]);
  const [viewBox, setViewBox] = useState(resortRegion);
  const [level, setLevel] = useState(() => zoomLevelFor(resortRegion));
  const [baseMap, setBaseMap] = useState('terrain'); // 'terrain' | 'satellite'
  const [legendOpen, setLegendOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  // Kaldes, når brugeren er færdig med at panorere/zoome. Udsnittet gemmes
  // hver gang, fordi klyngerne af steder regnes ud fra det. Linjerne afhænger
  // kun af `level` (tre trin) og tegnes derfor ikke om ved hver panorering.
  const lastRegion = useRef(resortRegion);
  // Har brugeren selv flyttet kortet? Så flytter vi det ikke for dem.
  const userMoved = useRef(false);
  // Kortet kan drejes med to fingre. `heading` er drejningen i grader (0 =
  // nord op); kompasknappen vises, når den ikke er 0, og et tryk drejer
  // tilbage. Nålen følger med, mens man drejer, uden at skærmen tegnes om
  // (Animated), og selve tallet sættes først, når bevægelsen er slut.
  const [heading, setHeading] = useState(0);
  const needle = useRef(new Animated.Value(0)).current;
  const headingCheck = useRef({ at: 0, id: 0 });
  // Skærmens højde/bredde for kortet - måles på udsnittet, hver gang kortet
  // står med nord op, og bruges til at regne et drejet udsnit tilbage.
  const aspect = useRef(Dimensions.get('window').height / Dimensions.get('window').width);
  const readHeading = async () => {
    try {
      const camera = await mapRef.current?.getCamera();
      return Number.isFinite(camera?.heading) ? ((camera.heading % 360) + 360) % 360 : 0;
    } catch {
      return 0;
    }
  };
  const onRegionChange = () => {
    const now = Date.now();
    if (now - headingCheck.current.at < 120) return;
    headingCheck.current.at = now;
    readHeading().then((turn) => needle.setValue(turn));
  };
  // Flyttede brugeren selv kortet? Google Maps siger det (isGesture); Apple
  // Maps gør ikke, så dér ser vi efter, om en finger lige har trukket i kortet.
  const drag = useRef({ moved: false, at: 0 });
  const onMapTouchMove = () => {
    drag.current = { moved: true, at: Date.now() };
  };
  // Læg et udsnit (som kortet melder det) og kortets drejning ind i appens tilstand.
  const applyRegion = (next, turn) => {
    const north = turn < 0.5 || turn > 359.5;
    if (north) aspect.current = regionAspect(next);
    // Drejet melder kortet en større kasse end det, man ser. Zoom, klynger og
    // skilte regnes på det udsnit, kortet ville vise med nord op.
    const upright = uprightRegion(next, turn, aspect.current);
    lastRegion.current = upright;
    needle.setValue(turn);
    setHeading(north ? 0 : turn);
    setLevel(zoomLevelFor(upright));
    setRegion(upright);
    setViewBox(next);
  };

  // NÅR APPEN SELV FLYTTER KORTET
  // Kortet melder sit udsnit midt i en animation (og nogle gange slet ikke,
  // når den er færdig). Tog vi det for gode varer, blev alle linjer og skilte
  // tegnet om, mens kameraet stadig var i bevægelse - det hakkede, og
  // kompasset fik en forkert retning. Derfor: mens en flytning, appen selv
  // har sat i gang, kører, ses der bort fra kortets meldinger, og når den er
  // slut, spørger vi kortet én gang, hvad det faktisk viser.
  const settle = useRef({ until: 0, timer: null });
  const syncFromMap = async () => {
    if (!mapRef.current) return;
    const id = ++headingCheck.current.id;
    try {
      const [box, turn] = await Promise.all([mapRef.current.getMapBoundaries(), readHeading()]);
      if (id !== headingCheck.current.id) return;
      const { northEast, southWest } = box;
      applyRegion(
        {
          latitude: (northEast.latitude + southWest.latitude) / 2,
          longitude: (northEast.longitude + southWest.longitude) / 2,
          latitudeDelta: Math.abs(northEast.latitude - southWest.latitude),
          longitudeDelta: Math.abs(northEast.longitude - southWest.longitude),
        },
        turn
      );
    } catch {
      // Kortet er væk (fanen er lukket) - så er der intet at rette.
    }
  };
  const settleAfter = (ms) => {
    settle.current.until = Date.now() + ms;
    clearTimeout(settle.current.timer);
    settle.current.timer = setTimeout(syncFromMap, ms + 250);
  };
  const settleRef = useRef(settleAfter);
  settleRef.current = settleAfter;
  useEffect(() => () => clearTimeout(settle.current.timer), []);

  const onRegionChangeComplete = async (next, details) => {
    const byHand =
      details?.isGesture === true || (drag.current.moved && Date.now() - drag.current.at < 2500);
    drag.current.moved = false;
    if (byHand) {
      userMoved.current = true;
      if (navRef.current === 'follow') setNav('paused');
    } else if (Date.now() < settle.current.until) {
      // Midt i en flytning, appen selv har startet - se ovenfor.
      return;
    }
    const id = ++headingCheck.current.id;
    const turn = await readHeading();
    // Er der kommet et nyere udsnit, mens vi spurgte kortet? Så gælder det.
    if (id !== headingCheck.current.id) return;
    applyRegion(next, turn);
  };
  // Hvilken vej brugeren kigger (telefonens kompas - eller ned ad pisten for
  // demo-placeringen). Keglen på den blå prik drejes med kompasset minus
  // kortets egen drejning, så den også passer, når kortet er drejet.
  const facing = useFacing({ active: isFocused, retryKey: permission, fallback: demoHeading });
  const faceNorth = () => {
    if (navRef.current === 'follow') setNav('paused');
    needle.setValue(0);
    setHeading(0);
    settleAfter(300);
    mapRef.current?.animateCamera({ heading: 0 }, { duration: 300 });
  };
  // Pist-skiltene vælges efter udsnittet, men kun zoomet ind. Længere ude er
  // værdien null, så skiltene ikke bygges forfra, hver gang kortet flyttes.
  // `viewBox` er kassen om det, man ser - også når kortet er drejet.
  const labelRegion = level === 'near' ? viewBox : null;

  // iOS lægger en linje ØVERST, hver gang dens udseende ændres. Når zoom
  // skifter stregtykkelsen på pister og lifter, ville de derfor lande oven på
  // ruten og markeringen af den valgte linje. `overlayEpoch` tæller op lige
  // efter sådan en ændring og bruges som `key`, så rute og markering tegnes
  // igen bagefter - og dermed ender øverst.
  const [overlayEpoch, setOverlayEpoch] = useState(0);
  const routeShown = Boolean(activeRoute);

  // Hvor på ruten står brugeren? Regnes om, hver gang positionen flytter sig.
  const lastProgress = useRef({ route: null, index: 0 });
  const progress = useMemo(() => {
    if (!activeRoute) return null;
    const previous = lastProgress.current.route === activeRoute ? lastProgress.current.index : 0;
    const next = routeProgress(activeRoute, location, previous);
    lastProgress.current = { route: activeRoute, index: next.onRoute ? next.index : 0 };
    return next;
  }, [activeRoute, location]);
  useEffect(() => {
    setOverlayEpoch((epoch) => epoch + 1);
  }, [level, baseMap, routeShown]);

  // Skift mellem terrænkort og satellit. Kortet bygges forfra (key={baseMap}
  // på MapView) i det udsnit, man stod i: på iOS ender flise-lag, der tilføjes
  // efter de andre lag, ellers OVEN PÅ pister og lifter.
  const toggleBaseMap = () => {
    mapReady.current = false;
    setBaseMap((current) => (current === 'terrain' ? 'satellite' : 'terrain'));
  };

  const toggleFilter = (id) => {
    setActive((prev) => ({ ...prev, [id]: !prev[id] }));
    // Slukker man laget for det, der er valgt, forsvinder info-kortet også.
    setSelected((current) => {
      if (!current) return current;
      const layer =
        current.kind === 'friend' ? 'friends' : current.kind === 'toilet' ? 'toilets' : null;
      return layer === id && active[id] ? null : current;
    });
  };

  // NAVIGATION: kortet følger brugeren på ruten, som en bil-GPS.
  //   'off'     ruten vises, men kortet står, hvor brugeren har stillet det
  //   'follow'  "Start" er trykket: kortet er zoomet ind på brugeren, drejet
  //             så ruten peger opad, og flytter med, når positionen ændrer sig
  //   'paused'  brugeren har selv flyttet kortet (eller appen har vist noget
  //             andet); "Re-centre" fortsætter
  const [nav, setNav] = useState('off');
  const navRef = useRef(nav);
  navRef.current = nav;

  // Flyt kortet - eller husk udsnittet, hvis kortet ikke er klar endnu (første
  // gang fanen åbnes via en genvej fra en anden skærm).
  const lastMove = useRef(null);
  const moveTo = useCallback((next) => {
    // Flytter appen kortet hen til noget andet, følger det ikke længere brugeren.
    if (navRef.current === 'follow') setNav('paused');
    lastMove.current = { region: next, at: Date.now() };
    if (mapReady.current && mapRef.current) {
      settleRef.current(600);
      mapRef.current.animateToRegion(next, 600);
    } else {
      pendingRegion.current = next;
    }
  }, []);

  // "Hvor er jeg?" er det første, man vil vide. Står brugeren i skiområdet,
  // åbner kortet derfor omkring dem i stedet for på hele området - én gang,
  // og kun hvis de ikke selv har flyttet kortet eller er sendt hen til noget
  // bestemt fra en anden skærm. Oversigten ligger bag "Show the whole ski area".
  const autoCentred = useRef(false);
  useEffect(() => {
    if (autoCentred.current || !location) return;
    autoCentred.current = true;
    const inside =
      Math.abs(location.latitude - resortRegion.latitude) <= resortRegion.latitudeDelta / 2 &&
      Math.abs(location.longitude - resortRegion.longitude) <= resortRegion.longitudeDelta / 2;
    if (inside && !userMoved.current && !lastMove.current && !selected) moveTo(regionAround(location, 0.03));
    // Kun første gang positionen kendes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location]);

  // Android bygger kortet forfra, hver gang man vender tilbage til fanen, og
  // kalder onMapReady igen. Er kortet lige blevet bedt om at flytte sig (en
  // genvej fra en anden skærm), gentages flytningen, så den ikke går tabt.
  const onMapReady = () => {
    mapReady.current = true;
    const recent = lastMove.current && Date.now() - lastMove.current.at < 2000 ? lastMove.current.region : null;
    const target = pendingRegion.current || recent;
    if (target) mapRef.current?.animateToRegion(target, 0);
    pendingRegion.current = null;
  };

  // Vælg noget på kortet. `lastOverlayPress` fortæller onMapPress, at trykket
  // ramte en markør/linje og ikke det tomme kort.
  const select = useCallback((kind, item) => {
    lastOverlayPress.current = Date.now();
    setSelected({ kind, item });
    setLegendOpen(false);
  }, []);

  // Et tryk på tomt kort lukker info-kort, signaturforklaring og tastatur.
  // (iOS sender også kortets onPress lige efter et tryk på en linje eller
  // markør - de tryk springes over.)
  // På Android fortæller kortet selv, hvad der blev ramt: kun 'press' er
  // et tryk på tomt kort.
  const onMapPress = (event) => {
    const action = event?.nativeEvent?.action;
    if (ANDROID && action && action !== 'press') return;
    if (Date.now() - lastOverlayPress.current < 400) return;
    setSelected(null);
    setLegendOpen(false);
    Keyboard.dismiss();
  };

  // Bed om lokationstilladelse, første gang kortet åbnes - uden den viser
  // hverken iOS eller Android den blå "her er du"-prik.
  useEffect(() => {
    requestLocation();
  }, [requestLocation]);

  // Androids tilbage-knap lukker først søgning/info-kort, før den forlader fanen.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (query || searchFocused) {
          setQuery('');
          Keyboard.dismiss();
          return true;
        }
        if (selected || legendOpen) {
          setSelected(null);
          setLegendOpen(false);
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [query, searchFocused, selected, legendOpen])
  );

  // Genveje fra andre skærme (se kommentaren over komponenten).
  const params = route.params;
  const focusKey = params?.focusKey;
  useEffect(() => {
    if (!focusKey) return;
    if (params.focusCategory === 'toilets') {
      // Toiletter er kun relevante tæt på: zoom til brugeren (eller byen).
      // Vælg det nærmeste med det samme, så svaret står i info-kortet.
      setActive({ ...allOff, toilets: true });
      if (toilets.length === 0) {
        // Området har ingen toiletter i OpenStreetMap - vis bare oversigten.
        setSelected(null);
        moveTo(resortRegion);
        return;
      }
      const here =
        location && distanceMeters(location, resortRegion) < 30000
          ? location
          : liftBottom(model.defaultLift);
      const nearestToilet = toilets.reduce((best, wc) =>
        distanceMeters(here, wc) < distanceMeters(here, best) ? wc : best
      );
      setSelected({ kind: 'toilet', item: nearestToilet });
      moveTo(regionForCoordinates([here, nearestToilet], 2.2));
    } else if (params.focusCategory) {
      const only = params.focusCategory === 'lifts' ? {} : { [params.focusCategory]: true };
      setActive({ ...allOff, ...only });
      setSelected(null);
      moveTo(resortRegion);
    } else if (params.focusLiftId) {
      const lift = lifts.find((l) => l.id === params.focusLiftId);
      if (!lift) return;
      setSelected({ kind: 'lift', item: lift });
      moveTo(regionForCoordinates(lift.coordinates));
    } else if (params.focusPisteId) {
      const group = pisteGroupOf(params.focusPisteId);
      if (!group) return;
      setSelected({ kind: 'piste', item: group });
      moveTo(regionForCoordinates(groupCoordinates(group)));
    } else if (params.focusPlaceId) {
      // Stedet vises som valgt markør, uanset hvilke filtre der er slået til -
      // vi tænder ikke for hele kategorien (det gav fx 196 hoteller på kortet).
      const place = findPlace(params.focusPlaceId);
      if (!place) return;
      setSelected({ kind: 'place', item: place });
      moveTo(regionAround(place));
    } else if (params.focusFriendId) {
      const friend = friends.find((f) => f.id === params.focusFriendId);
      if (!friend) return;
      setActive((prev) => ({ ...prev, friends: true }));
      setSelected({ kind: 'friend', item: friend });
      moveTo(regionAround(friend));
    } else if (params.showRoute && activeRoute) {
      setSelected(null);
      moveTo(regionForCoordinates([...activeRoute.coordinates, activeRoute.destination]));
    }
    // Kun focusKey skal udløse genvejen - ikke hver gang ruten/kortet ændrer sig.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  // Kildeangivelse med links. EOX beder om et link tilbage til maps.eox.at,
  // og OpenStreetMap/swisstopo kræver, at kilden kan ses. (Android viser højst
  // tre knapper i en Alert - derfor præcis tre.)
  const showMapSources = () =>
    Alert.alert(
      'Map sources',
      'Lifts, pistes and places: © OpenStreetMap contributors, via OpenSkiMap.\n\n' +
        'Snow terrain: Terrain Light { Data © OpenStreetMap contributors and others, Rendering © EOX }.\n\n' +
        'Switzerland: Federal Office of Topography ©swisstopo.',
      [
        { text: 'OpenStreetMap', onPress: () => openLink('https://www.openstreetmap.org/copyright') },
        { text: 'EOX Maps', onPress: () => openLink('https://maps.eox.at') },
        { text: 'Close', style: 'cancel' },
      ]
    );

  // Fra rækken af portrætter nederst: vis vennen og deres info-kort.
  const showFriend = (friend) => {
    setLegendOpen(false);
    setSelected({ kind: 'friend', item: friend });
    moveTo(regionAround(friend));
  };

  const goToMyLocation = async () => {
    if (locating) return;
    setLocating(true);
    const { point, reason } = await locate();
    setLocating(false);
    if (reason === 'denied') {
      Alert.alert(
        'Location is switched off',
        'Allow location access for SkiMaps in your phone settings to see where you are on the map.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ]
      );
      return;
    }
    if (!point) {
      Alert.alert(
        'Could not find your position',
        'Your phone did not get a GPS position. Try again in a moment - it often helps to stand outside.'
      );
      return;
    }
    const meters = distanceMeters(point, resortRegion);
    if (meters > 30000) {
      Alert.alert(
        `You are not in ${resort.name}`,
        `You are about ${formatDistance(meters)} away. The map shows lifts and pistes for ${resort.name} - change resort on Explore if you are skiing somewhere else.`
      );
      return;
    }
    moveTo(regionAround(point));
  };

  // --- Søgning direkte på kortet -------------------------------------------
  const here = location && distanceMeters(location, resortRegion) < 30000 ? location : null;
  const found = useMemo(
    () => search(model, query, 20, here ? { point: here, label: 'you' } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, query, here?.latitude, here?.longitude]
  );

  const closeSearch = () => {
    setQuery('');
    Keyboard.dismiss();
  };

  const openResult = (result) => {
    closeSearch();
    if (result.kind === 'lift') {
      setSelected({ kind: 'lift', item: result.data });
      moveTo(regionForCoordinates(result.data.coordinates));
    } else if (result.kind === 'piste') {
      setSelected({ kind: 'piste', item: result.data });
      moveTo(regionForCoordinates(groupCoordinates(result.data)));
    } else {
      setSelected({ kind: 'place', item: result.data });
      moveTo(regionAround(result.data));
    }
  };

  const showCategory = (category) => {
    closeSearch();
    setSelected(null);
    setActive({ ...allOff, ...(category === 'lifts' ? {} : { [category]: true }) });
    moveTo(resortRegion);
  };

  // --- Linjer ---------------------------------------------------------------
  // Lifter og pister bygges kun forfra, når zoom-niveauet skifter (tre
  // niveauer) - ikke hver gang man trykker på en filter-chip.
  const liftColor = baseMap === 'satellite' ? LIFT_COLOR_ON_SATELLITE : LIFT_COLOR;
  const liftLines = useMemo(
    () =>
      lifts.map((lift) => (
        <Polyline
          key={lift.id}
          coordinates={lift.coordinates}
          strokeColor={liftColor}
          strokeWidth={LIFT_WIDTH[level] + (baseMap === 'satellite' ? 0.5 : 0)}
          zIndex={2}
          tappable
          onPress={() => select('lift', lift)}
        />
      )),
    [lifts, level, baseMap, liftColor, select]
  );

  // Skitur-ruter (opstigning på ski) vises ikke i oversigten: i nogle områder
  // er der så mange, at de drukner selve pisterne. De kommer frem, når man
  // zoomer ind.
  const drawnPistes = useMemo(
    () => (level === 'far' ? pistes.filter((piste) => ['downhill', 'sled'].includes(pisteKind(piste))) : pistes),
    [pistes, level]
  );
  const pisteLines = useMemo(
    () =>
      drawnPistes.map((piste) => {
        const style = styleOf(piste, level);
        return (
          <Polyline
            key={piste.id}
            coordinates={piste.coordinates}
            strokeColor={style.color}
            strokeWidth={style.width}
            lineDashPattern={dashFor(style.dash)}
            lineCap={style.dash && ANDROID ? 'butt' : 'round'}
            lineJoin="round"
            zIndex={1}
            tappable
            onPress={() => select('piste', pisteGroupOf(piste.id))}
          />
        );
      }),
    [drawnPistes, styleOf, pisteGroupOf, level, select]
  );

  // Pile i køreretningen på pisterne, når man er zoomet ind - så man kan se,
  // hvilken vej en pist går (utils/pisteArrows.js). De er tegnet som streger
  // på kortet og ikke som markører: så drejer de med, når kortet drejes, og
  // der kan være mange af dem. Størrelsen regnes ud fra zoom, så de fylder
  // det samme på skærmen (ca. 8 punkter, 140 mellem hver) - i trin, så de
  // ikke tegnes om ved hver lille zoom-ændring. De vises fra den visning,
  // kortet åbner i, og tættere på; længere ude er de så små, at de ligner
  // huller i stregen.
  const arrowScale =
    region.latitudeDelta <= ARROWS_BELOW
      ? 2 **
        (Math.round(
          Math.log2((region.latitudeDelta * 111320) / Dimensions.get('window').height) * 2
        ) /
          2)
      : null;
  const arrowLines = useMemo(() => {
    if (!arrowScale) return null;
    return pisteArrows(drawnPistes, elevations, viewBox, {
      spacingMeters: 140 * arrowScale,
      sizeMeters: 8 * arrowScale,
    }).map((arrow) => (
      <Polyline
        key={`arrow-${arrow.key}`}
        coordinates={arrow.coordinates}
        strokeColor={colors.white}
        strokeWidth={2.5}
        lineCap="round"
        lineJoin="round"
        zIndex={2}
        tappable={false}
      />
    ));
  }, [arrowScale, drawnPistes, elevations, viewBox]);

  // Sorte pister kan ikke ses på et mørkt satellitfoto, så dér får de en hvid
  // kant: den samme linje tegnet lidt bredere i hvid nedenunder.
  const blackPisteCasings = useMemo(
    () =>
      baseMap !== 'satellite'
        ? null
        : pistes
            .filter(
              (piste) =>
                pisteKind(piste) === 'downhill' &&
                ['advanced', 'expert', 'extreme'].includes(piste.difficulty)
            )
            .map((piste) => (
              <Polyline
                key={`casing-${piste.id}`}
                coordinates={piste.coordinates}
                strokeColor={colors.white}
                strokeWidth={PISTE_WIDTH[level] + 1.5}
                lineCap="round"
                lineJoin="round"
                zIndex={0}
              />
            )),
    [level, baseMap]
  );

  // Liftstationer som små ringe. Radius er i meter, så de følger zoom af sig selv.
  const stationCircles = useMemo(
    () =>
      liftStations.map((station) => (
        <Circle
          key={station.id}
          center={{ latitude: station.latitude, longitude: station.longitude }}
          radius={STATION_RADIUS[level]}
          fillColor={colors.white}
          strokeColor={LIFT_COLOR}
          strokeWidth={ANDROID ? 2 * PixelRatio.get() : 2}
          zIndex={3}
        />
      )),
    [level]
  );

  // Den valgte lift/pist: mørk kant, hvid kant og så linjen selv i sin egen
  // farve øverst - en rød pist bliver ved med at være rød, når den er valgt.
  const selectedLines = useMemo(() => {
    if (!selected || (selected.kind !== 'lift' && selected.kind !== 'piste')) return null;
    const parts =
      selected.kind === 'lift'
        ? [{ id: selected.item.id, coordinates: selected.item.coordinates, color: liftColor, width: LIFT_WIDTH[level] + 1.5 }]
        : selected.item.pistes.map((piste) => {
            const style = styleOf(piste, level);
            return { id: piste.id, coordinates: piste.coordinates, color: style.color, width: style.width + 1 };
          });
    return parts.flatMap((part) => [
      <Polyline
        key={`sel-a-${part.id}-${overlayEpoch}`}
        coordinates={part.coordinates}
        strokeColor={colors.deep}
        strokeWidth={part.width + 9}
        lineCap="round"
        lineJoin="round"
        zIndex={4}
      />,
      <Polyline
        key={`sel-b-${part.id}-${overlayEpoch}`}
        coordinates={part.coordinates}
        strokeColor={colors.white}
        strokeWidth={part.width + 5}
        lineCap="round"
        lineJoin="round"
        zIndex={5}
      />,
      <Polyline
        key={`sel-c-${part.id}-${overlayEpoch}`}
        coordinates={part.coordinates}
        strokeColor={part.color}
        strokeWidth={part.width}
        lineCap="round"
        lineJoin="round"
        zIndex={6}
      />,
    ]);
  }, [selected, level, liftColor, overlayEpoch]);

  // --- Markører ---------------------------------------------------------------
  // Steder: dem, filtrene viser, plus gemte steder (altid synlige, med hjerte).
  // Det valgte sted tegnes for sig selv længere nede, så det ligger øverst.
  const savedIds = useMemo(() => new Set(savedPlaces.map((place) => place.id)), [savedPlaces]);
  const selectedPlaceId = selected?.kind === 'place' ? selected.item.id : null;

  const shownPlaces = useMemo(
    () =>
      allPlaces.filter(
        (place) => place.id !== selectedPlaceId && (active[place.category] || savedIds.has(place.id))
      ),
    [allPlaces, active, savedIds, selectedPlaceId]
  );

  // Steder, der ville ligge oven i hinanden, samles i klynger - regnet ud
  // forfra, hver gang udsnittet ændres. Gemte steder holdes udenfor: dem skal
  // man altid kunne se som deres eget hjerte. Zoomet helt ind er der ingen
  // klynger (og så afhænger markørerne heller ikke af udsnittet).
  const clusterRegion = region.latitudeDelta < CLUSTER_OFF_BELOW ? null : region;
  const placeGroups = useMemo(() => {
    if (!clusterRegion) return { single: shownPlaces, clusters: [] };
    const single = shownPlaces.filter((place) => savedIds.has(place.id));
    const clusters = [];
    const loose = shownPlaces.filter((place) => !savedIds.has(place.id));
    for (const group of clusterPoints(loose, clusterRegion)) {
      if (group.count === 1) single.push(group.points[0]);
      else clusters.push(group);
    }
    return { single, clusters };
  }, [shownPlaces, savedIds, clusterRegion]);

  // Et tryk på en klynge zoomer ind på dens steder - det åbner ikke noget
  // info-kort. `lastOverlayPress` sættes alligevel, så onMapPress ikke tager
  // trykket for et tryk på tomt kort.
  const lastClusterPress = useRef(null); // { id, at, latitudeDelta }
  const onClusterPress = useCallback(
    (cluster) => {
      const now = Date.now();
      lastOverlayPress.current = now;
      const shown = lastRegion.current;
      const before = lastClusterPress.current;
      lastClusterPress.current = { id: cluster.id, at: now, latitudeDelta: shown.latitudeDelta };
      // To tilfælde, hvor det ikke hjælper at zoome: stederne ligger (næsten)
      // samme sted, eller sidste tryk på samme klynge fik ikke kortet tættere
      // på (det står på største zoom). Så vælges det første sted i stedet, så
      // man aldrig sidder fast på en klynge. Sekundet er til animationen -
      // før den er færdig, kender vi ikke det nye udsnit.
      const stuck =
        before?.id === cluster.id &&
        now - before.at > 1000 &&
        shown.latitudeDelta > before.latitudeDelta * 0.9;
      if (stuck || spreadMeters(cluster.points) < CLUSTER_SAME_SPOT_METERS) {
        select('place', cluster.points[0]);
        return;
      }
      const fit = regionForCoordinates(cluster.points, 1.6);
      // regionForCoordinates går aldrig tættere på end 0.006 grader. Står
      // kortet (næsten) dér i forvejen, ville trykket ikke flytte noget - så
      // halveres udsnittet i stedet, til stederne skilles, eller kortet er så
      // tæt på, at klyngerne hører op.
      const share = Math.max(
        fit.latitudeDelta / shown.latitudeDelta,
        fit.longitudeDelta / shown.longitudeDelta
      );
      moveTo(
        share < 0.7
          ? fit
          : {
              latitude: fit.latitude,
              longitude: fit.longitude,
              latitudeDelta: shown.latitudeDelta / 2,
              longitudeDelta: shown.longitudeDelta / 2,
            }
      );
    },
    [select, moveTo]
  );

  const placeMarkers = useMemo(() => {
    const compact = level === 'far';
    const singleMarkers = placeGroups.single.map((place) => {
      const meta = categoryMeta[place.category];
      const saved = savedIds.has(place.id);
      const color = saved ? colors.saved : meta.color;
      return (
        <Marker
          // `key` skifter med zoom-niveauet, fordi Android ellers ikke
          // tegner en markør om.
          key={`${place.id}-${compact ? 'dot' : 'full'}-${saved ? 's' : 'n'}`}
          coordinate={{ latitude: place.latitude, longitude: place.longitude }}
          anchor={{ x: 0.5, y: 0.5 }}
          zIndex={saved ? 12 : 10}
          tracksViewChanges={false}
          onPress={() => select('place', place)}
        >
          {/* Den gennemsigtige ramme gør trykfladen større end selve prikken. */}
          <View style={compact ? styles.markerHitSmall : styles.markerHit} collapsable={false}>
            {compact ? (
              <View style={[styles.placeDotSmall, { backgroundColor: color }]} />
            ) : (
              <View style={[styles.placeDot, { backgroundColor: color }]}>
                <Ionicons name={saved ? 'heart' : meta.icon.replace('-outline', '')} size={14} color={colors.white} />
              </View>
            )}
          </View>
        </Marker>
      );
    });
    // Klyngerne kommer efter de enkelte steder og har højere zIndex, så de
    // ligger øverst på både iOS (rækkefølge) og Android (zIndex).
    const clusterMarkers = placeGroups.clusters.map((cluster) => (
      <Marker
        // Klyngens id indeholder antallet, så `key` skifter, når tallet gør -
        // Android tegner ellers ikke markøren om.
        key={cluster.id}
        coordinate={{ latitude: cluster.latitude, longitude: cluster.longitude }}
        anchor={{ x: 0.5, y: 0.5 }}
        zIndex={13}
        tracksViewChanges={false}
        onPress={() => onClusterPress(cluster)}
      >
        <View style={styles.markerHit} collapsable={false}>
          <View
            style={[
              styles.clusterMarker,
              cluster.count >= 10 && styles.clusterMarkerLarge,
              // I oversigten er de enkelte steder små prikker - så skal
              // klyngerne heller ikke fylde.
              compact && styles.clusterMarkerSmall,
            ]}
          >
            <Text
              style={[styles.clusterMarkerText, compact && styles.clusterMarkerTextSmall]}
              maxFontSizeMultiplier={1.2}
            >
              {cluster.count > 99 ? '99+' : cluster.count}
            </Text>
          </View>
        </View>
      </Marker>
    ));
    return [...singleMarkers, ...clusterMarkers];
  }, [placeGroups, level, savedIds, select, onClusterPress]);

  const toiletMarkers = useMemo(() => {
    if (!active.toilets) return null;
    const compact = level === 'far';
    return toilets.map((wc) => (
      <Marker
        key={`${wc.id}-${compact ? 'dot' : 'full'}`}
        coordinate={{ latitude: wc.latitude, longitude: wc.longitude }}
        anchor={{ x: 0.5, y: 0.5 }}
        zIndex={11}
        tracksViewChanges={false}
        onPress={() => select('toilet', wc)}
      >
        <View style={compact ? styles.markerHitSmall : styles.markerHit} collapsable={false}>
          {compact ? (
            <View style={[styles.placeDotSmall, styles.toiletDotSmall]} />
          ) : (
            <View style={styles.toiletMarker}>
              <Text style={styles.toiletMarkerText} maxFontSizeMultiplier={1.2}>
                WC
              </Text>
            </View>
          )}
        </View>
      </Marker>
    ));
  }, [active.toilets, level, select]);

  const friendMarkers = useMemo(
    () =>
      active.friends
        ? friends.map((friend) => (
            <FriendMarker
              key={`${friend.id}-${level === 'far' ? 'small' : 'full'}`}
              friend={friend}
              // I oversigten er vennerne små, så de ikke dækker lifterne.
              small={level === 'far'}
              onPress={select}
            />
          ))
        : null,
    [active.friends, select, level]
  );

  // Navneskilte: lifter altid, når man er zoomet ind; pister kun dem i udsnittet.
  const nameLabels = useMemo(() => {
    if (level === 'far') return null;
    const liftNameLabels = liftLabels
      .filter((label) => level === 'near' || label.main)
      .map(({ lift, coordinate, names }) => (
        <Marker
          key={`label-${lift.id}`}
          coordinate={coordinate}
          anchor={{ x: 0.5, y: 0.5 }}
          zIndex={8}
          tracksViewChanges={false}
          onPress={() => select('lift', lift)}
        >
          <Text style={styles.liftLabel} maxFontSizeMultiplier={1.2}>
            {names.join(' · ')}
          </Text>
        </Marker>
      ));
    const pisteNameLabels = (labelRegion ? pisteLabels : [])
      .filter(({ coordinate }) => inRegion(coordinate, labelRegion))
      .slice(0, 30)
      .map(({ group, label, coordinate }) => (
        <Marker
          key={`piste-label-${group.id}`}
          coordinate={coordinate}
          anchor={{ x: 0.5, y: 0.5 }}
          zIndex={7}
          tracksViewChanges={false}
          onPress={() => select('piste', group)}
        >
          <View style={styles.pisteLabel}>
            <View style={[styles.pisteLabelDot, { backgroundColor: styleOf(group.pistes[0], 'near').color }]} />
            <Text style={styles.pisteLabelText} maxFontSizeMultiplier={1.2}>
              {label}
            </Text>
          </View>
        </Marker>
      ));
    return [...pisteNameLabels, ...liftNameLabels];
  }, [level, labelRegion, select]);

  // --- Info-kort ------------------------------------------------------------
  // "Route" på kortet tegner ruten med det samme - fra ens position (eller
  // hovedliften) på det gemte niveau - og viser rutekortet nederst. Før åbnede
  // den en hel side, hvor man skulle trykke "Show on map" for at komme
  // tilbage til det kort, man stod på.
  // Rute-siden bruges stadig, når der er noget at tage stilling til: første
  // gang (intet niveau valgt endnu), og når der ingen rute er på niveauet -
  // siden forklarer hvorfor og tilbyder et sværere.
  const showRouteOnMap = (planned) => {
    setActiveRoute(planned);
    setSelected(null);
    setLegendOpen(false);
    if (planned.coordinates.length > 1) {
      moveTo(regionForCoordinates([...planned.coordinates, planned.destination]));
    }
    setNav('off');
  };

  // Kameraet i navigation: tæt på brugeren og drejet, så ruten peger opad.
  // Står brugeren ikke ved ruten (den starter ved en lift, og de er et andet
  // sted), bruges rutens start. Apple Maps måler zoom som kameraets højde over
  // jorden, Google Maps som et zoomtrin - begge sættes ud fra samme udsnit.
  const flyToNav = (duration = 700) => {
    if (!activeRoute || activeRoute.coordinates.length < 2 || !mapRef.current) return;
    const atRoute = location && (activeRoute.start?.choice === 'location' || progress?.onRoute);
    const center = atRoute ? location : activeRoute.coordinates[0];
    const metersPerPoint = 156543.03392 * Math.cos((center.latitude * Math.PI) / 180);
    settleAfter(duration);
    mapRef.current.animateCamera(
      {
        center: { latitude: center.latitude, longitude: center.longitude },
        heading: routeHeading(activeRoute, center) ?? 0,
        pitch: 0,
        altitude: NAV_VIEW_METERS / 0.536,
        zoom: Math.log2((metersPerPoint * Dimensions.get('window').height) / NAV_VIEW_METERS),
      },
      { duration }
    );
  };
  const startNav = () => {
    setSelected(null);
    setLegendOpen(false);
    setLevelOpen(false);
    setNav('follow');
    flyToNav();
  };
  const showWholeRoute = () => {
    moveTo(regionForCoordinates([...activeRoute.coordinates, activeRoute.destination]));
    setNav('off');
  };
  const endRoute = () => {
    setNav('off');
    clearRoute();
  };
  // Uden en rute er der intet at følge.
  useEffect(() => {
    if (!activeRoute && nav !== 'off') setNav('off');
  }, [activeRoute, nav]);
  // Mens kortet følger: flyt med, hver gang positionen ændrer sig.
  useEffect(() => {
    if (nav === 'follow') flyToNav(900);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location?.latitude, location?.longitude]);
  const routeTo = (destination) => {
    const planned =
      savedSkill === null ? null : planRoute(model, { destination, location, skill: savedSkill });
    if (!planned || planned.steps.length === 0) {
      navigation.navigate('Route', { destination });
      return;
    }
    setLevelOpen(false);
    showRouteOnMap(planned);
  };
  // Skift niveau direkte på rutekortet. Niveauet gemmes (som på rute-siden),
  // men kun hvis der faktisk er en rute på det.
  const changeRouteLevel = (levelId) => {
    if (!activeRoute || levelId === activeRoute.skill) return;
    const planned = planRoute(model, {
      destination: activeRoute.destination,
      start: activeRoute.start,
      location,
      skill: levelId,
    });
    if (!planned) {
      const label = skillLabel(levelId, resort.convention).toLowerCase();
      Alert.alert(
        levelId === 'none' ? 'No route without skis' : `No route on ${label} pistes`,
        levelId === 'none'
          ? `The way to ${activeRoute.destination.name} includes a ski piste.`
          : `There is no way to ${activeRoute.destination.name} from ${activeRoute.startLabel} on ${label} pistes or easier.`
      );
      return;
    }
    setSkill(levelId);
    showRouteOnMap(planned);
  };

  const renderSelectedCard = () => {
    if (!selected) return null;
    const { kind, item } = selected;
    const close = () => setSelected(null);
    if (kind === 'lift') {
      return (
        <MapCard icon="triangle-outline" title={item.name} subtitle={liftSubtitle(model, item)} onClose={close}>
          <CardButton
            primary
            icon="navigate"
            label="Route to lift"
            onPress={() => routeTo({ id: `lift-${item.id}`, name: `${item.name} lift`, ...liftBottom(item) })}
          />
        </MapCard>
      );
    }
    if (kind === 'piste') {
      // En pist eller kælkebane er ikke en blindgyde: man kan få en rute til
      // dens øverste ende - der, hvor man starter.
      const sled = item.kind === 'sled';
      const top = sled || item.kind === 'downhill' ? model.pisteTop(item) : null;
      const topLift = top ? nearestLiftStation(top) : null;
      const startsAt =
        sled && topLift && topLift.meters < 400 ? `\nStarts by the ${topLift.lift.name} lift` : '';
      return (
        <MapCard
          icon="ellipse"
          iconColor={styleOf(item.pistes[0], 'near').color}
          title={item.name || 'Unnamed piste'}
          subtitle={`${pisteSubtitle(model, item)}${startsAt}`}
          onClose={close}
        >
          {top ? (
            <CardButton
              primary
              icon="navigate"
              label={sled ? 'Route to the start' : 'Route to the top'}
              onPress={() =>
                routeTo({
                  id: `piste-${item.id}`,
                  name: sled ? 'the start of the sled run' : `the top of ${item.name || 'this piste'}`,
                  ...top,
                })
              }
            />
          ) : null}
        </MapCard>
      );
    }
    if (kind === 'place') {
      const saved = isSaved(item.id);
      return (
        <MapCard
          image={<PlaceThumb place={item} size={48} style={styles.mapCardImage} />}
          title={item.name}
          subtitle={placeSubtitle(model, item)}
          onClose={close}
        >
          <CardButton primary icon="navigate" label="Route" onPress={() => routeTo(item)} />
          <CardButton label="Details" onPress={() => navigation.navigate('POIDetail', { poi: item })} />
          <TouchableOpacity
            style={styles.mapCardIconButton}
            onPress={() => toggleSave(item)}
            accessibilityRole="button"
            accessibilityLabel={saved ? 'Remove from saved places' : 'Save place'}
            accessibilityState={{ selected: saved }}
          >
            <Ionicons name={saved ? 'heart' : 'heart-outline'} size={20} color={saved ? colors.saved : colors.primary} />
          </TouchableOpacity>
        </MapCard>
      );
    }
    if (kind === 'friend') {
      const away = location ? ` · ${formatDistance(distanceMeters(location, item))} away` : '';
      return (
        <MapCard
          image={<Avatar friend={item} size={44} style={styles.mapCardImage} />}
          title={item.name}
          // Vennerne er eksempler, indtil appen har login - det skal stå der,
          // hvor man møder dem, ikke kun på Friends-fanen.
          subtitle={`Example friend · ${item.status} · ${item.online ? 'online' : 'offline'}${away}`}
          onClose={close}
        >
          <CardButton
            primary
            icon="navigate"
            label={`Route to ${item.name}`}
            onPress={() => routeTo({ id: `friend-${item.id}`, name: item.name, latitude: item.latitude, longitude: item.longitude })}
          />
        </MapCard>
      );
    }
    // toilet
    const nearest = nearestLiftStation(item);
    const toiletAway =
      location && distanceMeters(location, item) < 30000
        ? `${formatDistance(distanceMeters(location, item))} from you`
        : null;
    return (
      <MapCard
        icon="water-outline"
        title="Public toilet"
        subtitle={[toiletAway, nearest ? `${formatDistance(nearest.meters)} from ${nearest.lift.name} lift` : null]
          .filter(Boolean)
          .join(' · ')}
        onClose={close}
      >
        <CardButton
          primary
          icon="navigate"
          label="Route"
          onPress={() => routeTo({ id: item.id, name: 'Public toilet', latitude: item.latitude, longitude: item.longitude })}
        />
      </MapCard>
    );
  };

  const selectedPoint =
    selected && ['place', 'friend', 'toilet'].includes(selected.kind) ? selected.item : null;
  const searching = found !== null;
  const filtersChanged = filterChips.some((chip) => active[chip.id] !== defaultActive[chip.id]);

  // Er kortet flyttet væk fra skiområdet eller zoomet helt ud? Så tilbyder
  // "Reset map" vejen hjem.
  const zoomedFarOut = region.latitudeDelta > resortRegion.latitudeDelta * 3;
  const farFromResort =
    Math.abs(region.latitude - resortRegion.latitude) > resortRegion.latitudeDelta ||
    Math.abs(region.longitude - resortRegion.longitude) > resortRegion.longitudeDelta ||
    zoomedFarOut;
  // Én knap tilbage til det normale: filtre, terrænkort og - hvis man er
  // faret vild - skiområdet i billedet.
  const resetMap = () => {
    setActive(defaultActive);
    if (baseMap === 'satellite') toggleBaseMap();
    if (farFromResort) moveTo(resortRegion);
  };

  const showWholeArea = () => {
    setLegendOpen(false);
    moveTo(resortRegion);
  };

  return (
    <View style={styles.mapScreen}>
      {isFocused && baseMap === 'satellite' ? <StatusBar style="light" /> : null}

      <View style={styles.mapContainer}>
        <MapView
          key={baseMap}
          ref={mapRef}
          style={styles.map}
          initialRegion={lastRegion.current}
          mapType={nativeMapType[baseMap]}
          showsUserLocation={permission === 'granted' && !location}
          showsMyLocationButton={false}
          showsPointsOfInterests={false}
          showsBuildings={false}
          showsTraffic={false}
          showsCompass={false}
          toolbarEnabled={false}
          moveOnMarkerPress={false}
          // Kortet kan drejes med to fingre (kompasknappen drejer tilbage),
          // men ikke vippes: zoom-niveauet regnes ud fra udsnittet. Kortets
          // eget kompas ville ligge bag søgefeltet, så appen har sit eget.
          rotateEnabled
          pitchEnabled={false}
          // Ingen grænse for at zoome ud: på iOS hopper kortet tilbage, når en
          // grænse rammes, og det ligner en fejl. "Reset map" fører hjem igen.
          maxZoomLevel={18}
          onMapReady={onMapReady}
          onPress={onMapPress}
          onTouchMove={onMapTouchMove}
          onRegionChange={onRegionChange}
          onRegionChangeComplete={onRegionChangeComplete}
        >
          {/* Rækkefølgen her er lagenes rækkefølge, nederst først. zIndex gør
              det samme på Android; på iOS er det rækkefølgen, der tæller. */}
          {baseMap === 'terrain' && (
            <Polygon
              coordinates={washCoordinates}
              fillColor={CLOSE_UP_WASH}
              strokeColor="transparent"
              strokeWidth={0}
              tappable={false}
              zIndex={-4}
            />
          )}
          {baseMap === 'terrain' && (
            <UrlTile
              urlTemplate={snowTerrain}
              maximumZ={SNOW_MAX_ZOOM}
              tileSize={256}
              doubleTileSize={ANDROID}
              zIndex={-3}
            />
          )}
          {baseMap === 'terrain' && (
            <UrlTile urlTemplate={swissRelief} maximumZ={MAX_TILE_ZOOM} tileSize={256} zIndex={-2} />
          )}

          {/* Pister (farvet efter sværhedsgrad), lifter ovenpå, stationer øverst */}
          {blackPisteCasings}
          {pisteLines}
          {arrowLines}
          {liftLines}
          {stationCircles}

          {/* Dæmper løjpenettet, mens en rute vises (se ROUTE_DIM). Nøglen
              følger overlayEpoch ligesom ruten: på iOS ender det sidst
              tilføjede lag øverst, så sløret skal lægges på igen, hver gang
              stregerne nedenunder er tegnet om - og altid før ruten. */}
          {activeRoute && (
            <Polygon
              key={`route-dim-${overlayEpoch}`}
              coordinates={washCoordinates}
              fillColor={ROUTE_DIM[baseMap] || ROUTE_DIM.terrain}
              strokeColor="transparent"
              strokeWidth={0}
              tappable={false}
              zIndex={3.5}
            />
          )}
          {selectedLines}

          {/* Aktiv rute fra rutefindingen - hvid kant under en tydelig farve.
              Hele ruten tegnes i rutens farve (det, man selv kører). Oven på
              den får lifterne samme mørke farve som lift-trinene i listen, og
              gå-stykker bliver prikkede - ellers kan man ikke se, hvor man
              står på ski, og hvor man bliver båret op. */}
          {activeRoute && activeRoute.coordinates.length > 1 && (
            <React.Fragment key={`route-${overlayEpoch}`}>
              <Polyline
                coordinates={activeRoute.coordinates}
                strokeColor={colors.white}
                strokeWidth={11}
                lineCap="round"
                lineJoin="round"
                zIndex={7}
              />
              <Polyline
                coordinates={activeRoute.coordinates}
                strokeColor={colors.route}
                strokeWidth={6}
                lineCap="round"
                lineJoin="round"
                zIndex={8}
              />
              {activeRoute.steps
                .filter((step) => step.kind === 'lift' && step.coordinates.length > 1)
                .map((step) => (
                  <Polyline
                    key={`route-lift-${step.key}`}
                    coordinates={step.coordinates}
                    strokeColor={colors.primary}
                    strokeWidth={6}
                    lineCap="round"
                    lineJoin="round"
                    zIndex={9}
                  />
                ))}
              {activeRoute.steps
                .filter((step) => step.kind === 'walk' && step.coordinates.length > 1)
                .map((step) => (
                  <Polyline
                    key={`route-walk-${step.key}`}
                    coordinates={step.coordinates}
                    strokeColor={colors.white}
                    strokeWidth={4}
                    lineCap="round"
                    lineDashPattern={dashFor([1, 8])}
                    zIndex={9}
                  />
                ))}
            </React.Fragment>
          )}

          {/* Vores egne bynavne for skiområdets byer. På satellit er telefonens
              egne stednavne tydelige nok. Zoomet langt ud ville de ligge
              oven i hinanden, så dér vises de ikke. */}
          {baseMap === 'terrain' &&
            !zoomedFarOut &&
            towns.map((town) => (
              <Marker
                key={town.id}
                coordinate={{ latitude: town.latitude, longitude: town.longitude }}
                // Navnet står lige over byens punkt (luften ligger i rammen),
                // så klyngen af markører i byen ikke dækker det.
                anchor={{ x: 0.5, y: 1 }}
                zIndex={6}
                tracksViewChanges={false}
                onPress={onMapPress}
              >
                <View style={styles.townLabelWrap} collapsable={false}>
                  <Text style={styles.townLabel} maxFontSizeMultiplier={1.2}>
                    {town.name}
                  </Text>
                </View>
              </Marker>
            ))}

          {nameLabels}
          {placeMarkers}
          {toiletMarkers}
          {friendMarkers}

          {/* Det valgte sted/ven/toilet: større markør med ring, altid øverst */}
          {selectedPoint && (
            <Marker
              key={`selected-${selected.kind}-${selectedPoint.id}`}
              coordinate={{ latitude: selectedPoint.latitude, longitude: selectedPoint.longitude }}
              anchor={{ x: 0.5, y: 0.5 }}
              zIndex={20}
              onPress={() => select(selected.kind, selectedPoint)}
            >
              <View style={styles.focusRing}>
                {selected.kind === 'place' ? (
                  <View
                    style={[
                      styles.placeDot,
                      styles.placeDotSelected,
                      {
                        backgroundColor: isSaved(selectedPoint.id)
                          ? colors.saved
                          : categoryMeta[placeCategory(selectedPoint)]?.color || colors.primary,
                      },
                    ]}
                  >
                    <Ionicons
                      name={
                        isSaved(selectedPoint.id)
                          ? 'heart'
                          : (categoryMeta[placeCategory(selectedPoint)]?.icon || 'location-outline').replace('-outline', '')
                      }
                      size={17}
                      color={colors.white}
                    />
                  </View>
                ) : selected.kind === 'friend' ? (
                  <View style={[styles.friendMarker, { backgroundColor: selectedPoint.color }]}>
                    {friendPhoto(selectedPoint) ? (
                      <Image
                        source={friendPhoto(selectedPoint)}
                        style={styles.friendMarkerPhoto}
                        resizeMode="cover"
                        fadeDuration={0}
                      />
                    ) : (
                      <Text style={styles.friendMarkerText} maxFontSizeMultiplier={1.2}>
                        {selectedPoint.initials}
                      </Text>
                    )}
                  </View>
                ) : (
                  <View style={styles.toiletMarker}>
                    <Text style={styles.toiletMarkerText} maxFontSizeMultiplier={1.2}>
                      WC
                    </Text>
                  </View>
                )}
              </View>
            </Marker>
          )}

          {/* Brugeren selv. Telefonens egen blå prik ligger UNDER appens
              markører og forsvandt bag et toilet- eller café-ikon, lige når
              man stod ved liften. Vores egen ligger øverst. Den vises også
              for demo-placeringen (context/LocationContext.js). Kender vi
              retningen, viser en kegle, hvilken vej brugeren kigger. */}
          {location ? <YouMarker coordinate={location} facing={facing} mapTurn={needle} mapHeading={heading} /> : null}

          {/* Rutens start og mål */}
          {activeRoute && activeRoute.coordinates.length > 1 && (
            <Marker
              coordinate={activeRoute.coordinates[0]}
              anchor={{ x: 0.5, y: 0.5 }}
              zIndex={21}
              tracksViewChanges={false}
            >
              <View style={styles.routeStartDot} />
            </Marker>
          )}
          {activeRoute && (
            <Marker
              coordinate={{
                latitude: activeRoute.destination.latitude,
                longitude: activeRoute.destination.longitude,
              }}
              pinColor={colors.route}
              zIndex={22}
            />
          )}
        </MapView>

        {/* Øverst: søgefelt, filtre og signaturforklaring oven på kortet */}
        <View style={[styles.mapTop, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <View style={styles.mapSearchBar}>
            <Ionicons name="search-outline" size={20} color={colors.textMuted} />
            <TextInput
              ref={searchInput}
              style={styles.searchInput}
              placeholder="Search lifts, pistes and places"
              placeholderTextColor={colors.textMuted}
              maxFontSizeMultiplier={1.3}
              value={query}
              onChangeText={setQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel="Search the map"
            />
            {query.length > 0 || searchFocused ? (
              <TouchableOpacity
                onPress={closeSearch}
                style={styles.searchClear}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <Ionicons name="close-circle" size={20} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>

          {searching ? (
            <View style={styles.mapSearchResults}>
              <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
                {found.category ? (
                  <TouchableOpacity style={styles.mapSearchRow} onPress={() => showCategory(found.category)}>
                    <Ionicons name="map-outline" size={20} color={colors.primary} style={styles.mapSearchRowIcon} />
                    <View style={styles.rowTextWrap}>
                      <Text style={styles.mapSearchRowTitle}>
                        Show all {(filterChips.find((chip) => chip.id === found.category)?.label || 'lifts').toLowerCase()} on
                        the map
                      </Text>
                    </View>
                  </TouchableOpacity>
                ) : null}
                {found.results.map((result) => (
                  <TouchableOpacity
                    key={`${result.kind}-${result.id}`}
                    style={styles.mapSearchRow}
                    onPress={() => openResult(result)}
                  >
                    <Ionicons
                      name={
                        result.kind === 'lift'
                          ? 'triangle-outline'
                          : result.kind === 'piste'
                            ? 'trending-down-outline'
                            : categoryMeta[placeCategory(result.data)]?.icon || 'location-outline'
                      }
                      size={20}
                      color={colors.primary}
                      style={styles.mapSearchRowIcon}
                    />
                    <View style={styles.rowTextWrap}>
                      <Text style={styles.mapSearchRowTitle} numberOfLines={1}>
                        {result.title}
                      </Text>
                      <Text style={styles.mapSearchRowSubtitle} numberOfLines={1}>
                        {result.subtitle}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
                {found.total === 0 && !found.category ? (
                  <Text style={styles.mapSearchEmpty}>
                    No lifts, pistes or places match "{query.trim()}".
                  </Text>
                ) : null}
                {found.total > found.results.length ? (
                  <Text style={styles.mapSearchEmpty}>
                    Showing {found.results.length} of {found.total} - keep typing to narrow it down.
                  </Text>
                ) : null}
              </ScrollView>
            </View>
          ) : (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.mapChipsRow}
                contentContainerStyle={styles.mapChipsContent}
                keyboardShouldPersistTaps="handled"
              >
                {filtersChanged || baseMap === 'satellite' || farFromResort ? (
                  <TouchableOpacity
                    style={[styles.chip, styles.chipFloating]}
                    onPress={resetMap}
                    accessibilityRole="button"
                    accessibilityLabel="Reset the map: standard filters, terrain map and the ski area in view"
                  >
                    <Ionicons name="refresh" size={16} color={colors.textDark} />
                    <Text style={styles.chipText} maxFontSizeMultiplier={1.3}>
                      Reset map
                    </Text>
                  </TouchableOpacity>
                ) : null}
                {filterChips.map((chip) => {
                  const on = active[chip.id];
                  return (
                    <TouchableOpacity
                      key={chip.id}
                      style={[styles.chip, styles.chipFloating, on && styles.chipActive]}
                      onPress={() => toggleFilter(chip.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${chip.label}, ${on ? 'shown' : 'hidden'}`}
                    >
                      <Ionicons name={chip.icon} size={16} color={on ? colors.white : colors.textDark} />
                      <Text style={[styles.chipText, on && styles.chipTextActive]} maxFontSizeMultiplier={1.3}>
                        {chip.label}
                      </Text>
                      {/* Fluebenet viser, at filtret er TIL - en mørk knap alene
                          blev læst som en genvej, og et tryk skjulte stederne. */}
                      {on ? <Ionicons name="checkmark" size={15} color={colors.white} style={{ marginLeft: 4 }} /> : null}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {legendOpen ? (
                <View style={styles.legendCard}>
                  {legendItems.map((item) => (
                    <View key={item.label} style={styles.legendItem}>
                      <View style={styles.legendSwatchWrap}>
                        {item.dashed ? (
                          <>
                            <View style={[styles.legendDash, { backgroundColor: item.color }]} />
                            <View style={[styles.legendDash, { backgroundColor: item.color }]} />
                            <View style={[styles.legendDash, { backgroundColor: item.color }]} />
                          </>
                        ) : (
                          <View
                            style={[
                              styles.legendSwatch,
                              { backgroundColor: item.color },
                              item.lift && styles.legendSwatchLift,
                            ]}
                          />
                        )}
                        {item.lift ? <View style={styles.legendStation} /> : null}
                      </View>
                      <Text style={styles.legendText}>{item.label}</Text>
                    </View>
                  ))}
                  <Text style={styles.legendFootnote}>
                    {lifts.length} lifts · {pisteKm} km of pistes · {allPlaces.length} places. Tap a
                    line or a marker for details.
                  </Text>
                  <TouchableOpacity
                    style={[styles.smallButton, { marginTop: 10, marginRight: 0 }]}
                    onPress={showWholeArea}
                    accessibilityRole="button"
                  >
                    <Text style={styles.smallButtonText}>Show the whole ski area</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </>
          )}
        </View>

        {/* Nederst: knapper til højre, info-kort under dem */}
        {!searching ? (
          <View style={styles.mapBottom} pointerEvents="box-none">
            <View style={styles.mapBottomRow} pointerEvents="box-none">
            {/* Vennerne som en række portrætter: et tryk flyver hen til vennen
                og åbner deres info-kort, så man ikke skal lede på kortet.
                Rækken er væk, mens en rute er i gang - så er det ruten, der
                skal have pladsen. */}
            {active.friends && friends.length > 0 && !activeRoute ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={[styles.friendStrip, !selected && styles.friendStripLow]}
                contentContainerStyle={styles.friendStripContent}
              >
                {friends.map((friend) => {
                  const on = selected?.kind === 'friend' && selected.item.id === friend.id;
                  return (
                    <TouchableOpacity
                      key={friend.id}
                      style={[styles.friendChip, on && styles.friendChipOn]}
                      onPress={() => showFriend(friend)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`Show ${friend.name} on the map${friend.online ? '' : ', offline'}`}
                    >
                      <Avatar friend={friend} size={40} style={!friend.online && styles.dimmed} />
                      {friend.online ? <View style={styles.friendChipDot} /> : null}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : activeRoute && nav === 'paused' && !selected ? (
              // Brugeren har flyttet kortet væk under navigationen.
              <View style={styles.friendStrip} pointerEvents="box-none">
                <TouchableOpacity
                  style={styles.recentre}
                  onPress={startNav}
                  accessibilityRole="button"
                  accessibilityLabel="Re-centre the map on your position"
                >
                  <Ionicons name="navigate" size={16} color={colors.white} style={{ marginRight: 6 }} />
                  <Text style={styles.recentreText} maxFontSizeMultiplier={1.3}>
                    Re-centre
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.friendStrip} pointerEvents="none" />
            )}
            <View style={styles.mapButtons} pointerEvents="box-none">
              {/* Kompas: kun når kortet er drejet. Den røde spids peger mod nord. */}
              {heading !== 0 ? (
                <TouchableOpacity
                  style={styles.mapButton}
                  onPress={faceNorth}
                  accessibilityRole="button"
                  accessibilityLabel="Turn the map north up"
                >
                  <Animated.View
                    style={[
                      styles.compassNeedle,
                      {
                        transform: [
                          {
                            rotate: needle.interpolate({
                              inputRange: [0, 360],
                              outputRange: ['0deg', '-360deg'],
                            }),
                          },
                        ],
                      },
                    ]}
                  >
                    <View style={styles.compassNorth} />
                    <View style={styles.compassSouth} />
                  </Animated.View>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                style={[styles.mapButton, legendOpen && styles.mapButtonActive]}
                onPress={() => setLegendOpen((open) => !open)}
                accessibilityRole="button"
                accessibilityState={{ expanded: legendOpen }}
                accessibilityLabel="Map legend"
              >
                <Ionicons name="list" size={22} color={legendOpen ? colors.white : colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.mapButton, baseMap === 'satellite' && styles.mapButtonActive]}
                onPress={toggleBaseMap}
                accessibilityRole="button"
                accessibilityLabel={
                  baseMap === 'terrain' ? 'Switch to satellite map' : 'Switch to snow terrain map'
                }
              >
                <Ionicons
                  name="layers"
                  size={22}
                  color={baseMap === 'satellite' ? colors.white : colors.primary}
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.mapButton}
                onPress={goToMyLocation}
                accessibilityRole="button"
                accessibilityState={{ busy: locating }}
                accessibilityLabel="Show my location"
              >
                {locating ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Ionicons name="locate" size={24} color={colors.primary} />
                )}
              </TouchableOpacity>
            </View>
            </View>

            {/* Kun ét kort ad gangen. Vælger man noget, mens en rute er i gang,
                viser kortet det valgte; ruten er stadig tegnet på kortet, og
                rutekortet kommer tilbage, når det valgte lukkes. Før stod de
                to kort oven på hinanden og dækkede det meste af kortet. */}
            {renderSelectedCard()}

            {activeRoute && !selected && (
              <MapCard
                icon="navigate"
                iconColor={colors.route}
                accent={colors.route}
                title={`To ${activeRoute.destination.name}`}
                subtitle={
                  progress.arrived
                    ? `From ${activeRoute.startLabel}`
                    : progress.onRoute && progress.index > 0
                      ? `About ${formatDuration(progress.remainingSeconds)} left · step ${progress.index + 1} of ${activeRoute.steps.length}`
                      : `${formatDuration(activeRoute.totalSeconds)} · ${formatDistance(activeRoute.totalMeters)} · ${
                          activeRoute.hardest
                            ? `hardest piste: ${shortDifficulty(activeRoute.hardest, resort.convention)}`
                            : `from ${activeRoute.startLabel}`
                        }`
                }
                onClose={endRoute}
                closeLabel="End route"
                body={
                  <>
                    <RouteNextSteps route={activeRoute} progress={progress} convention={resort.convention} />
                    {levelOpen ? (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                        style={styles.mapCardLevels}
                      >
                        {skillLevels.map((level) => {
                          const on = activeRoute.skill === level.id;
                          return (
                            <TouchableOpacity
                              key={level.id}
                              style={[styles.chip, styles.chipOnCard, styles.mapCardLevel, on && styles.chipActive]}
                              onPress={() => changeRouteLevel(level.id)}
                              accessibilityRole="button"
                              accessibilityState={{ selected: on }}
                            >
                              {level.id === 'none' ? (
                                <Ionicons name="walk" size={16} color={on ? colors.white : colors.textDark} />
                              ) : (
                                <View
                                  style={[
                                    styles.skillDot,
                                    {
                                      backgroundColor: skillColor(level.id, resort.convention),
                                      borderColor: on ? colors.white : 'transparent',
                                    },
                                  ]}
                                />
                              )}
                              <Text style={[styles.chipText, on && styles.chipTextActive]}>
                                {skillLabel(level.id, resort.convention)}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    ) : null}
                  </>
                }
              >
                {/* "Start" zoomer ind og følger brugeren; mens kortet følger,
                    fører samme plads tilbage til hele ruten. */}
                {nav === 'off' ? (
                  <CardButton primary icon="navigate" label="Start" onPress={startNav} />
                ) : (
                  <CardButton primary icon="map-outline" label="Overview" onPress={showWholeRoute} />
                )}
                <CardButton
                  icon="list"
                  label="Steps"
                  onPress={() =>
                    navigation.navigate('Route', {
                      destination: activeRoute.destination,
                      start: activeRoute.start,
                      level: activeRoute.skill,
                    })
                  }
                />
                {/* Niveauet, ruten er regnet for. Et tryk viser de andre. */}
                <TouchableOpacity
                  style={[styles.mapCardButton, styles.mapCardButtonLast]}
                  onPress={() => setLevelOpen((open) => !open)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: levelOpen }}
                  accessibilityLabel={`Hardest piste allowed: ${skillLabel(activeRoute.skill, resort.convention)}. Change`}
                >
                  {activeRoute.skill === 'none' ? (
                    <Ionicons name="walk" size={16} color={colors.primary} />
                  ) : (
                    <View
                      style={[
                        styles.skillDot,
                        { backgroundColor: skillColor(activeRoute.skill, resort.convention), borderColor: 'transparent' },
                      ]}
                    />
                  )}
                  <Text style={[styles.mapCardButtonText, { marginLeft: 6 }]} maxFontSizeMultiplier={1.3}>
                    {skillLabel(activeRoute.skill, resort.convention)}
                  </Text>
                  <Ionicons
                    name={levelOpen ? 'chevron-down' : 'chevron-up'}
                    size={16}
                    color={colors.primary}
                    style={{ marginLeft: 4 }}
                  />
                </TouchableOpacity>
              </MapCard>
            )}
          </View>
        ) : null}
      </View>

      {/* Kildeangivelse er et krav fra OpenStreetMap (ODbL), EOX og swisstopo.
          Den står under kortet, så info-kort og knapper aldrig dækker den;
          et tryk viser de fulde tekster og links. */}
      <TouchableOpacity
        onPress={showMapSources}
        accessibilityRole="link"
        accessibilityLabel="Show map sources"
        hitSlop={{ top: 8, bottom: 8 }}
      >
        <Text style={styles.mapAttribution} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>
          © OpenStreetMap · OpenSkiMap · Terrain © EOX · ©swisstopo · sources
        </Text>
      </TouchableOpacity>
    </View>
  );
}
