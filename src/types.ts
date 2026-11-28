import type { ScaleId } from './scales';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PieceColor = 'w' | 'b';

export interface Piece {
  type: PieceType;
  color: PieceColor;
  id: string;
}

export type BoardState = (Piece | null)[][];
export type GameMode = 'zero' | 'single' | 'two';

export interface MoveLog {
  id: string;
  from: [number, number];
  to: [number, number];
  piece: Piece;
  captured: Piece | null;
  isCheck?: boolean;
  isCheckmate?: boolean;
  noteName: string;
  pan: number;
  freq: number;
  timestamp: number;
}

export interface SynthParams {
  bpm: number;
  masterVolume: number;
  distortion: number;
  reverbMix: number;
  /** Root key name, e.g. 'C', 'Eb', 'Gb'. Wired through the scale engine in scales.ts. */
  scaleKey: string;
  /** Scale / mode id from the scale engine. Default 'minorPentatonic' reproduces the original manifest mapping. */
  scaleId: ScaleId;
  instrumentEnables: Record<PieceType, boolean>;
}
