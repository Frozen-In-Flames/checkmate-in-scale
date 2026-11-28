import { PieceType, SynthParams } from './types';
import { noteForSquare } from './scales';

// Pitch content comes from the scale engine (scales.ts): the board
// square selects a scale degree by interval math from the root named
// in params.scaleKey, in the scale named by params.scaleId. The
// original manifest hardcoded a 21-entry frequency table; that table
// is exactly the C minor pentatonic set cycled across octaves, which
// the engine reproduces when scaleKey is 'C' and scaleId is
// 'minorPentatonic' (the defaults). All synth voices below are the
// original designs, unchanged.

export class ChessAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private distortionNode: WaveShaperNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbGain: GainNode | null = null;

  public init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioContextClass();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0.7, this.ctx.currentTime);

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 128;

    this.distortionNode = this.ctx.createWaveShaper();
    this.setDistortionAmount(0.2);

    this.masterGain.connect(this.distortionNode);
    this.distortionNode.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);

    // Reverb send. SynthParams has always carried reverbMix, but the
    // original engine never built the node; this completes the
    // designed parameter with a generated-impulse convolver in
    // parallel with the dry path.
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this.makeImpulseResponse(1.8, 2.5);
    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.setValueAtTime(0.3, this.ctx.currentTime);
    this.distortionNode.connect(this.reverbNode);
    this.reverbNode.connect(this.reverbGain);
    this.reverbGain.connect(this.ctx.destination);
  }

  private makeImpulseResponse(durationSec: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * durationSec);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return impulse;
  }

  public setMasterVolume(val: number) {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.linearRampToValueAtTime(Math.max(0, Math.min(1, val)), this.ctx.currentTime + 0.05);
    }
  }

  public setDistortionAmount(amount: number) {
    if (!this.distortionNode) return;
    const k = amount * 50;
    const n_samples = 44100;
    const curve = new Float32Array(n_samples);
    const deg = Math.PI / 180;
    for (let i = 0; i < n_samples; ++i) {
      const x = (i * 2) / n_samples - 1;
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    this.distortionNode.curve = curve;
  }

  public setReverbMix(mix: number) {
    if (this.reverbGain && this.ctx) {
      this.reverbGain.gain.linearRampToValueAtTime(Math.max(0, Math.min(1, mix)), this.ctx.currentTime + 0.05);
    }
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public getNoteAndPan(toR: number, toC: number, scaleKey = 'C', scaleId: SynthParams['scaleId'] = 'minorPentatonic') {
    const { noteName, freq, pan } = noteForSquare(toR, toC, scaleKey, scaleId);
    return { noteName, freq, pan };
  }

  public triggerMoveSound(
    pieceType: PieceType,
    fromR: number,
    fromC: number,
    toR: number,
    toC: number,
    isCapture: boolean,
    params: SynthParams
  ): string {
    this.init();
    if (!this.ctx || !this.masterGain || !params.instrumentEnables[pieceType]) return 'C4';

    this.setMasterVolume(params.masterVolume);
    this.setDistortionAmount(params.distortion);
    this.setReverbMix(params.reverbMix);

    const { noteName, freq, pan } = this.getNoteAndPan(toR, toC, params.scaleKey, params.scaleId);
    const now = this.ctx.currentTime;

    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, now);
    panner.connect(this.masterGain);

    switch (pieceType) {
      case 'p': this.synth808(panner, freq, isCapture, now); break;
      case 'n': this.synthHat(panner, freq, isCapture, now); break;
      case 'b': this.synthSupersaw(panner, freq, isCapture, now); break;
      case 'r': this.synthBrassStab(panner, freq, isCapture, now); break;
      case 'q': this.synthLead(panner, freq, isCapture, now); break;
      case 'k': this.synthKingImpact(panner, freq, isCapture, now); break;
    }

    if (isCapture) this.synthCaptureSnare(panner, now);
    return noteName;
  }

  private synth808(out: AudioNode, freq: number, isCapture: boolean, now: number) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const subFreq = Math.max(40, freq * 0.5);
    osc.frequency.setValueAtTime(subFreq * 2.5, now);
    osc.frequency.exponentialRampToValueAtTime(subFreq, now + 0.08);
    gain.gain.setValueAtTime(isCapture ? 1.0 : 0.8, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isCapture ? 0.6 : 0.4));
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.65);
  }

  private synthHat(out: AudioNode, freq: number, isCapture: boolean, now: number) {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 0.15;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(isCapture ? 5000 : 8000, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.6, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isCapture ? 0.25 : 0.12));
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);
    noise.stop(now + 0.25);
  }

  private synthSupersaw(out: AudioNode, freq: number, isCapture: boolean, now: number) {
    if (!this.ctx) return;
    const freqs = [freq * 0.995, freq, freq * 1.006];
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 3, now);
    filter.frequency.exponentialRampToValueAtTime(freq * 0.8, now + 0.6);
    freqs.forEach((f) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.75);
    });
    filter.connect(gain);
    gain.connect(out);
  }

  private synthBrassStab(out: AudioNode, freq: number, isCapture: boolean, now: number) {
    if (!this.ctx) return;
    const chordRatios = [1.0, 1.1892, 1.4983];
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3000, now);
    filter.frequency.exponentialRampToValueAtTime(600, now + 0.45);
    chordRatios.forEach((ratio) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * ratio, now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.55);
    });
    filter.connect(gain);
    gain.connect(out);
  }

  private synthLead(out: AudioNode, freq: number, isCapture: boolean, now: number) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 0.5, now);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.12);
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.setValueAtTime(6, now);
    lfoGain.gain.setValueAtTime(freq * 0.02, now);
    lfo.connect(osc.frequency);
    lfo.start(now);
    lfo.stop(now + 0.8);
    gain.gain.setValueAtTime(0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.85);
  }

  private synthKingImpact(out: AudioNode, freq: number, isCapture: boolean, now: number) {
    if (!this.ctx) return;
    const oscSub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    oscSub.type = 'sine';
    oscSub.frequency.setValueAtTime(180, now);
    oscSub.frequency.exponentialRampToValueAtTime(35, now + 0.3);
    subGain.gain.setValueAtTime(0.9, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    oscSub.connect(subGain);
    subGain.connect(out);
    oscSub.start(now);
    oscSub.stop(now + 1.25);

    const oscChime = this.ctx.createOscillator();
    const chimeGain = this.ctx.createGain();
    oscChime.type = 'sine';
    oscChime.frequency.setValueAtTime(freq * 2, now);
    chimeGain.gain.setValueAtTime(0.4, now);
    chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    oscChime.connect(chimeGain);
    chimeGain.connect(out);
    oscChime.start(now);
    oscChime.stop(now + 1.55);
  }

  private synthCaptureSnare(out: AudioNode, now: number) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.1);
    gain.gain.setValueAtTime(0.7, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.2);
  }
}
