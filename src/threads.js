// Each returning note follows an arc between the same two points. The
// innermost arcs represent notes written on the first day of the month.
export const ROWS = 256; // Samples of the text's outline, down the stage.
export const BANDS = 32; // Room for 31 days, then the line itself.
export const LINE = BANDS - 1;
export const FAN_START = .5; // Angle of the first day, in radians from the line.

/** The same sequence every time, so a note keeps its place in the drawing. */
export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

/** One row per note: place in the fan, two variations in appearance, band. */
export function layOut({ days, out }) {
  const next = random(7);
  const taut = [], returned = [], gone = [];
  // A uniform sweep squeezes the first few days into a pixel each where
  // the arcs bend around the text. Give the inner bands more angle.
  function add(rows, place, band) {
    rows.push(Math.sqrt(place), next(), next(), band);
  }
  for (const { day, bothHelpful, laterChange } of days) {
    for (let i = 0; i < laterChange; i++) {
      // Leave a gap between days, so the bands can be counted.
      add(returned, (day - 1 + .12 + .76 * next()) / days.length, day - 1);
    }
    for (let i = laterChange; i < bothHelpful; i++) add(taut, (day - 1 + next()) / days.length, LINE);
  }
  for (let i = 0; i < out; i++) add(gone, next(), LINE);
  return [taut, returned, gone].map(rows => new Float32Array(rows));
}

/** Invert the spacing in layOut. Return a zero-based day or -1 outside the fan. */
export function bandAt(phi, fan, count) {
  const place = (phi - FAN_START) / (fan - FAN_START);
  return place >= 0 && place < 1 ? Math.floor(place * place * count) : -1;
}

/** Interpolate the same outline for painting and pointer hit testing. */
export function edgeAt(outline, fraction) {
  const last = outline.length - 1;
  const row = Math.max(0, Math.min(last, fraction * last));
  const i = Math.min(last - 1, Math.floor(row));
  return outline[i] + (row - i) * (outline[i + 1] - outline[i]);
}

/** Undo the bend around the words, then take the angle the poles subtend. */
export function angle({ x, first, last }, px, py, c) {
  const dx = px - x;
  if (dx <= c) return 0;
  const away = dx < 2 * c ? 2 * Math.sqrt(c * (dx - c)) : dx;
  return Math.PI - Math.abs(Math.atan2(last - py, away) - Math.atan2(first - py, away));
}
