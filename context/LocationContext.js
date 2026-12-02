import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useResort } from './ResortContext';
import { distanceMeters } from '../utils/geo';

// Brugerens GPS-position, delt på tværs af appen (kortets "min position",
// afstand til venner og startpunkt i rutefindingen).
//
// Hverken iOS eller Android viser den blå prik på kortet, før appen selv har
// bedt om lokationstilladelse - det gør vi her med expo-location.
//   permission: 'undetermined' | 'granted' | 'denied'
//   location:   { latitude, longitude } eller null, hvis vi ikke kender den
//
// DEMO-PLACERING
// Appen bliver mest vist frem langt fra et skiområde, og så er der hverken en
// blå prik på kortet, "70 m from you" eller en rute "fra din position". Derfor
// kan appen stille brugeren på en pist i det valgte skiområde (punktet vælges
// i utils/resortModel.js). Den rigtige position vinder altid, når brugeren
// faktisk står i området, og demo-placeringen kan slås fra under Profile.
//   demo:               true, når `location` er demo-placeringen
//   demoHeading:        retningen ned ad pisten (grader) for demo-placeringen,
//                       ellers null - kortet bruger den, når telefonens
//                       kompas ikke kan læses (utils/useFacing.js)
//   demoLocationOn:     indstillingen (gemmes på telefonen, slået til fra start)
//   setDemoLocationOn() skifter den
const LocationContext = createContext(null);
const DEMO_KEY = 'skimaps.demoLocation';
// "I skiområdet" betyder det samme her som i resten af appen: under 30 km fra
// områdets midte.
const IN_RESORT_M = 30000;

const LOCATE_TIMEOUT_MS = 10000;
// På Android er "Balanced" kun wifi og mobilmaster - det kan være flere
// hundrede meter forkert på et bjerg. Dér beder vi om GPS.
const ACCURACY = Platform.OS === 'android' ? Location.Accuracy.High : Location.Accuracy.Balanced;

const toPoint = (position) =>
  position ? { latitude: position.coords.latitude, longitude: position.coords.longitude } : null;

export function LocationProvider({ children }) {
  const { model } = useResort();
  const [permission, setPermission] = useState('undetermined');
  // Telefonens rigtige position. Resten af appen får `location` længere nede.
  const [gps, setGps] = useState(null);
  const [demoLocationOn, setDemoState] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem(DEMO_KEY)
      .then((saved) => {
        if (saved === 'off') setDemoState(false);
      })
      .catch(() => {});
  }, []);
  const setDemoLocationOn = useCallback((on) => {
    setDemoState(on);
    AsyncStorage.setItem(DEMO_KEY, on ? 'on' : 'off').catch(() => {});
  }, []);

  // Demo-punktet for det valgte skiområde - eller null, hvis det er slået fra.
  const demoPoint = useMemo(() => {
    const point = demoLocationOn ? model.demoLocation : null;
    return point ? { latitude: point.latitude, longitude: point.longitude } : null;
  }, [demoLocationOn, model]);
  // Står brugeren selv i området, bruges den rigtige position.
  const demoApplies = useCallback(
    (real) => demoPoint !== null && !(real && distanceMeters(real, model.region) < IN_RESORT_M),
    [demoPoint, model]
  );
  const demo = demoApplies(gps);
  const location = demo ? demoPoint : gps;
  const demoHeading = demo && Number.isFinite(model.demoLocation?.heading) ? model.demoLocation.heading : null;

  // Ved opstart: spørg IKKE brugeren om noget endnu - tjek bare, om vi
  // allerede har lov fra en tidligere session, og brug i så fald sidst kendte
  // position.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (cancelled || status !== 'granted') return;
        setPermission('granted');
        const last = await Location.getLastKnownPositionAsync();
        if (!cancelled && last) setGps(toPoint(last));
      } catch {
        // Ingen lokationstjeneste (fx web) - appen virker stadig uden.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Mens appen har lov, følger vi positionen (højst hver 20. meter), så rute
  // og afstande ikke regnes fra, hvor man stod, da appen blev åbnet.
  useEffect(() => {
    if (permission !== 'granted') return undefined;
    let subscription = null;
    let cancelled = false;
    Location.watchPositionAsync(
      { accuracy: ACCURACY, distanceInterval: 20, timeInterval: 10000 },
      (position) => setGps(toPoint(position))
    )
      .then((sub) => {
        if (cancelled) sub.remove();
        else subscription = sub;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [permission]);

  // Beder om tilladelse (første gang viser systemet sin dialog) og henter en
  // frisk position. Returnerer { point, reason }:
  //   point:  positionen, eller null
  //   reason: null | 'denied' (ingen tilladelse) | 'unavailable' (ingen GPS-fix)
  // GPS'en får højst 10 sekunder; derefter bruges sidst kendte position.
  const locateGps = useCallback(async () => {
    let status;
    try {
      ({ status } = await Location.requestForegroundPermissionsAsync());
    } catch {
      return { point: null, reason: 'unavailable' };
    }
    if (status !== 'granted') {
      setPermission('denied');
      return { point: null, reason: 'denied' };
    }
    setPermission('granted');
    let position = null;
    try {
      position = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: ACCURACY }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), LOCATE_TIMEOUT_MS)),
      ]);
    } catch {
      try {
        position = await Location.getLastKnownPositionAsync();
      } catch {
        position = null;
      }
    }
    const point = toPoint(position);
    if (!point) return { point: null, reason: 'unavailable' };
    setGps(point);
    return { point, reason: null };
  }, []);

  // Det, skærmene kalder. Telefonen bliver stadig spurgt - kun sådan opdager
  // appen, at brugeren faktisk står i skiområdet - men er de et andet sted
  // (eller har sagt nej til lokation), er svaret demo-placeringen.
  const locate = useCallback(async () => {
    const shown = { point: demoPoint, reason: null, demo: true };
    // Vi ved allerede, at telefonen er et andet sted: lad ikke brugeren vente
    // på GPS'en. Positionen følges stadig i baggrunden (se ovenfor).
    if (gps && demoApplies(gps)) return shown;
    const result = await locateGps();
    return demoApplies(result.point) ? shown : result;
  }, [locateGps, demoApplies, demoPoint, gps]);

  // Kort form til de steder, der kun skal bruge positionen.
  const requestLocation = useCallback(async () => (await locate()).point, [locate]);

  const value = useMemo(
    () => ({ permission, location, requestLocation, locate, demo, demoHeading, demoLocationOn, setDemoLocationOn }),
    [permission, location, requestLocation, locate, demo, demoHeading, demoLocationOn, setDemoLocationOn]
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocation skal bruges inden i LocationProvider');
  return ctx;
}
