import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SimpleChessEngine } from './chessEngine';
import { ChessAudioEngine } from './audioEngine';
import { SCALES, SCALE_IDS, ROOT_NAMES } from './scales';
import type { GameMode, MoveLog, PieceType, SynthParams } from './types';

const GLYPHS: Record<string, string> = {
  wk: '♔', wq: '♕', wr: '♖', wb: '♗', wn: '♘', wp: '♙',
  bk: '♚', bq: '♛', br: '♜', bb: '♝', bn: '♞', bp: '♟',
};

const INSTRUMENTS: Array<{ type: PieceType; piece: string; voice: string }> = [
  { type: 'p', piece: 'Pawn', voice: '808 Kick' },
  { type: 'n', piece: 'Knight', voice: 'Hat' },
  { type: 'b', piece: 'Bishop', voice: 'Supersaw' },
  { type: 'r', piece: 'Rook', voice: 'Brass Stab' },
  { type: 'q', piece: 'Queen', voice: 'Lead' },
  { type: 'k', piece: 'King', voice: 'Impact' },
];

const DEFAULT_PARAMS: SynthParams = {
  bpm: 120,
  masterVolume: 0.7,
  distortion: 0.2,
  reverbMix: 0.3,
  scaleKey: 'C',
  scaleId: 'minorPentatonic',
  instrumentEnables: { p: true, n: true, b: true, r: true, q: true, k: true },
};

function algebraic(r: number, c: number): string {
  return 'abcdefgh'[c] + (8 - r);
}

export default function App() {
  const engineRef = useRef<SimpleChessEngine | null>(null);
  if (!engineRef.current) engineRef.current = new SimpleChessEngine();
  const audioRef = useRef<ChessAudioEngine | null>(null);
  if (!audioRef.current) audioRef.current = new ChessAudioEngine();

  const [boardVersion, setBoardVersion] = useState(0);
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [validMoves, setValidMoves] = useState<Array<[number, number]>>([]);
  const [lastMove, setLastMove] = useState<{ from: [number, number]; to: [number, number] } | null>(null);
  const [log, setLog] = useState<MoveLog[]>([]);
  const [mode, setMode] = useState<GameMode>('single');
  const [playing, setPlaying] = useState(false);
  const [params, setParams] = useState<SynthParams>(DEFAULT_PARAMS);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  const engine = engineRef.current;
  const audio = audioRef.current;
  // boardVersion exists only to re-render after engine mutations.
  void boardVersion;
  const board = engine.board;

  const status = useMemo(() => {
    if (engine.isGameOver) {
      if (engine.winner === 'draw') return 'Game over — draw at the 120-move cap.';
      return `Game over — ${engine.winner === 'w' ? 'White' : 'Black'} captured the king.`;
    }
    return `${engine.turn === 'w' ? 'White' : 'Black'} to move · move ${engine.moveCount + 1}`;
  }, [engine, boardVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const doMove = useCallback(
    (from: [number, number], to: [number, number]) => {
      const result = engine.makeMove(from[0], from[1], to[0], to[1]);
      if (!result.success || !result.piece) return false;
      const { noteName, freq, pan } = audio.getNoteAndPan(to[0], to[1], params.scaleKey, params.scaleId);
      audio.triggerMoveSound(result.piece.type, from[0], from[1], to[0], to[1], !!result.captured, params);
      const entry: MoveLog = {
        id: `${Date.now()}-${engine.moveCount}`,
        from,
        to,
        piece: result.piece,
        captured: result.captured,
        isCheck: result.isCheck,
        isCheckmate: result.isCheckmate,
        noteName,
        pan,
        freq,
        timestamp: Date.now(),
      };
      setLog((prev) => [...prev, entry]);
      setLastMove({ from, to });
      setSelected(null);
      setValidMoves([]);
      setBoardVersion((v) => v + 1);
      return true;
    },
    [engine, audio, params]
  );

  // AI driver: zero-player runs both sides while playing; single-player answers as Black.
  useEffect(() => {
    if (engine.isGameOver) return;
    const aiTurn =
      (mode === 'zero' && playing) || (mode === 'single' && engine.turn === 'b');
    if (!aiTurn) return;
    const beatMs = Math.max(220, 60000 / params.bpm);
    const t = setTimeout(() => {
      const mv = engine.getBestAIMove();
      if (mv) doMove(mv.from, mv.to);
    }, beatMs);
    return () => clearTimeout(t);
  }, [engine, mode, playing, params.bpm, boardVersion, doMove]); // eslint-disable-line react-hooks/exhaustive-deps

  // Spectrum visualizer.
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const analyser = audio.getAnalyser();
      if (canvas) {
        const ctx2d = canvas.getContext('2d');
        if (ctx2d) {
          const { width, height } = canvas;
          ctx2d.clearRect(0, 0, width, height);
          ctx2d.fillStyle = '#12100d';
          ctx2d.fillRect(0, 0, width, height);
          if (analyser) {
            const data = new Uint8Array(analyser.frequencyBinCount);
            analyser.getByteFrequencyData(data);
            const bars = 32;
            const step = Math.floor(data.length / bars);
            const bw = width / bars;
            for (let i = 0; i < bars; i++) {
              const v = data[i * step] / 255;
              ctx2d.fillStyle = `hsl(${36 + v * 18}, 85%, ${28 + v * 34}%)`;
              ctx2d.fillRect(i * bw + 1, height - v * height, bw - 2, v * height);
            }
          } else {
            ctx2d.fillStyle = '#3a352c';
            ctx2d.font = '12px system-ui';
            ctx2d.fillText('Make a move to start the audio engine', 12, height / 2);
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [audio]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [log]);

  const resetGame = () => {
    engine.reset();
    setLog([]);
    setSelected(null);
    setValidMoves([]);
    setLastMove(null);
    setBoardVersion((v) => v + 1);
  };

  const onSquareClick = (r: number, c: number) => {
    if (engine.isGameOver) return;
    if (mode === 'zero') return;
    if (mode === 'single' && engine.turn === 'b') return;
    if (selected && validMoves.some(([vr, vc]) => vr === r && vc === c)) {
      doMove(selected, [r, c]);
      return;
    }
    const piece = board[r][c];
    if (piece && piece.color === engine.turn) {
      setSelected([r, c]);
      setValidMoves(engine.getValidMoves(r, c));
    } else {
      setSelected(null);
      setValidMoves([]);
    }
  };

  const updateParam = <K extends keyof SynthParams>(key: K, value: SynthParams[K]) => {
    setParams((prev) => {
      const next = { ...prev, [key]: value };
      audio.setMasterVolume(next.masterVolume);
      audio.setDistortionAmount(next.distortion);
      audio.setReverbMix(next.reverbMix);
      return next;
    });
  };

  const toggleInstrument = (type: PieceType) => {
    setParams((prev) => ({
      ...prev,
      instrumentEnables: { ...prev.instrumentEnables, [type]: !prev.instrumentEnables[type] },
    }));
  };

  const isValidTarget = (r: number, c: number) => validMoves.some(([vr, vc]) => vr === r && vc === c);

  return (
    <div className="app">
      <header className="masthead">
        <h1>Checkmate in Scale</h1>
        <p className="subtitle">A procedural DAW on a MIDI chessboard</p>
        <p className="howto">
          Make a move and the board plays it: every destination square is a note, every piece an
          instrument. Pick any key and any scale, and the whole board retunes.
        </p>
      </header>

      <main className="layout">
        <section className="board-column">
          <div className="status-bar">
            <span className="status">{status}</span>
            <span className="now-key">
              Now playing in {params.scaleKey} {SCALES[params.scaleId].name}
            </span>
            <span className="now-note">
              {log.length > 0
                ? `Last note: ${log[log.length - 1].noteName} · ${log[log.length - 1].freq.toFixed(1)} Hz`
                : 'No moves yet'}
            </span>
          </div>

          <div className="board" role="grid" aria-label="Chessboard">
            {board.map((row, r) =>
              row.map((piece, c) => {
                const dark = (r + c) % 2 === 1;
                const isSel = selected?.[0] === r && selected?.[1] === c;
                const isTarget = isValidTarget(r, c);
                const isLast =
                  (lastMove?.from[0] === r && lastMove?.from[1] === c) ||
                  (lastMove?.to[0] === r && lastMove?.to[1] === c);
                return (
                  <button
                    key={`${r}-${c}`}
                    className={[
                      'square',
                      dark ? 'dark' : 'light',
                      isSel ? 'selected' : '',
                      isLast ? 'lastmove' : '',
                    ].join(' ')}
                    onClick={() => onSquareClick(r, c)}
                    aria-label={`${algebraic(r, c)}${piece ? ' ' + piece.color + ' ' + piece.type : ''}`}
                  >
                    {c === 0 && <span className="coord rank">{8 - r}</span>}
                    {r === 7 && <span className="coord file">{'abcdefgh'[c]}</span>}
                    {piece && (
                      <span className={`piece ${piece.color === 'w' ? 'white' : 'black'}`}>
                        {GLYPHS[piece.color + piece.type]}
                      </span>
                    )}
                    {isTarget && <span className={piece ? 'target-ring' : 'target-dot'} />}
                  </button>
                );
              })
            )}
          </div>

          <canvas ref={canvasRef} className="visualizer" width={560} height={96} />

          <div className="transport">
            <div className="mode-group" role="group" aria-label="Game mode">
              <button className={mode === 'zero' ? 'active' : ''} onClick={() => setMode('zero')}>
                Zero Player
              </button>
              <button className={mode === 'single' ? 'active' : ''} onClick={() => setMode('single')}>
                Single Player
              </button>
              <button className={mode === 'two' ? 'active' : ''} onClick={() => setMode('two')}>
                Two Player
              </button>
            </div>
            {mode === 'zero' && (
              <button className="play" onClick={() => setPlaying((p) => !p)}>
                {playing ? 'Pause' : 'Play'}
              </button>
            )}
            <button onClick={resetGame}>New Game</button>
          </div>
          <p className="mode-note">
            {mode === 'zero' && 'The engine plays both sides at the BPM tempo. Press Play.'}
            {mode === 'single' && 'You play White. The engine answers as Black.'}
            {mode === 'two' && 'Two players, one board. Both sides move by hand.'}
          </p>
        </section>

        <aside className="panel">
          <h2>Synth</h2>

          <div className="field-row">
            <label>
              Key
              <select
                value={params.scaleKey}
                onChange={(e) => updateParam('scaleKey', e.target.value)}
              >
                {ROOT_NAMES.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Scale
              <select
                value={params.scaleId}
                onChange={(e) => updateParam('scaleId', e.target.value as SynthParams['scaleId'])}
              >
                {SCALE_IDS.map((id) => (
                  <option key={id} value={id}>
                    {SCALES[id].name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="scale-readout">
            The original build was fixed to the C minor pentatonic ladder; that sound is the
            default above. Every other key and scale is new range the board can now play in.
          </p>

          <label className="slider">
            <span>BPM <em>{params.bpm}</em></span>
            <input
              type="range" min={40} max={240} step={1} value={params.bpm}
              onChange={(e) => updateParam('bpm', Number(e.target.value))}
            />
          </label>
          <label className="slider">
            <span>Master Volume <em>{params.masterVolume.toFixed(2)}</em></span>
            <input
              type="range" min={0} max={1} step={0.01} value={params.masterVolume}
              onChange={(e) => updateParam('masterVolume', Number(e.target.value))}
            />
          </label>
          <label className="slider">
            <span>Distortion <em>{params.distortion.toFixed(2)}</em></span>
            <input
              type="range" min={0} max={1} step={0.01} value={params.distortion}
              onChange={(e) => updateParam('distortion', Number(e.target.value))}
            />
          </label>
          <label className="slider">
            <span>Reverb Mix <em>{params.reverbMix.toFixed(2)}</em></span>
            <input
              type="range" min={0} max={1} step={0.01} value={params.reverbMix}
              onChange={(e) => updateParam('reverbMix', Number(e.target.value))}
            />
          </label>

          <h2>Instruments</h2>
          <div className="instruments">
            {INSTRUMENTS.map(({ type, piece, voice }) => (
              <label key={type} className="toggle">
                <input
                  type="checkbox"
                  checked={params.instrumentEnables[type]}
                  onChange={() => toggleInstrument(type)}
                />
                <span>
                  {piece} <em>{voice}</em>
                </span>
              </label>
            ))}
          </div>

          <h2>Move Log</h2>
          <div className="log" ref={logRef}>
            {log.length === 0 && <p className="log-empty">Moves and their notes will appear here.</p>}
            {log.map((entry, i) => (
              <div key={entry.id} className="log-row">
                <span className="log-num">{i + 1}.</span>
                <span className="log-piece">{GLYPHS[entry.piece.color + entry.piece.type]}</span>
                <span className="log-move">
                  {algebraic(entry.from[0], entry.from[1])}→{algebraic(entry.to[0], entry.to[1])}
                  {entry.captured ? ` ×${GLYPHS[entry.captured.color + entry.captured.type]}` : ''}
                  {entry.isCheckmate ? ' #' : ''}
                </span>
                <span className="log-note">
                  {entry.noteName} · {entry.freq.toFixed(1)} Hz · pan {entry.pan.toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        </aside>
      </main>

      <footer className="footer">
        <p>
          Designed by Aries Drake Hilton (Frozen In Flames). Every move is a note: rank sets the
          scale degree, file sets the stereo pan, piece selects the instrument.
        </p>
      </footer>
    </div>
  );
}
