// Procedural Bollywood-style loop using Web Audio API.
// Tabla-ish percussion + sitar/flute melody in a driving groove.
// No external assets, no copyright, starts on first user interaction.

const SCALE = [0, 2, 3, 5, 7, 8, 10]; // Raga-ish minor scale (Asavari-adjacent)
const ROOT_MIDI = 57; // A3
const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class BollywoodMusic {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private bpm = 108;
  private started = false;
  private muted = false;

  async start() {
    if (this.started) return;
    this.started = true;
    const AC: typeof AudioContext = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
    this.ctx = new AC();
    if (this.ctx.state === "suspended") await this.ctx.resume();

    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.35;
    // A gentle low shelf for warmth
    const shelf = this.ctx.createBiquadFilter();
    shelf.type = "lowshelf"; shelf.frequency.value = 200; shelf.gain.value = 3;
    this.master.connect(shelf).connect(this.ctx.destination);

    this.schedule();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.35, this.ctx!.currentTime, 0.05);
  }

  stop() {
    this.started = false;
    if (this.timer !== null) { clearInterval(this.timer); this.timer = null; }
    if (this.ctx) { this.ctx.close().catch(() => {}); this.ctx = null; }
  }

  private schedule() {
    const stepMs = (60 / this.bpm / 4) * 1000; // 16th notes
    this.timer = window.setInterval(() => this.tick(), stepMs);
  }

  private tick() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + 0.02;
    const s = this.step % 16;

    // Tabla-ish kick on 1 and 9 (dhol thump)
    if (s === 0 || s === 8) this.dhol(t);
    // Dha/tin ticks
    if (s === 4 || s === 12) this.tabla(t, 320);
    if (s === 2 || s === 6 || s === 10 || s === 14) this.tabla(t, 520);
    // Off-beat shaker
    if (s % 2 === 1) this.shaker(t);

    // Sitar melody every quarter-note
    if (s % 4 === 0) {
      const bar = Math.floor(this.step / 16) % 4;
      const motif = [
        [0, 4, 7, 4],   // I
        [3, 7, 10, 7],  // III
        [-2, 2, 5, 2],  // -II
        [0, 4, 3, 2],   // I resolve
      ][bar];
      const deg = motif[(s / 4) | 0];
      this.sitar(t, deg);
    }

    // Bass on 1, 7, 11
    if (s === 0 || s === 6 || s === 10) {
      const bar = Math.floor(this.step / 16) % 4;
      const rootOffset = [0, 3, -2, 0][bar];
      this.bass(t, rootOffset);
    }

    this.step++;
  }

  private noise(dur: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  private dhol(t: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g).connect(this.master!);
    osc.start(t); osc.stop(t + 0.3);
  }

  private tabla(t: number, freq: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.5, t + 0.12);
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(g).connect(this.master!);
    osc.start(t); osc.stop(t + 0.16);
  }

  private shaker(t: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise(0.08);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass"; hp.frequency.value = 6000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.15, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    src.connect(hp).connect(g).connect(this.master!);
    src.start(t);
  }

  private sitar(t: number, degree: number) {
    const ctx = this.ctx!;
    const scaleIdx = ((degree % 7) + 7) % 7;
    const octaveShift = Math.floor(degree / 7) * 12;
    const midi = ROOT_MIDI + 12 + SCALE[scaleIdx] + octaveShift;
    const freq = midiToFreq(midi);

    // Pluck: two detuned sawtooths through lowpass with fast decay + resonance
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(600, t + 0.5);
    lp.Q.value = 6;

    for (const detune of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = freq; o.detune.value = detune;
      o.connect(lp);
      o.start(t); o.stop(t + 0.6);
    }
    lp.connect(g).connect(this.master!);

    // A small drone (tanpura-ish) hint on every note
    const drone = ctx.createOscillator();
    const dg = ctx.createGain();
    drone.type = "sine"; drone.frequency.value = midiToFreq(ROOT_MIDI);
    dg.gain.setValueAtTime(0.04, t); dg.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    drone.connect(dg).connect(this.master!);
    drone.start(t); drone.stop(t + 0.65);
  }

  private bass(t: number, offset: number) {
    const ctx = this.ctx!;
    const midi = ROOT_MIDI - 12 + offset;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine"; o.frequency.value = midiToFreq(midi);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    o.connect(g).connect(this.master!);
    o.start(t); o.stop(t + 0.5);
  }
}
