import { useEffect, useRef, useState } from 'react';
import { Animated } from 'react-native';
import * as Location from 'expo-location';

// HVILKEN VEJ KIGGER BRUGEREN?
//
// Kortets blå prik har en kegle, der viser, hvilken vej telefonen peger -
// som i Google Maps. Retningen kommer fra telefonens kompas.
//
//   active:   lyt kun, mens kortet er fremme (kompasset bruger strøm)
//   retryKey: skifter den (fx når brugeren giver lokationstilladelse),
//             prøves der igen - iOS giver kun kompasretning med tilladelse
//   fallback: retning i grader, der bruges, indtil kompasset svarer - eller
//             null. Demo-placeringen kigger ned ad pisten.
//
// Returnerer { value, latest, shown }:
//   value:  Animated.Value med retningen i grader (0 = nord). Kompasset melder
//           mange gange i sekundet, så retningen ligger ikke i React-state:
//           den, der tegner keglen, lytter selv med value.addListener().
//   latest: ref med den seneste retning (til første tegning)
//   shown:  er der en retning at vise?
const MIN_CHANGE_DEGREES = 3;

// Mindste vinkel mellem to retninger (0-180).
export function turnBetween(a, b) {
  const difference = Math.abs(a - b) % 360;
  return difference > 180 ? 360 - difference : difference;
}

export function useFacing({ active, retryKey, fallback = null }) {
  const value = useRef(new Animated.Value(fallback ?? 0)).current;
  const latest = useRef(fallback ?? 0);
  const [compass, setCompass] = useState(false);

  // Uden kompas følger keglen reserve-retningen.
  useEffect(() => {
    if (compass || fallback === null) return;
    latest.current = fallback;
    value.setValue(fallback);
  }, [compass, fallback, value]);

  useEffect(() => {
    if (!active) return undefined;
    let subscription = null;
    let cancelled = false;
    let last = null;
    Location.watchHeadingAsync((heading) => {
      // trueHeading er -1, når telefonen ikke kender geografisk nord endnu.
      const degrees = heading.trueHeading >= 0 ? heading.trueHeading : heading.magHeading;
      if (!(degrees >= 0)) return;
      if (last !== null && turnBetween(degrees, last) < MIN_CHANGE_DEGREES) return;
      last = degrees;
      latest.current = degrees;
      value.setValue(degrees);
      setCompass(true);
    })
      .then((sub) => {
        if (cancelled) sub.remove();
        else subscription = sub;
      })
      // Ingen tilladelse eller intet kompas (fx en simulator): så bruges reserven.
      .catch(() => {});
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [active, retryKey, value]);

  return { value, latest, shown: compass || fallback !== null };
}
