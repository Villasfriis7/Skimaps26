import { downhillLine, pisteArrows } from '../utils/pisteArrows';
import { bearingDegrees, distanceMeters } from '../utils/geo';
import { verbier } from '../data/resorts/verbier';
import { buildModel } from '../utils/resortModel';

// Pile på pisterne (utils/pisteArrows.js): hvilken vej går pisten?

const at = (latitude, longitude) => ({ latitude, longitude });
// 1.100 m lige mod syd.
const south = { id: 'south', name: 'South', difficulty: 'easy', coordinates: [at(46.01, 7), at(46.005, 7), at(46.0, 7)] };
const view = { latitude: 46.005, longitude: 7, latitudeDelta: 0.02, longitudeDelta: 0.02 };
const options = { spacingMeters: 300, sizeMeters: 15 };

describe('downhillLine - pistens punkter i køreretningen', () => {
  test('uden højder bruges tegneretningen', () => {
    expect(downhillLine(south, {})).toBe(south.coordinates);
  });

  test('en pist tegnet nedefra vendes', () => {
    expect(downhillLine(south, { south: [1500, 1800] })[0]).toEqual(at(46.0, 7));
  });

  test('en flad pist har ingen retning', () => {
    expect(downhillLine(south, { south: [1800, 1795] })).toBeNull();
  });

  test('off-piste, skiture og kælkebaner får ingen pile', () => {
    expect(downhillLine({ ...south, difficulty: 'freeride' }, {})).toBeNull();
    expect(downhillLine({ ...south, type: 'skitour' }, {})).toBeNull();
    expect(downhillLine({ ...south, type: 'sled' }, {})).toBeNull();
    expect(downhillLine({ ...south, coordinates: [at(46, 7)] }, {})).toBeNull();
  });
});

describe('pisteArrows', () => {
  test('pilene ligger på pisten med fast afstand og peger i køreretningen', () => {
    const arrows = pisteArrows([south], {}, view, options);
    // 1.100 m med 300 m imellem, første pil efter 150 m: fire pile.
    expect(arrows.map((arrow) => arrow.key)).toEqual(['south-0', 'south-1', 'south-2', 'south-3']);
    for (const arrow of arrows) {
      const [left, tip, right] = arrow.coordinates;
      expect(tip.longitude).toBeCloseTo(7, 6);
      // Benene ligger bag spidsen (mod nord, når pisten går mod syd) og er lige lange.
      expect(left.latitude).toBeGreaterThan(tip.latitude);
      expect(right.latitude).toBeGreaterThan(tip.latitude);
      expect(distanceMeters(left, tip)).toBeCloseTo(15, 0);
      expect(distanceMeters(right, tip)).toBeCloseTo(15, 0);
      // ... på hver sin side af pisten.
      expect(Math.sign(left.longitude - 7)).toBe(-Math.sign(right.longitude - 7));
    }
    expect(distanceMeters(arrows[0].coordinates[1], arrows[1].coordinates[1])).toBeCloseTo(300, 0);
  });

  test('en pist tegnet nedefra får pile den anden vej', () => {
    const [arrow] = pisteArrows([south], { south: [1500, 1800] }, view, options);
    const [left, tip] = arrow.coordinates;
    expect(left.latitude).toBeLessThan(tip.latitude);
  });

  test('kun pile i udsnittet, og pilene ligger fast, når kortet flyttes', () => {
    const all = pisteArrows([south], {}, view, options);
    const upper = pisteArrows([south], {}, { ...view, latitude: 46.0095, latitudeDelta: 0.004 }, options);
    expect(upper.length).toBeGreaterThan(0);
    expect(upper.length).toBeLessThan(all.length);
    for (const arrow of upper) expect(all.find((other) => other.key === arrow.key)).toEqual(arrow);
    expect(pisteArrows([south], {}, { ...view, latitude: 47 }, options)).toEqual([]);
  });

  test('en kort pist får én pil på midten - en meget kort får ingen', () => {
    const short = { ...south, id: 'short', coordinates: [at(46.002, 7), at(46.0, 7)] }; // 220 m
    const arrows = pisteArrows([short], {}, view, options);
    expect(arrows).toHaveLength(1);
    expect(arrows[0].coordinates[1].latitude).toBeCloseTo(46.001, 4);
    const stub = { ...south, id: 'stub', coordinates: [at(46.0005, 7), at(46.0, 7)] }; // 55 m
    expect(pisteArrows([stub], {}, view, options)).toEqual([]);
  });

  test('flade pister og et loft over antallet', () => {
    expect(pisteArrows([south], { south: [1800, 1799] }, view, options)).toEqual([]);
    expect(pisteArrows([south], {}, view, { ...options, limit: 2 })).toHaveLength(2);
    expect(pisteArrows([south], {}, view, { spacingMeters: 0, sizeMeters: 15 })).toEqual([]);
  });

  test('i Verbier peger pilene nedad: spidsen ligger lavere på pisten end benene', () => {
    const model = buildModel(verbier);
    const around = { latitude: 46.0905, longitude: 7.2505, latitudeDelta: 0.02, longitudeDelta: 0.02 };
    const arrows = pisteArrows(model.pistes, model.elevations, around, { spacingMeters: 250, sizeMeters: 12 });
    expect(arrows.length).toBeGreaterThan(10);
    for (const arrow of arrows) {
      const [left, tip, right] = arrow.coordinates;
      // Vinklen mellem de to ben er spids (ca. 76 grader).
      const spread = Math.abs(bearingDegrees(tip, left) - bearingDegrees(tip, right));
      expect(Math.min(spread, 360 - spread)).toBeCloseTo(76, 0);
    }
  });
});
