// ==================================================================
// Scale engine — reusable interval math for the MIDI Chessboard DAW.
//
// Every scale is defined once, as a list of semitone intervals from
// the root. A scale in any key is the interval list transposed by the
// root's pitch class. There are no per-key lookup tables: the board
// mapping derives every pitch from (root, intervals, degree index).
//
// Board mapping (generalized from the original manifest):
//   scaleIndex = (7 - toR) * 2 + floor(toC / 2)        // 0..17
//   degree     = scaleIndex mod L                       // L = scale length
//   octave     = floor(scaleIndex / L)
//   midi       = BASE_MIDI + rootPc + intervals[degree] + 12 * octave
//   freq       = 440 * 2^((midi - 69) / 12)
//
// With root C and the minor pentatonic interval set this reproduces
// the manifest's original C_MINOR_SCALE frequency table exactly: the
// original table encodes the C minor pentatonic pitch classes
// (C, Eb, F, G, Bb), as its own note-name logic confirms.
// ==================================================================

export type ScaleId =
  | 'naturalMinor'
  | 'major'
  | 'harmonicMinor'
  | 'melodicMinor'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'majorPentatonic'
  | 'minorPentatonic'
  | 'blues'
  | 'wholeTone'
  | 'chromatic';

export interface ScaleDef {
  id: ScaleId;
  name: string;
  /** Semitone offsets from the root, ascending, within one octave. */
  intervals: number[];
}

export const SCALES: Record<ScaleId, ScaleDef> = {
  naturalMinor:    { id: 'naturalMinor',    name: 'Natural Minor',    intervals: [0, 2, 3, 5, 7, 8, 10] },
  major:           { id: 'major',           name: 'Major',            intervals: [0, 2, 4, 5, 7, 9, 11] },
  harmonicMinor:   { id: 'harmonicMinor',   name: 'Harmonic Minor',   intervals: [0, 2, 3, 5, 7, 8, 11] },
  melodicMinor:    { id: 'melodicMinor',    name: 'Melodic Minor',    intervals: [0, 2, 3, 5, 7, 9, 11] },
  dorian:          { id: 'dorian',          name: 'Dorian',           intervals: [0, 2, 3, 5, 7, 9, 10] },
  phrygian:        { id: 'phrygian',        name: 'Phrygian',         intervals: [0, 1, 3, 5, 7, 8, 10] },
  lydian:          { id: 'lydian',          name: 'Lydian',           intervals: [0, 2, 4, 6, 7, 9, 11] },
  mixolydian:      { id: 'mixolydian',      name: 'Mixolydian',       intervals: [0, 2, 4, 5, 7, 9, 10] },
  majorPentatonic: { id: 'majorPentatonic', name: 'Major Pentatonic', intervals: [0, 2, 4, 7, 9] },
  minorPentatonic: { id: 'minorPentatonic', name: 'Minor Pentatonic', intervals: [0, 3, 5, 7, 10] },
  blues:           { id: 'blues',           name: 'Blues',            intervals: [0, 3, 5, 6, 7, 10] },
  wholeTone:       { id: 'wholeTone',       name: 'Whole Tone',       intervals: [0, 2, 4, 6, 8, 10] },
  chromatic:       { id: 'chromatic',       name: 'Chromatic',        intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};

export const SCALE_IDS = Object.keys(SCALES) as ScaleId[];

/** The twelve root keys, named with flats (matching the original's Eb/Bb usage). */
export const ROOT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export type RootName = (typeof ROOT_NAMES)[number];

/** Pitch-class names used for note labels, flat spellings. */
const PC_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/** MIDI number of the root in the base octave: C2 = 36, the original's base. */
const BASE_MIDI = 36;

export function rootPcFromName(name: string): number {
  const idx = (ROOT_NAMES as readonly string[]).indexOf(name);
  if (idx === -1) throw new Error(`Unknown root key: ${name}`);
  return idx;
}

/** The board's scale index for a destination square. Range 0..17. */
export function squareScaleIndex(toR: number, toC: number): number {
  return (7 - toR) * 2 + Math.floor(toC / 2);
}

/** Stereo pan for a destination square, exactly as the original: file a pans left, file h pans right. */
export function squarePan(toC: number): number {
  return (toC - 3.5) / 4.5;
}

export interface MappedNote {
  noteName: string;
  freq: number;
  pan: number;
  midi: number;
  pitchClass: number;
  scaleIndex: number;
}

/**
 * Map a destination square to a note in the given key and scale.
 * All pitch content derives from the scale's interval list transposed
 * to the root — there is no per-key or per-scale frequency table.
 */
export function noteForSquare(toR: number, toC: number, rootName: string, scaleId: ScaleId): MappedNote {
  const scale = SCALES[scaleId];
  const rootPc = rootPcFromName(rootName);
  const scaleIndex = squareScaleIndex(toR, toC);
  const L = scale.intervals.length;
  const degree = scaleIndex % L;
  const octave = Math.floor(scaleIndex / L);
  const midi = BASE_MIDI + rootPc + scale.intervals[degree] + 12 * octave;
  const freq = 440 * Math.pow(2, (midi - 69) / 12);
  const pitchClass = ((midi % 12) + 12) % 12;
  const noteName = PC_NAMES[pitchClass] + (Math.floor(midi / 12) - 1);
  return { noteName, freq, pan: squarePan(toC), midi, pitchClass, scaleIndex };
}

/** The set of pitch classes a scale produces in a given key. */
export function scalePitchClasses(rootName: string, scaleId: ScaleId): Set<number> {
  const rootPc = rootPcFromName(rootName);
  return new Set(SCALES[scaleId].intervals.map((i) => (rootPc + i) % 12));
}
