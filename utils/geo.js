// Små geografi-hjælpere, der bruges på tværs af kort, rutefinding og lister.

const EARTH_RADIUS_M = 6371000;
const toRad = (deg) => (deg * Math.PI) / 180;

// Afstand i meter mellem to { latitude, longitude }-punkter (haversine).
export function distanceMeters(a, b) {
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

// Samlet længde i meter af en linje (liste af punkter).
export function lineLengthMeters(coordinates) {
  let total = 0;
  for (let i = 1; i < coordinates.length; i++) {
    total += distanceMeters(coordinates[i - 1], coordinates[i]);
  }
  return total;
}

// "350 m" / "1.2 km" / "1,240 km"
export function formatDistance(meters) {
  if (meters < 950) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  if (meters < 100000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters / 1000).toLocaleString('en-US')} km`;
}

// "8 min" / "1 h 25 min"
export function formatDuration(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${Math.floor(minutes / 60)} h`;
}

// Et kortudsnit, der lige netop rummer alle punkterne (plus lidt luft).
export function regionForCoordinates(coordinates, padding = 1.4) {
  const lats = coordinates.map((c) => c.latitude);
  const lons = coordinates.map((c) => c.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLon + maxLon) / 2,
    latitudeDelta: Math.max(0.006, (maxLat - minLat) * padding),
    longitudeDelta: Math.max(0.006, (maxLon - minLon) * padding),
  };
}

// DREJET KORT
//
// Når kortet er drejet, melder det ikke det udsnit, man ser, men den kasse
// (nord op), der rummer det - og den er større, jo mere kortet er drejet.
// Appen måler zoom på udsnittets højde, så uden hjælp ville stregtykkelser og
// klynger skifte, bare fordi man drejer kortet.
//
// uprightRegion() regner tilbage til det udsnit, kortet ville vise med nord
// op i samme zoom. `heading` er kortets drejning i grader, `aspect` skærmens
// højde/bredde for kortet (målt i grader nord-syd pr. grad øst-vest ved
// ækvator - se regionAspect).
export function uprightRegion(region, heading, aspect) {
  const turn = (((heading || 0) % 360) + 360) % 360;
  // Under en halv grad: kortet står (praktisk talt) med nord op.
  if (turn < 0.5 || turn > 359.5 || !(aspect > 0)) return region;
  const radians = (turn * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const shrink = Math.cos(toRad(region.latitude)) || 1;
  // Kassens bredde og højde i samme enhed (grader nord-syd).
  const boxWidth = region.longitudeDelta * shrink;
  const boxHeight = region.latitudeDelta;
  // Kassen om et drejet rektangel b x h er (b*cos + h*sin) x (b*sin + h*cos).
  // Med h = aspect * b kan b findes fra både bredden og højden; gennemsnittet
  // af de to er mindst følsomt over for afrunding.
  const width = (boxWidth / (cos + aspect * sin) + boxHeight / (sin + aspect * cos)) / 2;
  return {
    latitude: region.latitude,
    longitude: region.longitude,
    latitudeDelta: width * aspect,
    longitudeDelta: width / shrink,
  };
}

// Kortets højde/bredde, målt på et udsnit med nord op.
export function regionAspect(region) {
  const shrink = Math.cos(toRad(region.latitude)) || 1;
  return region.latitudeDelta / (region.longitudeDelta * shrink);
}

// Kompasretningen fra et punkt til et andet i grader (0 = nord, 90 = øst).
export function bearingDegrees(from, to) {
  const lat1 = toRad(from.latitude);
  const lat2 = toRad(to.latitude);
  const dLon = toRad(to.longitude - from.longitude);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
