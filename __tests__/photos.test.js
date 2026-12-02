import fs from 'fs';
import path from 'path';
import { placePhoto, placePhotoCredit, friendPhoto } from '../utils/photos';
import { buildModel } from '../utils/resortModel';
import { bundledResorts } from '../data/resorts';
import { verbier } from '../data/resorts/verbier';
import { categoryMeta } from '../data/categoryMeta';
import { placeCategory } from '../utils/places';
import credits from '../assets/photos/credits.json';

// EKSEMPELBILLEDER (utils/photos.js)
//
// Billederne viser ikke stederne selv, men hvert sted skal have ét - det
// samme hver gang - og hvert billede skal kunne krediteres.

const photoDir = path.join(__dirname, '..', 'assets', 'photos', 'places');
const files = fs.readdirSync(photoDir).filter((name) => name.endsWith('.jpg'));

describe('billeder af steder', () => {
  const model = buildModel(verbier);

  test('alle steder i Verbier har et billede, og det er det samme hver gang', () => {
    for (const place of model.allPlaces) {
      const photo = placePhoto(place, model);
      expect(photo).toBeTruthy();
      expect(placePhoto(place, model)).toBe(photo);
    }
  });

  test('hver kategori har sine egne billeder', () => {
    for (const category of Object.keys(categoryMeta)) {
      const place = model.allPlaces.find((item) => placeCategory(item) === category);
      expect(placePhotoCredit(place, model)).toBeTruthy();
    }
  });

  test('de udvalgte steder på Explore får hvert sit billede', () => {
    const photos = model.featured.map((place) => placePhoto(place, model));
    expect(new Set(photos).size).toBe(model.featured.length);
  });

  test('en kategori uden billeder giver null i stedet for at fejle', () => {
    expect(placePhoto({ id: 'x', category: 'museum' }, model)).toBeNull();
    expect(placePhotoCredit({ id: 'x', category: 'museum' }, model)).toBeNull();
  });

  test.each(bundledResorts.map((item) => [item.name, item]))(
    '%s: alle steder har et billede, og forsidens kort ligner ikke hinanden',
    (name, item) => {
      const other = buildModel(item.load());
      for (const place of other.allPlaces) expect(placePhoto(place, other)).toBeTruthy();
      const cards = other.featured.map((place) => placePhoto(place, other));
      expect(new Set(cards).size).toBe(cards.length);
    }
  );
});

describe('kreditering (assets/photos/credits.json)', () => {
  test('hver billedfil har fotograf, licens og link - og omvendt', () => {
    expect(Object.keys(credits).sort()).toEqual([...files].sort());
    for (const file of files) {
      expect(credits[file].author).toBeTruthy();
      expect(credits[file].license).toMatch(/^(CC0|CC BY|Public domain)/);
      expect(credits[file].url).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
    }
  });

  test('CREDITS.md nævner hvert billede', () => {
    const text = fs.readFileSync(path.join(photoDir, '..', 'CREDITS.md'), 'utf8');
    for (const file of files) expect(text).toContain(file);
  });
});

describe('profilbilleder', () => {
  test('de fire eksempel-venner har et billede i alle områder', () => {
    for (const item of bundledResorts) {
      const model = buildModel(item.load());
      for (const friend of model.friends) expect(friendPhoto(friend)).toBeTruthy();
    }
  });

  test('en ukendt ven får intet billede (så vises forbogstavet)', () => {
    expect(friendPhoto({ id: 'ny' })).toBeNull();
  });
});
