import { turnBetween } from '../utils/useFacing';

// Kompasset melder mange gange i sekundet; keglen flyttes kun, når retningen
// har ændret sig nok. Vinklen måles den korte vej rundt.
describe('turnBetween - mindste vinkel mellem to retninger', () => {
  test('almindelige forskelle', () => {
    expect(turnBetween(10, 40)).toBe(30);
    expect(turnBetween(40, 10)).toBe(30);
    expect(turnBetween(90, 90)).toBe(0);
  });

  test('den korte vej hen over nord', () => {
    expect(turnBetween(359, 1)).toBe(2);
    expect(turnBetween(1, 359)).toBe(2);
    expect(turnBetween(0, 180)).toBe(180);
    expect(turnBetween(350, 170)).toBe(180);
  });
});
