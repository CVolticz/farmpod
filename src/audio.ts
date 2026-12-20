/**
 * Tiny WebAudio blips + an original procedural music loop — no audio
 * files needed, so there is nothing to license. The calm farming loop
 * is generated note-by-note: gentle plucked pentatonic melody over
 * soft warm pad chords (Cmaj7–Am7–Fmaj7–G6), a soft bass root, and
 * the occasional quiet bird chirp, with pattern variation so it does
 * not loop identically. The AudioContext is created/resumed on the
 * first user gesture (autoplay policies), via `unlock()`.
 */

const midi = (note: number): number => 440 * Math.pow(2, (note - 69) / 12);

/** Chord progression, one bar each: bass root + pad voicing (MIDI). */
const CHORDS: ReadonlyArray<{ bass: number; pad: readonly number[] }> = [
  { bass: 48, pad: [60, 64, 71] }, // Cmaj7
  { bass: 45, pad: [60, 64, 67] }, // Am7
  { bass: 53, pad: [57, 60, 64] }, // Fmaj7
  { bass: 55, pad: [59, 62, 64] }, // G6
];

/** C major pentatonic melody range (MIDI). */
const SCALE: readonly number[] = [72, 74, 76, 79, 81, 84];

/** Melody patterns: [beat offset, scale index] pairs; rests are gaps. */
const PATTERNS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[0, 2], [1, 3], [2, 4], [3, 3]],
  [[0, 4], [1.5, 3], [2, 2], [3, 1]],
  [[0.5, 3], [1, 4], [2.5, 5], [3, 4]],
  [[0, 1], [1, 2], [2, 3], [3.5, 2]],
  [[0, 3], [2, 2], [3, 0]],
  [[1, 4], [2, 3], [3, 2]],
];

const BEAT_SEC = 60 / 72; // slow, calm tempo
const BAR_SEC = BEAT_SEC * 4;
const MUSIC_VOLUME = 0.32; // sits well under the SFX master (0.16 × ~0.9 peaks)

export class BlipAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  // --- Music state ---
  private musicGain: GainNode | null = null;
  private musicEnabled = true;
  private musicPlaying = false;
  private musicTimer: number | undefined;
  private nextBarTime = 0;
  private barIndex = 0;
  private lastPattern = -1;
  private rngState = 0x2f6e2b1;
  private scheduledNotes = 0;

  unlock(): void {
    if (!this.ctx) {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.16;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (this.musicEnabled) this.startMusic();
  }

  /* ------------------------------ Music ------------------------------ */

  /** Music on/off, independent of the SFX mute. Starts immediately if
   *  the context is already unlocked; otherwise on first interaction. */
  setMusicEnabled(on: boolean): void {
    this.musicEnabled = on;
    if (on) {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') void this.ctx.resume();
        this.startMusic();
      }
    } else {
      this.stopMusic(0.4);
    }
  }

  get isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  /** Pause for a hidden tab; resumeMusic() restarts if still enabled. */
  pauseMusic(): void {
    this.stopMusic(0.25);
  }

  resumeMusic(): void {
    if (this.musicEnabled && this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      this.startMusic();
    }
  }

  /** Observable state for diagnostics/tests (audio is silent headless). */
  musicDebug(): { enabled: boolean; playing: boolean; scheduledNotes: number; ctxState: string } {
    return {
      enabled: this.musicEnabled,
      playing: this.musicPlaying,
      scheduledNotes: this.scheduledNotes,
      ctxState: this.ctx?.state ?? 'none',
    };
  }

  private startMusic(): void {
    if (!this.ctx || this.musicPlaying || !this.musicEnabled) return;
    if (!this.musicGain) {
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.ctx.destination);
    }
    const now = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, now);
    this.musicGain.gain.linearRampToValueAtTime(MUSIC_VOLUME, now + 2.5); // gentle fade-in
    this.nextBarTime = now + 0.15;
    this.musicPlaying = true;
    this.scheduleAhead();
    this.musicTimer = window.setInterval(() => this.scheduleAhead(), 120);
  }

  private stopMusic(fadeSec: number): void {
    if (this.musicTimer !== undefined) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = undefined;
    }
    this.musicPlaying = false;
    if (this.ctx && this.musicGain) {
      const now = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, now);
      this.musicGain.gain.linearRampToValueAtTime(0, now + fadeSec);
    }
  }

  /** Called from the game frame loop so scheduling survives timer
   *  throttling (background tabs / webviews); cheap no-op when idle. */
  update(): void {
    if (this.musicPlaying) this.scheduleAhead();
  }

  /** Lookahead scheduler: keep ~0.4s of music queued. */
  private scheduleAhead(): void {
    if (!this.ctx || !this.musicPlaying) return;
    while (this.nextBarTime < this.ctx.currentTime + 0.4) {
      this.scheduleBar(this.nextBarTime, this.barIndex);
      this.nextBarTime += BAR_SEC;
      this.barIndex += 1;
    }
  }

  private rand(): number {
    // Small deterministic PRNG (mulberry32) — variation without Math.random churn.
    this.rngState = (this.rngState + 0x6d2b79f5) | 0;
    let t = this.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private scheduleBar(start: number, bar: number): void {
    if (!this.ctx || !this.musicGain) return;
    const chord = CHORDS[bar % CHORDS.length];

    // Warm pad: slow attack/release, lowpassed, overlapping the next bar.
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.connect(this.musicGain);
    for (let i = 0; i < chord.pad.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = midi(chord.pad[i]);
      osc.detune.value = (i - 1) * 4;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.045, start + 1.2);
      gain.gain.setValueAtTime(0.045, start + BAR_SEC - 0.4);
      gain.gain.linearRampToValueAtTime(0, start + BAR_SEC + 0.9);
      osc.connect(gain).connect(filter);
      osc.start(start);
      osc.stop(start + BAR_SEC + 1);
      this.scheduledNotes += 1;
    }

    // Soft bass root on beat 1, gentle fifth on beat 3 half the time.
    this.softTone(midi(chord.bass), start, 2.6, 0.09, 'sine');
    if (this.rand() < 0.5) {
      this.softTone(midi(chord.bass + 7), start + BEAT_SEC * 2, 1.8, 0.04, 'sine');
    }

    // Plucked pentatonic melody; occasionally rest a bar for breathing room.
    if (this.rand() > 0.15) {
      let pattern = Math.floor(this.rand() * PATTERNS.length);
      if (pattern === this.lastPattern) pattern = (pattern + 1) % PATTERNS.length;
      this.lastPattern = pattern;
      for (const [beat, scaleIdx] of PATTERNS[pattern]) {
        const note = SCALE[scaleIdx] + (this.rand() < 0.12 ? 12 : 0);
        this.pluck(midi(note), start + beat * BEAT_SEC);
      }
    }

    // Occasional soft bird chirp, well under the music.
    if (this.rand() < 0.35) {
      const at = start + this.rand() * BAR_SEC;
      const chirps = 2 + Math.floor(this.rand() * 2);
      for (let i = 0; i < chirps; i++) this.chirp(at + i * 0.16);
    }
  }

  private softTone(freq: number, start: number, durSec: number, peak: number, type: OscillatorType): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durSec);
    osc.connect(gain).connect(this.musicGain);
    osc.start(start);
    osc.stop(start + durSec + 0.05);
    this.scheduledNotes += 1;
  }

  /** Plucked-string/piano-like note: bright attack, long exponential decay. */
  private pluck(freq: number, start: number): void {
    if (!this.ctx || !this.musicGain) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, start);
    filter.frequency.exponentialRampToValueAtTime(700, start + 0.9);
    filter.connect(this.musicGain);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.17, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.4);
    osc.connect(gain).connect(filter);
    osc.start(start);
    osc.stop(start + 1.5);

    // Quiet octave harmonic for a piano-ish sheen.
    const harm = this.ctx.createOscillator();
    harm.type = 'sine';
    harm.frequency.value = freq * 2;
    const harmGain = this.ctx.createGain();
    harmGain.gain.setValueAtTime(0, start);
    harmGain.gain.linearRampToValueAtTime(0.035, start + 0.006);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
    harm.connect(harmGain).connect(filter);
    harm.start(start);
    harm.stop(start + 0.6);
    this.scheduledNotes += 1;
  }

  private chirp(start: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const base = 2400 + this.rand() * 600;
    osc.frequency.setValueAtTime(base, start);
    osc.frequency.exponentialRampToValueAtTime(base * 1.35, start + 0.07);
    osc.frequency.exponentialRampToValueAtTime(base * 1.1, start + 0.12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.014, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
    osc.connect(gain).connect(this.musicGain);
    osc.start(start);
    osc.stop(start + 0.16);
    this.scheduledNotes += 1;
  }

  /* ------------------------------- SFX ------------------------------- */

  private tone(freq: number, durationMs: number, type: OscillatorType, delayMs = 0, slideTo?: number): void {
    if (this.muted || !this.ctx || !this.master) return;
    const start = this.ctx.currentTime + delayMs / 1000;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + durationMs / 1000);
    gain.gain.setValueAtTime(0.9, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + durationMs / 1000);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + durationMs / 1000 + 0.02);
  }

  pickup(): void {
    this.tone(620, 90, 'sine', 0, 880);
  }

  sell(): void {
    this.tone(990, 80, 'triangle');
    this.tone(1320, 110, 'triangle', 55);
  }

  served(): void {
    this.tone(784, 100, 'triangle');
    this.tone(988, 100, 'triangle', 80);
    this.tone(1175, 160, 'triangle', 160);
  }

  upgrade(): void {
    this.tone(523, 110, 'triangle');
    this.tone(659, 110, 'triangle', 90);
    this.tone(784, 180, 'triangle', 180);
  }

  denied(): void {
    this.tone(220, 140, 'square', 0, 170);
  }

  leave(): void {
    this.tone(440, 160, 'sine', 0, 300);
  }
}
