
import { SoundProfile } from '../game/motorcycles';

class SoundController {
  private ctx: AudioContext | null = null;
  private isMuted = false;
  private isRunning = false;

  private masterGain: GainNode | null = null;
  private engineMasterGain: GainNode | null = null;
  private windMasterGain: GainNode | null = null;
  private fxMasterGain: GainNode | null = null;

  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private pulseOsc: OscillatorNode | null = null;
  private subBassOsc: OscillatorNode | null = null;
  private gearWhineOsc: OscillatorNode | null = null;
  private gearWhineGain: GainNode | null = null;
  private mechanicalGain: GainNode | null = null;

  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windNoiseNode: AudioBufferSourceNode | null = null;

  private brakeGain: GainNode | null = null;
  private brakeOsc: OscillatorNode | null = null;

  private hornGain: GainNode | null = null;
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;

  // Recorded engine audio
  private recordedEngineBuffer: AudioBuffer | null = null;
  private recordedEngineSource: AudioBufferSourceNode | null = null;
  private recordedEngineGain: GainNode | null = null;
  private recordedAudioLoading = false;

  private readonly recordedBikeProfiles = [
    'bullet-350-sound',
    'bullet-500-sound',
    'classic-350-sound',
  ];

  public volumeSettings = {
    master: 0.85,
    engine: 0.9,
    traffic: 0.75,
    wind: 0.65,
  };

  private currentProfile: SoundProfile = {
    id: 'bullet-350-sound',
    name: 'Bullet 350',
    idlePulseFreq: 9.2,
    maxPulseFreq: 45,
    subBassFreq: 35,
    subBassDepth: 0.92,
    filterIdle: 280,
    filterMax: 1600,
    mechanicalClatter: 0.35,
    gearWhine: 0.08,
    overrunPop: 0.18,
    exhaustTone: 'deep-bullet-thump',
    exhaustDescription: '',
    disclaimer: '',
  };

  private lastThrottleState = false;
  private overrunTimer = 0;

  constructor() {}

  public init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {
          webkitAudioContext: typeof AudioContext;
        }).webkitAudioContext;

      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted
        ? 0
        : this.volumeSettings.master;
      this.masterGain.connect(this.ctx.destination);

      this.engineMasterGain = this.ctx.createGain();
      this.engineMasterGain.gain.value = this.volumeSettings.engine;
      this.engineMasterGain.connect(this.masterGain);

      this.windMasterGain = this.ctx.createGain();
      this.windMasterGain.gain.value = this.volumeSettings.wind;
      this.windMasterGain.connect(this.masterGain);

      this.fxMasterGain = this.ctx.createGain();
      this.fxMasterGain.gain.value = this.volumeSettings.traffic;
      this.fxMasterGain.connect(this.masterGain);

      this.setupEngine();
      this.setupRecordedEngine();
      this.setupWind();
      this.setupBrake();
      this.setupHorn();

      this.isRunning = true;
    } catch (error) {
      console.error('Audio initialization failed:', error);
    }
  }

  public setProfile(profile: SoundProfile) {
    this.currentProfile = profile;

    if (this.ctx && this.engineFilter) {
      this.engineFilter.frequency.setTargetAtTime(
        profile.filterIdle,
        this.ctx.currentTime,
        0.05
      );
    }
  }

  public getProfile(): SoundProfile {
    return this.currentProfile;
  }

  public resume() {
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;

    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : this.volumeSettings.master,
        this.ctx.currentTime,
        0.05
      );
    }
  }

  public getIsMuted(): boolean {
    return this.isMuted;
  }

  public setVolumes(
    master?: number,
    engine?: number,
    wind?: number,
    traffic?: number
  ) {
    if (master !== undefined) {
      this.volumeSettings.master = Math.max(0, Math.min(1, master));
    }

    if (engine !== undefined) {
      this.volumeSettings.engine = Math.max(0, Math.min(1, engine));
    }

    if (wind !== undefined) {
      this.volumeSettings.wind = Math.max(0, Math.min(1, wind));
    }

    if (traffic !== undefined) {
      this.volumeSettings.traffic = Math.max(0, Math.min(1, traffic));
    }

    if (!this.ctx) return;

    const t = this.ctx.currentTime;

    if (this.masterGain && !this.isMuted) {
      this.masterGain.gain.setTargetAtTime(
        this.volumeSettings.master,
        t,
        0.05
      );
    }

    if (this.engineMasterGain) {
      this.engineMasterGain.gain.setTargetAtTime(
        this.volumeSettings.engine,
        t,
        0.05
      );
    }

    if (this.windMasterGain) {
      this.windMasterGain.gain.setTargetAtTime(
        this.volumeSettings.wind,
        t,
        0.05
      );
    }

    if (this.fxMasterGain) {
      this.fxMasterGain.gain.setTargetAtTime(
        this.volumeSettings.traffic,
        t,
        0.05
      );
    }
  }

  // Procedural engine fallback for other motorcycles
  private setupEngine() {
    if (!this.ctx || !this.engineMasterGain) return;

    const t = this.ctx.currentTime;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.01;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = this.currentProfile.filterIdle;
    this.engineFilter.Q.value = 3.8;

    this.pulseOsc = this.ctx.createOscillator();
    this.pulseOsc.type = 'sawtooth';
    this.pulseOsc.frequency.value =
      this.currentProfile.idlePulseFreq * 2;

    this.subBassOsc = this.ctx.createOscillator();
    this.subBassOsc.type = 'sine';
    this.subBassOsc.frequency.value =
      this.currentProfile.subBassFreq;

    this.gearWhineOsc = this.ctx.createOscillator();
    this.gearWhineOsc.type = 'triangle';
    this.gearWhineOsc.frequency.value = 240;

    this.gearWhineGain = this.ctx.createGain();
    this.gearWhineGain.gain.value = 0;

    this.gearWhineOsc.connect(this.gearWhineGain);
    this.gearWhineGain.connect(this.engineGain);

    // Mechanical engine noise
    const noiseSize = this.ctx.sampleRate * 1.5;
    const noiseBuffer = this.ctx.createBuffer(
      1,
      noiseSize,
      this.ctx.sampleRate
    );

    const noiseData = noiseBuffer.getChannelData(0);

    for (let i = 0; i < noiseSize; i++) {
      const click =
        i % 800 < 40
          ? (Math.random() * 2 - 1) * 0.9
          : (Math.random() * 2 - 1) * 0.08;

      noiseData[i] = click;
    }

    const mechanicalSource = this.ctx.createBufferSource();
    mechanicalSource.buffer = noiseBuffer;
    mechanicalSource.loop = true;

    const mechanicalFilter = this.ctx.createBiquadFilter();
    mechanicalFilter.type = 'bandpass';
    mechanicalFilter.frequency.value = 2200;
    mechanicalFilter.Q.value = 5;

    this.mechanicalGain = this.ctx.createGain();
    this.mechanicalGain.gain.value = 0;

    mechanicalSource.connect(mechanicalFilter);
    mechanicalFilter.connect(this.mechanicalGain);
    this.mechanicalGain.connect(this.engineGain);

    this.pulseOsc.connect(this.engineFilter);
    this.subBassOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.engineMasterGain);

    this.pulseOsc.start(t);
    this.subBassOsc.start(t);
    this.gearWhineOsc.start(t);
    mechanicalSource.start(t);
  }

  // Recorded engine sound for Bullet 350, Bullet 500 and Classic 350
  private setupRecordedEngine() {
    if (!this.ctx || !this.engineMasterGain) return;

    this.recordedEngineGain = this.ctx.createGain();
    this.recordedEngineGain.gain.value = 0;
    this.recordedEngineGain.connect(this.engineMasterGain);

    void this.loadRecordedEngine();
  }

  private async loadRecordedEngine() {
    if (!this.ctx || !this.recordedEngineGain) return;
    if (this.recordedAudioLoading || this.recordedEngineBuffer) return;

    this.recordedAudioLoading = true;

    try {
      const audioUrl = `${import.meta.env.BASE_URL}audio.mp3`;
      const response = await fetch(audioUrl);

      if (!response.ok) {
        throw new Error(`Audio file loading failed: ${response.status}`);
      }

      const data = await response.arrayBuffer();

      if (!this.ctx) return;

      this.recordedEngineBuffer =
        await this.ctx.decodeAudioData(data);

      this.startRecordedEngine();
    } catch (error) {
      console.error('Recorded engine audio failed:', error);
      this.recordedEngineBuffer = null;
    } finally {
      this.recordedAudioLoading = false;
    }
  }

  private startRecordedEngine() {
    if (
      !this.ctx ||
      !this.recordedEngineBuffer ||
      !this.recordedEngineGain ||
      this.recordedEngineSource
    ) {
      return;
    }

    const source = this.ctx.createBufferSource();

    source.buffer = this.recordedEngineBuffer;
    source.loop = true;

    source.playbackRate.value = 0.85;

    source.connect(this.recordedEngineGain);
    source.start();

    this.recordedEngineSource = source;
  }

  private isRecordedBike(): boolean {
    return this.recordedBikeProfiles.includes(
      this.currentProfile.id
    );
  }

  private setupWind() {
    if (!this.ctx || !this.windMasterGain) return;

    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(
      1,
      bufferSize,
      this.ctx.sampleRate
    );

    const output = buffer.getChannelData(0);

    let b0 = 0;
    let b1 = 0;
    let b2 = 0;

    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;

      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;

      output[i] =
        (b0 + b1 + b2 + white * 0.5362) * 0.12;
    }

    this.windNoiseNode = this.ctx.createBufferSource();
    this.windNoiseNode.buffer = buffer;
    this.windNoiseNode.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 380;
    this.windFilter.Q.value = 1.1;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;

    this.windNoiseNode.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.windMasterGain);

    this.windNoiseNode.start();
  }

  private setupBrake() {
    if (!this.ctx || !this.fxMasterGain) return;

    this.brakeOsc = this.ctx.createOscillator();
    this.brakeOsc.type = 'sine';
    this.brakeOsc.frequency.value = 2600;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400;
    filter.Q.value = 9;

    this.brakeGain = this.ctx.createGain();
    this.brakeGain.gain.value = 0;

    this.brakeOsc.connect(filter);
    filter.connect(this.brakeGain);
    this.brakeGain.connect(this.fxMasterGain);

    this.brakeOsc.start();
  }

  private setupHorn() {
    if (!this.ctx || !this.fxMasterGain) return;

    this.hornOsc1 = this.ctx.createOscillator();
    this.hornOsc1.type = 'sawtooth';
    this.hornOsc1.frequency.value = 440;

    this.hornOsc2 = this.ctx.createOscillator();
    this.hornOsc2.type = 'triangle';
    this.hornOsc2.frequency.value = 554.37;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1700;

    this.hornGain = this.ctx.createGain();
    this.hornGain.gain.value = 0;

    this.hornOsc1.connect(filter);
    this.hornOsc2.connect(filter);
    filter.connect(this.hornGain);
    this.hornGain.connect(this.fxMasterGain);

    this.hornOsc1.start();
    this.hornOsc2.start();
  }

  public updateEngine(
    speedKmh: number,
    rpmNorm: number,
    isThrottle: boolean,
    isBraking: boolean
  ) {
    if (!this.ctx || !this.isRunning || this.isMuted) return;

    const t = this.ctx.currentTime;
    const p = this.currentProfile;
    const rpm = Math.max(0, Math.min(1, rpmNorm));

    const useRecorded = this.isRecordedBike();

    // Recorded engine playback and RPM pitch control
    if (useRecorded && this.recordedEngineGain) {
      const targetRate = Math.max(
        0.75,
        Math.min(
          1.4,
          0.78 + rpm * 0.48 + (isThrottle ? 0.12 : 0)
        )
      );

      const targetVolume =
        0.30 + rpm * 0.22 + (isThrottle ? 0.10 : 0);

      this.recordedEngineSource?.playbackRate.setTargetAtTime(
        targetRate,
        t,
        0.08
      );

      this.recordedEngineGain.gain.setTargetAtTime(
        targetVolume,
        t,
        0.08
      );
    } else if (this.recordedEngineGain) {
      this.recordedEngineGain.gain.setTargetAtTime(
        0,
        t,
        0.06
      );
    }

    // Procedural engine runs only on the other motorcycles
    const targetPulseFreq =
      p.idlePulseFreq +
      (p.maxPulseFreq - p.idlePulseFreq) *
        Math.pow(rpm, 1.15);

    if (this.pulseOsc) {
      this.pulseOsc.frequency.setTargetAtTime(
        targetPulseFreq * 2.1,
        t,
        0.04
      );
    }

    if (this.subBassOsc) {
      this.subBassOsc.frequency.setTargetAtTime(
        p.subBassFreq + rpm * 38,
        t,
        0.04
      );
    }

    if (this.gearWhineOsc && this.gearWhineGain) {
      this.gearWhineOsc.frequency.setTargetAtTime(
        180 + rpm * 920,
        t,
        0.03
      );

      const whineVolume =
        p.gearWhine *
        (0.02 + rpm * 0.12) *
        (isThrottle ? 1 : 0.4);

      this.gearWhineGain.gain.setTargetAtTime(
        useRecorded ? 0 : whineVolume,
        t,
        0.04
      );
    }

    if (this.mechanicalGain) {
      const clatterVolume =
        p.mechanicalClatter *
        (0.04 + (1 - rpm * 0.5) * 0.06);

      this.mechanicalGain.gain.setTargetAtTime(
        useRecorded ? 0 : clatterVolume,
        t,
        0.05
      );
    }

    if (this.engineFilter) {
      const throttleBoost = isThrottle ? 450 : 0;

      const cutoff =
        p.filterIdle +
        (p.filterMax - p.filterIdle) * rpm +
        throttleBoost;

      this.engineFilter.frequency.setTargetAtTime(
        Math.min(3600, cutoff),
        t,
        0.04
      );
    }

    if (this.engineGain) {
      const baseGain = isThrottle ? 0.38 : 0.18;
      const rpmGain = rpm * 0.32;

      const targetGain = useRecorded
        ? 0
        : (baseGain + rpmGain) *
          (0.7 + p.subBassDepth * 0.3);

      this.engineGain.gain.setTargetAtTime(
        targetGain,
        t,
        0.04
      );
    }

    if (
      !useRecorded &&
      this.lastThrottleState &&
      !isThrottle &&
      rpm > 0.45 &&
      p.overrunPop > 0.15
    ) {
      this.triggerOverrunPop(rpm);
    }

    this.lastThrottleState = isThrottle;

    // Wind
    if (this.windGain && this.windFilter) {
      const speedRatio = Math.min(speedKmh / 160, 1);
      const windVolume =
        speedRatio > 0.12
          ? Math.pow(speedRatio, 1.6) * 0.42
          : 0;

      this.windGain.gain.setTargetAtTime(
        windVolume,
        t,
        0.07
      );

      this.windFilter.frequency.setTargetAtTime(
        280 + speedRatio * 1800,
        t,
        0.07
      );
    }

    // Brake sound
    if (this.brakeGain) {
      const shouldSqueal = isBraking && speedKmh > 20;

      const brakeVolume = shouldSqueal
        ? Math.min((speedKmh / 120) * 0.18, 0.22)
        : 0;

      this.brakeGain.gain.setTargetAtTime(
        brakeVolume,
        t,
        0.05
      );
    }
  }

  private triggerOverrunPop(rpm: number) {
    if (!this.ctx || !this.engineMasterGain || this.isMuted) return;

    const now = Date.now();

    if (now - this.overrunTimer < 180) return;
    this.overrunTimer = now;

    try {
      const t = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(
        80 + Math.random() * 60,
        t
      );
      osc.frequency.exponentialRampToValueAtTime(
        30,
        t + 0.08
      );

      filter.type = 'lowpass';
      filter.frequency.value = 800 + rpm * 600;

      gain.gain.setValueAtTime(
        0.25 * this.currentProfile.overrunPop,
        t
      );
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        t + 0.09
      );

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.engineMasterGain);

      osc.start(t);
      osc.stop(t + 0.1);
    } catch {
      // Audio fallback
    }
  }

  public setHorn(active: boolean) {
    if (!this.ctx || !this.hornGain) return;

    this.hornGain.gain.setTargetAtTime(
      active ? 0.38 : 0,
      this.ctx.currentTime,
      0.02
    );
  }

  public playCloseCall() {
    if (!this.ctx || !this.fxMasterGain || this.isMuted) return;

    try {
      const t = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, t);
      osc.frequency.exponentialRampToValueAtTime(
        1760,
        t + 0.18
      );

      gain.gain.setValueAtTime(0.35, t);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        t + 0.35
      );

      osc.connect(gain);
      gain.connect(this.fxMasterGain);

      osc.start(t);
      osc.stop(t + 0.36);

      const whoosh = this.ctx.createOscillator();
      const whooshGain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      whoosh.type = 'sawtooth';
      whoosh.frequency.setValueAtTime(420, t);
      whoosh.frequency.exponentialRampToValueAtTime(
        95,
        t + 0.28
      );

      filter.type = 'lowpass';
      filter.frequency.value = 900;

      whooshGain.gain.setValueAtTime(0.28, t);
      whooshGain.gain.exponentialRampToValueAtTime(
        0.001,
        t + 0.3
      );

      whoosh.connect(filter);
      filter.connect(whooshGain);
      whooshGain.connect(this.fxMasterGain);

      whoosh.start(t);
      whoosh.stop(t + 0.32);
    } catch {
      // Audio fallback
    }
  }

  public playCrash() {
    if (!this.ctx || !this.fxMasterGain || this.isMuted) return;

    try {
      const t = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(
        22,
        t + 0.65
      );

      gain.gain.setValueAtTime(0.8, t);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        t + 0.75
      );

      osc.connect(gain);
      gain.connect(this.fxMasterGain);

      osc.start(t);
      osc.stop(t + 0.76);

      const size = this.ctx.sampleRate * 0.9;
      const buffer = this.ctx.createBuffer(
        1,
        size,
        this.ctx.sampleRate
      );

      const data = buffer.getChannelData(0);

      for (let i = 0; i < size; i++) {
        data[i] =
          (Math.random() * 2 - 1) *
          Math.exp(-i / (this.ctx.sampleRate * 0.28));
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3600, t);
      filter.frequency.exponentialRampToValueAtTime(
        180,
        t + 0.65
      );

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.72, t);
      noiseGain.gain.exponentialRampToValueAtTime(
        0.01,
        t + 0.75
      );

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.fxMasterGain);

      noise.start(t);
      noise.stop(t + 0.77);
    } catch {
      // Audio fallback
    }
  }

  public playGearShift() {
    if (!this.ctx || !this.fxMasterGain || this.isMuted) return;

    try {
      const t = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.exponentialRampToValueAtTime(
        75,
        t + 0.08
      );

      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        t + 0.09
      );

      osc.connect(gain);
      gain.connect(this.fxMasterGain);

      osc.start(t);
      osc.stop(t + 0.1);
    } catch {
      // Audio fallback
    }
  }

  public stopAll() {
    if (!this.ctx) return;

    const t = this.ctx.currentTime;

    this.engineGain?.gain.setTargetAtTime(0, t, 0.05);
    this.recordedEngineGain?.gain.setTargetAtTime(0, t, 0.05);
    this.windGain?.gain.setTargetAtTime(0, t, 0.05);
    this.brakeGain?.gain.setTargetAtTime(0, t, 0.05);
    this.hornGain?.gain.setTargetAtTime(0, t, 0.05);
  }
}

export const sounds = new SoundController();
