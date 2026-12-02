import { pisteKind } from './pistes';
import { distanceMeters, bearingDegrees } from './geo';

// PILE PÅ PISTERNE
//
// På kortet kan man ikke se, hvilken vej en pist går - op eller ned.
// Zoomet ind får hver pist derfor små pile i køreretningen (nedad), tegnet
// som en vinkel ">" inde i selve stregen.
//
// Retningen: OpenStreetMap tegner pister i køreretningen. Højderne
// (start, slut) retter det, hvis en pist er tegnet nedefra, og en flad pist
// (under 10 m fald), der kan køres begge veje, får ingen pile - samme regel
// som rutefindingen bruger (utils/routing.js).
const CLEAR_DROP_M = 10;
const METERS_PER_DEGREE = 111320;

// Pistens punkter i køreretningen - eller null, hvis den ikke har en.
export function downhillLine(piste, elevations = {}) {
  if (pisteKind(piste) !== 'downhill' || piste.difficulty === 'freeride') return null;
  if (!piste.coordinates || piste.coordinates.length < 2) return null;
  const [start, end] = elevations[piste.id] || [];
  if (start === undefined || end === undefined) return piste.coordinates;
  if (start - end >= CLEAR_DROP_M) return piste.coordinates;
  if (end - start >= CLEAR_DROP_M) return [...piste.coordinates].reverse();
  return null;
}

// Et punkt `meters` væk fra `from` i kompasretningen `bearing`.
function offset(from, bearing, meters) {
  const radians = (bearing * Math.PI) / 180;
  const shrink = Math.cos((from.latitude * Math.PI) / 180) || 1;
  return {
    latitude: from.latitude + (meters * Math.cos(radians)) / METERS_PER_DEGREE,
    longitude: from.longitude + (meters * Math.sin(radians)) / (METERS_PER_DEGREE * shrink),
  };
}

const inside = (point, view, pad) =>
  Math.abs(point.latitude - view.latitude) <= view.latitudeDelta * (0.5 + pad) &&
  Math.abs(point.longitude - view.longitude) <= view.longitudeDelta * (0.5 + pad);

// Pilene for de pister, der ses i udsnittet `view`.
//   spacingMeters: afstanden mellem pilene langs pisten
//   sizeMeters:    længden af pilens to ben
// Returnerer [{ key, coordinates: [ben, spids, ben] }]. Pilene ligger fast
// langs pisten (regnet fra dens start), så de ikke flytter sig, når kortet
// panoreres - kun når afstanden mellem dem ændres ved zoom.
export function pisteArrows(pistes, elevations, view, { spacingMeters, sizeMeters, limit = 250 }) {
  const arrows = [];
  if (!(spacingMeters > 0 && sizeMeters > 0)) return arrows;
  for (const piste of pistes) {
    const line = downhillLine(piste, elevations);
    if (!line || !line.some((point) => inside(point, view, 0.15))) continue;

    let length = 0;
    for (let i = 1; i < line.length; i++) length += distanceMeters(line[i - 1], line[i]);
    // En kort pist får én pil på midten - eller ingen, hvis pilen ville fylde
    // det meste af den.
    if (length < sizeMeters * 5) continue;
    const gap = length < spacingMeters ? length : spacingMeters;

    let next = gap / 2;
    let walked = 0;
    let count = 0;
    for (let i = 1; i < line.length && arrows.length < limit; i++) {
      const from = line[i - 1];
      const to = line[i];
      const segment = distanceMeters(from, to);
      if (segment < 0.5) continue;
      const bearing = bearingDegrees(from, to);
      while (next <= walked + segment && arrows.length < limit) {
        const share = (next - walked) / segment;
        const tip = {
          latitude: from.latitude + (to.latitude - from.latitude) * share,
          longitude: from.longitude + (to.longitude - from.longitude) * share,
        };
        if (inside(tip, view, 0.05)) {
          arrows.push({
            key: `${piste.id}-${count}`,
            coordinates: [offset(tip, bearing + 180 - 38, sizeMeters), tip, offset(tip, bearing + 180 + 38, sizeMeters)],
          });
        }
        count += 1;
        next += gap;
      }
      walked += segment;
    }
    if (arrows.length >= limit) break;
  }
  return arrows;
}
