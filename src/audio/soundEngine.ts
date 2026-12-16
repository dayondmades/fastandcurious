import { playerCarState } from '../car/carState';
import { raceRegistry } from '../game/raceRegistry';
import { useGameStore } from '../game/store';

/**
 * Stage 5 Procedural Web Audio Sound Engine (zero external audio files):
 *   - Starts ONLY after the first user tap/click/keypress (strict browser autoplay rules)
 *   - Player engine: layered oscillators with 6-speed simulated gear-shift RPM drops
 *   - Tyre screech (slip-scaled), wind rush (speed-scaled), boost whoosh, impact thud
 *   - Countdown 3-2-1 beeps and GO! tone
 *   - Up to 2 nearby rival engines with smooth distance falloff
 *   - Optional lightweight looping synthwave bass/arp music (OFF by default)
 */

const GEAR_THRESHOLDS_KMH = [0, 44, 84, 124, 164, 204, 265];

function computeSimulatedRpm(speedKmh: number): { gear: number; rpmNorm: number } {
  const s = Math.max(0, speedKmh);
  if (s < 2) return { gear: 0, rpmNorm: 0.16 };
  let gear = 1;
  for (let g = 1; g <= 6; g++) {
    if (s <= GEAR_THRESHOLDS_KMH[g]) {
      gear = g;
      break;
    }
    gear = 6;
  }
  const low = GEAR_THRESHOLDS_KMH[gear - 1];
  const high = GEAR_THRESHOLDS_KMH[gear];
  // Each upshift drops RPM down to ~0.46 and climbs back to 1.0
  const frac = Math.max(0, Math.min(1, (s - low) / Math.max(1, high - low)));
  const rpmNorm = gear === 1 ? 0.22 + frac * 0.78 : 0.44 + frac * 0.56;
  return { gear, rpmNorm };
}

class ApexSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Player engine
  private engOscMain: OscillatorNode | null = null;
  private engOscSub: OscillatorNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private engGain: GainNode | null = null;

  // Tyre screech
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  // Wind rush
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Boost whoosh
  private boostFilter: BiquadFilterNode | null = null;
  private boostGain: GainNode | null = null;

  // 2 pooled nearby rival engines
  private rivalOscs: OscillatorNode[] = [];
  private rivalGains: GainNode[] = [];

  // Dual-track background music (/audio/intro.mp3 + /audio/race.mp3) routed through Web Audio GainNodes
  // (Works reliably on iOS Safari where HTMLAudioElement.volume is read-only!)
  private introAudio: HTMLAudioElement | null = null;
  private raceAudio: HTMLAudioElement | null = null;
  private introMusicGain: GainNode | null = null;
  private raceMusicGain: GainNode | null = null;
  private introVol = 0;
  private raceVol = 0;

  private lastCountdownInt = -1;
  private lastRacePhase = 'countdown';
  private lastImpactNonce = 0;
  private unlocked = false;

  public isUnlocked(): boolean {
    return this.unlocked && this.ctx !== null;
  }

  /**
   * Must be called inside a user gesture (pointerdown / keydown / click).
   */
  public unlock() {
    if (this.unlocked || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    this.ctx = ctx;
    this.unlocked = true;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.masterGain = master;

    // Create shared white-noise buffer for tyre screech, wind, and boost whoosh
    const noiseLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Prepare dual-track looping HTML5 Audio elements routed into Web Audio GainNodes -> masterGain
    const introTrack = new Audio('/audio/intro.mp3');
    introTrack.loop = true;
    introTrack.preload = 'auto';
    const introSrc = ctx.createMediaElementSource(introTrack);
    const introGain = ctx.createGain();
    introGain.gain.value = 0;
    introSrc.connect(introGain);
    introGain.connect(master);
    this.introAudio = introTrack;
    this.introMusicGain = introGain;

    const raceTrack = new Audio('/audio/race.mp3');
    raceTrack.loop = true;
    raceTrack.preload = 'none';
    const raceSrc = ctx.createMediaElementSource(raceTrack);
    const raceGain = ctx.createGain();
    raceGain.gain.value = 0;
    raceSrc.connect(raceGain);
    raceGain.connect(master);
    this.raceAudio = raceTrack;
    this.raceMusicGain = raceGain;

    // 1. Player Engine (sawtooth + sub triangle -> resonant lowpass)
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 320;
    engFilter.Q.value = 2.4;

    const engGain = ctx.createGain();
    engGain.gain.value = 0.12;

    const oscMain = ctx.createOscillator();
    oscMain.type = 'sawtooth';
    oscMain.frequency.value = 62;

    const oscSub = ctx.createOscillator();
    oscSub.type = 'triangle';
    oscSub.frequency.value = 31;

    oscMain.connect(engFilter);
    oscSub.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(master);
    oscMain.start();
    oscSub.start();

    this.engOscMain = oscMain;
    this.engOscSub = oscSub;
    this.engFilter = engFilter;
    this.engGain = engGain;

    // 2. Tyre Screech (narrow bandpass noise around 1.15 kHz)
    const screechSrc = ctx.createBufferSource();
    screechSrc.buffer = noiseBuf;
    screechSrc.loop = true;
    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1180;
    screechFilter.Q.value = 7.5;
    const screechGain = ctx.createGain();
    screechGain.gain.value = 0;
    screechSrc.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechGain.connect(master);
    screechSrc.start();
    this.screechFilter = screechFilter;
    this.screechGain = screechGain;

    // 3. Wind Rush (high-pass noise scaling with speed)
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 520;
    windFilter.Q.value = 0.9;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();
    this.windFilter = windFilter;
    this.windGain = windGain;

    // 4. Boost Whoosh (sweeping bandpass roar)
    const boostSrc = ctx.createBufferSource();
    boostSrc.buffer = noiseBuf;
    boostSrc.loop = true;
    const boostFilter = ctx.createBiquadFilter();
    boostFilter.type = 'bandpass';
    boostFilter.frequency.value = 340;
    boostFilter.Q.value = 2.2;
    const boostGain = ctx.createGain();
    boostGain.gain.value = 0;
    boostSrc.connect(boostFilter);
    boostFilter.connect(boostGain);
    boostGain.connect(master);
    boostSrc.start();
    this.boostFilter = boostFilter;
    this.boostGain = boostGain;

    // 5. Rival Engines (max 2 nearby rivals)
    for (let i = 0; i < 2; i++) {
      const rOsc = ctx.createOscillator();
      rOsc.type = 'sawtooth';
      rOsc.frequency.value = 70 + i * 8;
      const rFilter = ctx.createBiquadFilter();
      rFilter.type = 'lowpass';
      rFilter.frequency.value = 280;
      const rGain = ctx.createGain();
      rGain.gain.value = 0;
      rOsc.connect(rFilter);
      rFilter.connect(rGain);
      rGain.connect(master);
      rOsc.start();
      this.rivalOscs.push(rOsc);
      this.rivalGains.push(rGain);
    }

    // Immediately sync music & gains on the unlocking gesture so showcase/intro music starts right away
    this.update();
  }

  private updateMusicTracks(store: ReturnType<typeof useGameStore.getState>, now: number) {
    const intro = this.introAudio;
    const race = this.raceAudio;
    const introGain = this.introMusicGain;
    const raceGain = this.raceMusicGain;
    if (!intro || !race || !introGain || !raceGain) return;

    const hardMuted =
      !store.musicEnabled ||
      store.audioMuted ||
      store.isPaused ||
      store.isPortraitBlocked ||
      store.sessionPhase === 'boot' ||
      store.sessionPhase === 'loading';

    // Immediately silence & pause both elements when muted, paused, or music disabled
    if (hardMuted) {
      this.introVol = 0;
      this.raceVol = 0;
      introGain.gain.setTargetAtTime(0, now, 0.015);
      raceGain.gain.setTargetAtTime(0, now, 0.015);
      intro.muted = true;
      race.muted = true;
      if (!intro.paused) intro.pause();
      if (!race.paused) race.pause();
      return;
    }

    intro.muted = false;
    race.muted = false;

    const wantIntro =
      store.sessionPhase === 'intro' || store.sessionPhase === 'showcase';
    const wantRace = store.sessionPhase === 'race';

    // Intro/Showcase at clean 0.58 mix; In-game Race at 0.36 mix (audible energy under engine & SFX)
    const targetIntro = wantIntro ? 0.58 : 0;
    const targetRace = wantRace ? 0.36 : 0;

    // Smooth crossfade via Web Audio GainNodes (masterGain applies masterVolume on top)
    const fadeStep = 0.06;
    this.introVol += (targetIntro - this.introVol) * fadeStep;
    this.raceVol += (targetRace - this.raceVol) * fadeStep;
    if (Math.abs(this.introVol - targetIntro) < 0.004) this.introVol = targetIntro;
    if (Math.abs(this.raceVol - targetRace) < 0.004) this.raceVol = targetRace;

    introGain.gain.setTargetAtTime(this.introVol, now, 0.04);
    raceGain.gain.setTargetAtTime(this.raceVol, now, 0.04);

    if (wantIntro && intro.paused) {
      intro.play().catch(() => {});
    } else if (!wantIntro && this.introVol <= 0.004 && !intro.paused) {
      intro.pause();
    }

    if (wantRace && race.paused) {
      race.play().catch(() => {});
    } else if (!wantRace && this.raceVol <= 0.004 && !race.paused) {
      race.pause();
    }
  }

  public playTone(freq: number, durationSec: number, volume = 0.18, type: OscillatorType = 'sine') {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public playImpactThud(strength: number) {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115 + strength * 40, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    gain.gain.setValueAtTime(Math.min(0.45, 0.18 + strength * 0.28), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playIntroRumble() {
    const ctx = this.ctx;
    const master = this.masterGain;
    const store = useGameStore.getState();
    if (!ctx || !master || store.audioMuted) return;
    const now = ctx.currentTime;
    // Ensure master gain is audible during intro
    master.gain.setTargetAtTime(store.masterVolume, now, 0.08);

    // Deep dusk engine idle swell + subtle rain hiss over ~3.6 seconds
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(42, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 2.2);
    osc.frequency.exponentialRampToValueAtTime(48, now + 3.6);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160, now);
    filter.frequency.linearRampToValueAtTime(340, now + 2.0);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.9);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 3.7);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 3.8);
  }

  public update() {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master) return;

    const store = useGameStore.getState();
    const now = ctx.currentTime;

    // Smoothly crossfade / duck / pause intro.mp3 and race.mp3
    this.updateMusicTracks(store, now);

    // Keep continuous race engine/wind/screech silent outside active racing
    const silent =
      store.sessionPhase !== 'race' ||
      store.audioMuted ||
      store.isPaused ||
      store.isPortraitBlocked ||
      store.racePhase === 'menu';

    if (
      (store.sessionPhase === 'intro' || store.sessionPhase === 'showcase') &&
      !store.audioMuted &&
      !store.isPortraitBlocked
    ) {
      // Allow intro rumble & showcase music to play cleanly while silencing race oscillators
      if (this.engGain) this.engGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.screechGain) this.screechGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.boostGain) this.boostGain.gain.setTargetAtTime(0, now, 0.05);
      this.rivalGains.forEach((g) => g.gain.setTargetAtTime(0, now, 0.05));
      master.gain.setTargetAtTime(store.masterVolume, now, 0.06);
      return;
    }

    const targetMaster = silent ? 0 : store.masterVolume;
    master.gain.setTargetAtTime(targetMaster, now, 0.04);

    if (silent) return;

    // 1. Countdown beeps & GO! tone
    if (store.racePhase === 'countdown') {
      const n = Math.min(3, Math.max(1, Math.ceil(store.countdownSec)));
      if (n !== this.lastCountdownInt) {
        this.lastCountdownInt = n;
        this.playTone(440, 0.16, 0.16, 'triangle');
      }
    } else if (this.lastRacePhase === 'countdown' && store.racePhase === 'racing') {
      this.playTone(880, 0.34, 0.22, 'triangle');
      this.playTone(1320, 0.28, 0.12, 'sine');
      this.lastCountdownInt = -1;
    }
    this.lastRacePhase = store.racePhase;

    // 2. Impact thud event
    if (playerCarState.impactEventNonce !== this.lastImpactNonce) {
      this.lastImpactNonce = playerCarState.impactEventNonce;
      this.playImpactThud(playerCarState.impactEventStrength);
    }

    // 3. Player engine pitch & filter following simulated gear-shift RPM
    const speedKmh = playerCarState.speedMs * 3.6;
    const { rpmNorm } = computeSimulatedRpm(speedKmh);
    const boostFreqBonus = playerCarState.isBoosting ? 24 : 0;
    const baseFreq = 54 + rpmNorm * 142 + boostFreqBonus;
    if (this.engOscMain && this.engOscSub && this.engFilter && this.engGain) {
      this.engOscMain.frequency.setTargetAtTime(baseFreq, now, 0.045);
      this.engOscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.045);
      this.engFilter.frequency.setTargetAtTime(
        260 + rpmNorm * 920 + (playerCarState.isBoosting ? 420 : 0),
        now,
        0.05
      );
      this.engGain.gain.setTargetAtTime(0.09 + rpmNorm * 0.09, now, 0.05);
    }

    // 4. Tyre screech scaling with lateral slip
    if (this.screechGain && this.screechFilter) {
      const slip = Math.abs(playerCarState.lateralSpeedMs);
      const screechLevel =
        playerCarState.groundedWheels >= 2 &&
        playerCarState.speedMs > 8 &&
        (playerCarState.isDrifting || slip > 3.2)
          ? Math.min(0.16, ((slip - 1.5) / 10) * 0.14 + (playerCarState.isDrifting ? 0.04 : 0))
          : 0;
      this.screechGain.gain.setTargetAtTime(Math.max(0, screechLevel), now, 0.04);
      this.screechFilter.frequency.setTargetAtTime(1050 + Math.min(450, slip * 32), now, 0.05);
    }

    // 5. Wind rush scaling with speed (> 60 km/h)
    if (this.windGain && this.windFilter) {
      const windLevel = speedKmh > 60 ? Math.min(0.14, ((speedKmh - 60) / 180) * 0.14) : 0;
      this.windGain.gain.setTargetAtTime(windLevel, now, 0.08);
      this.windFilter.frequency.setTargetAtTime(360 + speedKmh * 3.2, now, 0.08);
    }

    // 6. Boost whoosh
    if (this.boostGain && this.boostFilter) {
      const boostLevel = playerCarState.isBoosting
        ? 0.22 + playerCarState.boostPulse * 0.14
        : 0;
      this.boostGain.gain.setTargetAtTime(boostLevel, now, 0.05);
      this.boostFilter.frequency.setTargetAtTime(
        320 + playerCarState.boostPulse * 520 + (playerCarState.isBoosting ? 240 : 0),
        now,
        0.06
      );
    }

    // 7. Up to 2 nearby rival engines with inverse-distance falloff
    let d1 = Infinity;
    let d2 = Infinity;
    let r1Speed = 0;
    let r2Speed = 0;
    const px = playerCarState.position.x;
    const py = playerCarState.position.y;
    const pz = playerCarState.position.z;

    for (let i = 0; i < raceRegistry.length; i++) {
      const r = raceRegistry[i];
      if (r.isPlayer) continue;
      const dx = r.position.x - px;
      const dy = r.position.y - py;
      const dz = r.position.z - pz;
      const d = Math.hypot(dx, dy, dz);
      if (d < d1) {
        d2 = d1;
        r2Speed = r1Speed;
        d1 = d;
        r1Speed = r.speedMs * 3.6;
      } else if (d < d2) {
        d2 = d;
        r2Speed = r.speedMs * 3.6;
      }
    }

    const pairs: [number, number][] = [
      [d1, r1Speed],
      [d2, r2Speed],
    ];
    for (let i = 0; i < 2; i++) {
      const [dist, spd] = pairs[i];
      const osc = this.rivalOscs[i];
      const gain = this.rivalGains[i];
      if (!osc || !gain) continue;
      if (dist < 48) {
        const falloff = Math.max(0, 1 - dist / 48);
        const vol = falloff * falloff * 0.055;
        const { rpmNorm: rRpm } = computeSimulatedRpm(spd);
        osc.frequency.setTargetAtTime(58 + rRpm * 130 + i * 7, now, 0.06);
        gain.gain.setTargetAtTime(vol, now, 0.06);
      } else {
        gain.gain.setTargetAtTime(0, now, 0.08);
      }
    }
  }
}

export const soundEngine = new ApexSoundEngine();
