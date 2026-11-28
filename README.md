# MIDI Chessboard DAW — Checkmate in C Minor

**Live demo:** https://frozen-in-flames.github.io/midi-chessboard-daw/

A procedural chess DAW designed by **Aries Drake Hilton (Frozen In Flames)**. A chess
engine plays a game on an 8×8 board; every move is rendered as music at the moment it
is made. The destination square of a move determines its pitch and stereo position,
the moving piece determines its instrument, and a capture adds a percussive layer.
A game is therefore also a composition: the score is the move list, and the move list
is the score.

The original build fixed the board's pitch ladder to a single hardcoded frequency
table. This edition replaces that table with a reusable **scale engine**: pitch is
derived by interval mathematics from a root note, so the board performs in **any of
12 root keys × 13 scales**. The original sound remains available unchanged — it is
the default selection (see “The original mapping” below).

---

## How chess maps to music

### Square → pitch

A move's destination square `(toR, toC)` (row 0 = rank 8, column 0 = file a) selects
a scale degree:

```
scaleIndex = (7 − toR) × 2 + ⌊toC / 2⌋          // 0..17 across the board
degree     = scaleIndex mod L                    // L = number of notes in the scale
octave     = ⌊scaleIndex / L⌋
midi       = 36 + root + intervals[degree] + 12 × octave
frequency  = 440 × 2^((midi − 69) / 12)
```

Rank is the dominant term: a move landing on rank 8 sits two ladder steps above the
same file on rank 7, and the ladder climbs from White's home rank toward Black's.
File contributes in pairs (a/b, c/d, e/f, g/h share a step), which keeps adjacent
files consonant rather than chromatic. Because the degree cycles modulo the scale
length, the ladder wraps into the next octave exactly the way the original table did.

### Square → stereo pan

```
pan = (toC − 3.5) / 4.5        // −0.78 (file a) … +0.78 (file h)
```

The board is the stereo field: moves on the queenside sound left, moves on the
kingside sound right.

### Piece → instrument

Each piece type is a fixed synthesized voice (Web Audio API, no samples):

| Piece  | Voice        | Design |
|--------|--------------|--------|
| Pawn   | 808 kick     | Sine pitch-drop from 2.5× to 0.5× the note frequency; longer, louder on capture |
| Knight | Hat          | High-passed noise burst (8 kHz, 5 kHz on capture) |
| Bishop | Supersaw     | Three detuned saws (×0.995 / ×1 / ×1.006) through a falling low-pass |
| Rook   | Brass stab   | Saw chord at ratios 1.0 / 1.1892 / 1.4983 through a falling low-pass |
| Queen  | Lead         | Triangle glide from 0.5× to 1× the note with 6 Hz vibrato |
| King   | Impact       | Sub drop 180 Hz → 35 Hz plus a sine chime at 2× the note |

Any capture, by any piece, additionally triggers a snare hit (triangle drop
220 Hz → 60 Hz). A pawn that reaches the last rank promotes to a queen and sounds
as a pawn for the promoting move, as a queen thereafter. Each voice can be muted
independently from the Instruments panel.

### The note log

Every move appends a record — origin, destination, piece, captured piece, note name,
frequency, pan, timestamp — rendered in the Move Log panel. The log is the piece of
music the game produced, in inspectable form.

---

## The scale engine

`src/scales.ts` defines each scale once, as semitone intervals from the root. A key
is a transposition of those intervals; there are no per-key frequency tables.

| Scale | Intervals (semitones) |
|-------|-----------------------|
| Natural Minor | 0 2 3 5 7 8 10 |
| Major | 0 2 4 5 7 9 11 |
| Harmonic Minor | 0 2 3 5 7 8 11 |
| Melodic Minor | 0 2 3 5 7 9 11 |
| Dorian | 0 2 3 5 7 9 10 |
| Phrygian | 0 1 3 5 7 8 10 |
| Lydian | 0 2 4 6 7 9 11 |
| Mixolydian | 0 2 4 5 7 9 10 |
| Major Pentatonic | 0 2 4 7 9 |
| Minor Pentatonic | 0 3 5 7 10 |
| Blues | 0 3 5 6 7 10 |
| Whole Tone | 0 2 4 6 8 10 |
| Chromatic | 0 1 2 3 4 5 6 7 8 9 10 11 |

Roots: **C, Db, D, Eb, E, F, Gb, G, Ab, A, Bb, B** — 12 × 13 = **156 key/scale
combinations**, all selectable live from the Synth panel; changing key or scale
retunes every subsequent move without restarting the game.

### The original mapping

The manifest's hardcoded table is named `C_MINOR_SCALE`, but its frequencies
(65.41, 77.78, 87.31, 98.00, 116.54, …) are the pitch classes **C, Eb, F, G, Bb** —
the C *minor pentatonic* set — and its note-name logic (`['C','Eb','F','G','Bb']`,
octave = 2 + ⌊index/5⌋) confirms the five-note structure. The faithful generalization
therefore keeps **C + Minor Pentatonic as the default**: the scale engine reproduces
the original table, note names, and pan values exactly, which the test suite verifies
as a negative control (below). C Natural Minor is available as its own selection.

### Verification

`npm test` runs the scale-engine suite (161 checks):

- For every one of the 12 keys × 13 scales, the set of pitch classes the board
  mapping can produce over all 64 squares equals the scale's pitch classes
  transposed to that key.
- Negative control: with the default (C, Minor Pentatonic), the engine reproduces
  the original manifest mapping — frequency, note name, and pan — on all 64 squares.
- Discrimination control: a different key or scale provably does *not* reproduce the
  original table, so the negative control is not vacuous.

---

## Synth parameters

| Parameter | Range | Function |
|-----------|-------|----------|
| Key | 12 roots | Root note of the scale engine |
| Scale | 13 scales | Interval set of the scale engine |
| BPM | 40–240 | Tempo of engine-driven play (zero-player pace; single-player reply delay) |
| Master Volume | 0–1 | Output gain |
| Distortion | 0–1 | WaveShaper drive (k = amount × 50) applied to the full mix |
| Reverb Mix | 0–1 | Wet level of a generated-impulse convolver reverb in parallel with the dry path |
| Instrument Enables | per piece | Mutes/unmutes each piece's voice |

The master chain is: voices → stereo panner → master gain → distortion →
analyser → destination, with the reverb send tapped after the distortion stage.
The analyser feeds the spectrum visualizer under the board.

*Note on provenance:* `reverbMix` existed in the original `SynthParams` but the
original audio engine never built a reverb node. This edition completes that
designed parameter; all six voices and the distortion stage are the original
designs, unchanged.

---

## Game modes

- **Zero Player** — the engine plays both sides at the BPM tempo (Play/Pause).
  The game composes itself.
- **Single Player** — the user plays White; the engine answers as Black.
- **Two Player** — both sides move by hand on one board.

The engine's move choice is a one-ply greedy evaluation: capture value
(pawn 1, knight 3, bishop 3, rook 5, queen 9, king 100) weighted ×10, plus a
center-proximity bonus, plus a random jitter of up to 5 points.

## Chess engine scope

`SimpleChessEngine` implements piece movement as designed in the source, and its
limits are stated plainly: move generation is **pseudo-legal**. It does not detect
check (the `isCheck` field is always false), does not prohibit leaving one's own
king attacked, and omits castling and en passant. Pawn promotion is automatic to
queen. A game ends when a king is captured, or at the 120-move cap (declared a
draw). These are properties of the source design, preserved deliberately: this
project is a music instrument that plays chess, and its musical mapping — the
subject of the work — is complete.

---

## Architecture

| File | Responsibility |
|------|---------------|
| `src/types.ts` | Shared types: pieces, board, move log, synth parameters, game modes |
| `src/chessEngine.ts` | `SimpleChessEngine`: board state, movement rules, promotion, game end, AI move choice |
| `src/scales.ts` | The scale engine: interval definitions, root transposition, square→note/pan mapping |
| `src/audioEngine.ts` | `ChessAudioEngine`: Web Audio graph, the six piece voices, capture snare, distortion, reverb, analyser |
| `src/App.tsx` | UI: board, transport, synth panel, instrument toggles, move log, visualizer, AI scheduling |
| `src/main.tsx` | React entry point |
| `tests/scales.test.ts` | Scale-engine verification suite (pitch-class matrix + negative controls) |

## Tech stack

React 19, TypeScript 5, Vite 6, Vitest 3, Web Audio API. No audio samples and no
runtime dependencies beyond React: every sound is synthesized from oscillators and
filtered noise.

## Run locally

```bash
npm install
npm run dev      # development server
npm test         # scale-engine verification suite
npm run build    # production build (type-check + Vite) into dist/
npm run preview  # serve the production build
```

## License

Apache License 2.0 — see [LICENSE](LICENSE).

Designed by Aries Drake Hilton (Frozen In Flames).
