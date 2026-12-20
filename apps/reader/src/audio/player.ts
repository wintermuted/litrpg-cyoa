import { MUSIC, SOUND_EFFECTS, type Cue } from './catalog';
import type { AudioSettings } from './audioSettings';

const FADE = 1.5;
const CUE_SPACING = 0.12;

/** The music track that is playing. */
interface Playing {
  /** The track id in {@link MUSIC}. */
  track: string;
  /** The looping source playing the track. */
  source: AudioBufferSourceNode;
  /** The gain node that fades the track in and out. */
  gain: GainNode;
}

/**
 * Plays looping music and one-shot effects with the Web Audio API. Files load on first use.
 * Missing files, decode failures and blocked autoplay are silent: every sound duplicates
 * information the reader already shows as text.
 */
export class AudioPlayer {
  private ctx?: AudioContext;
  private musicBus?: GainNode;
  private effectsBus?: GainNode;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private playing?: Playing;
  private wanted: string | null = null;
  private settings: AudioSettings = { enabled: false, music: 0, effects: 0 };

  /**
   * Creates a player with sound turned off until {@link AudioPlayer.setSettings} is called.
   *
   * @param baseUrl - The URL prefix for audio file paths, ending in `/`.
   */
  constructor(private readonly baseUrl: string) {}

  /** Call from user gestures so browsers that block autoplay can start the context. */
  readonly unlock = () => {
    if (this.settings.enabled && !document.hidden && this.ctx?.state === 'suspended')
      void this.ctx.resume().catch(() => undefined);
  };

  private readonly onVisibility = () => {
    if (!this.ctx) return;
    if (document.hidden) void this.ctx.suspend().catch(() => undefined);
    else this.unlock();
  };

  /**
   * Applies new sound settings: changes volumes, and starts or stops music to match.
   * Turning sound off stops music at once and suspends the audio context.
   */
  setSettings(settings: AudioSettings) {
    this.settings = settings;
    if (!settings.enabled) {
      this.stopMusic(0);
      if (this.ctx?.state === 'running') void this.ctx.suspend().catch(() => undefined);
      return;
    }
    const ctx = this.context();
    if (!ctx) return;
    this.musicBus!.gain.setTargetAtTime(settings.music, ctx.currentTime, 0.05);
    this.effectsBus!.gain.setTargetAtTime(settings.effects, ctx.currentTime, 0.05);
    this.unlock();
    void this.syncMusic();
  }

  /**
   * Sets the music track to play, cross-fading from the current one. Plays only while sound
   * is enabled.
   *
   * @param track - A track id in {@link MUSIC}, or `null` for silence. Unknown ids are silent.
   */
  setMusic(track: string | null) {
    this.wanted = track;
    void this.syncMusic();
  }

  /** Plays sound effects in order, slightly staggered, if sound is enabled. */
  play(cues: Cue[]) {
    if (!this.settings.enabled || !cues.length) return;
    const ctx = this.context();
    if (!ctx) return;
    cues.forEach((cue, index) => {
      void this.load(SOUND_EFFECTS[cue].file).then((buffer) => {
        if (!buffer || !this.settings.enabled) return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(this.effectsBus!);
        source.start(ctx.currentTime + index * CUE_SPACING);
      });
    });
  }

  /** Stops music, stops listening for visibility changes and closes the audio context. */
  dispose() {
    this.stopMusic(0);
    document.removeEventListener('visibilitychange', this.onVisibility);
    void this.ctx?.close().catch(() => undefined);
    this.ctx = undefined;
  }

  private context(): AudioContext | undefined {
    if (this.ctx) return this.ctx;
    const Context =
      window.AudioContext ??
      (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return undefined;
    try {
      const ctx = new Context();
      this.musicBus = ctx.createGain();
      this.effectsBus = ctx.createGain();
      this.musicBus.gain.value = this.settings.music;
      this.effectsBus.gain.value = this.settings.effects;
      this.musicBus.connect(ctx.destination);
      this.effectsBus.connect(ctx.destination);
      document.addEventListener('visibilitychange', this.onVisibility);
      this.ctx = ctx;
      return ctx;
    } catch {
      return undefined;
    }
  }

  private load(file: string): Promise<AudioBuffer | null> {
    let buffer = this.buffers.get(file);
    if (!buffer) {
      buffer = fetch(`${this.baseUrl}${file}`)
        .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject()))
        .then((data) => this.ctx!.decodeAudioData(data))
        .catch(() => {
          // Allow a later retry, for example after reconnecting.
          this.buffers.delete(file);
          return null;
        });
      this.buffers.set(file, buffer);
    }
    return buffer;
  }

  private async syncMusic() {
    const track = this.settings.enabled ? this.wanted : null;
    if (this.playing?.track === track) return;
    if (!track || !Object.hasOwn(MUSIC, track)) {
      this.stopMusic(FADE);
      return;
    }
    const ctx = this.context();
    if (!ctx) return;
    const buffer = await this.load(MUSIC[track].file);
    const current = this.settings.enabled ? this.wanted : null;
    if (!buffer || current !== track || this.playing?.track === track) return;
    this.stopMusic(FADE);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + FADE);
    gain.connect(this.musicBus!);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start();
    this.playing = { track, source, gain };
  }

  private stopMusic(fade: number) {
    const playing = this.playing;
    if (!playing || !this.ctx) return;
    this.playing = undefined;
    const now = this.ctx.currentTime;
    playing.gain.gain.cancelScheduledValues(now);
    playing.gain.gain.setValueAtTime(playing.gain.gain.value, now);
    playing.gain.gain.linearRampToValueAtTime(0, now + fade);
    try {
      playing.source.stop(now + fade);
    } catch {
      // Already stopped.
    }
  }
}
