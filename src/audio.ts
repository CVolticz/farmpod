/**
 * Tiny WebAudio blips — no audio files needed.
 * The AudioContext is created/resumed on the first user gesture
 * (autoplay policies), via `unlock()` from a pointer handler.
 */
export class BlipAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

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
  }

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
