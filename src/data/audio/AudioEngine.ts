import { resolveAudioUrl, type AudioProvider } from './resolveUrl';

/**
 * One audio engine for the whole app, built on a single HTMLAudioElement.
 * Responsibilities: queue, repeat count, pause/resume, provider fallback and
 * classified errors. It never evaluates recitation — playback only.
 *
 * Provider chain: the licensed primary CDN first, then one fallback. A media
 * failure advances the chain automatically; `NOT_ALLOWED` (autoplay policy) is
 * never retried, because it is a gesture problem, not a source problem.
 */

export type AudioErrorCode =
  | 'NETWORK'
  | 'DECODE'
  | 'ABORTED'
  | 'NOT_ALLOWED'
  | 'UNAVAILABLE'
  | 'UNKNOWN';

export type PlayerState =
  | { status: 'idle' }
  | { status: 'loading'; verseKey: string; index: number; provider: AudioProvider }
  | {
      status: 'playing';
      verseKey: string;
      index: number;
      repeat: number;
      repeats: number;
      provider: AudioProvider;
    }
  | {
      status: 'paused';
      verseKey: string;
      index: number;
      repeat: number;
      repeats: number;
      provider: AudioProvider;
    }
  | {
      status: 'error';
      verseKey: string;
      code: AudioErrorCode;
      message: string;
      provider: AudioProvider | null;
    }
  | { status: 'finished' };

export type PlayerListener = (state: PlayerState) => void;

export interface MediaErrorLike {
  code: number;
}

export interface AudioElementLike {
  src: string;
  currentTime: number;
  preload: string;
  readonly duration: number;
  readonly error?: MediaErrorLike | null;
  play(): Promise<void>;
  pause(): void;
  addEventListener(type: 'ended' | 'error', listener: () => void): void;
  removeEventListener(type: 'ended' | 'error', listener: () => void): void;
}

const MIN_REPEATS = 1;
const MAX_REPEATS = 5;

export interface AudioEngineOptions {
  createElement?: () => AudioElementLike;
  /** Single provider (legacy); ignored when `providers` is given. */
  provider?: AudioProvider;
  /** Ordered fallback chain. Defaults to Quran CDN, then Islamic Network. */
  providers?: readonly AudioProvider[];
  resolveUrl?: (verseKey: string, provider: AudioProvider) => string;
  /** Mushaf-wide ayah number (1..6236) needed by the Islamic Network URL. */
  globalAyahNumber?: (verseKey: string) => number | undefined;
}

const MESSAGES: Record<AudioErrorCode, string> = {
  NETWORK: 'Network error while loading the audio file',
  DECODE: 'The audio file could not be decoded',
  ABORTED: 'Audio loading was aborted',
  NOT_ALLOWED: 'Playback was blocked by the browser; tap play to start',
  UNAVAILABLE: 'No audio source could provide this verse',
  UNKNOWN: 'Audio playback failed',
};

function isNotAllowedError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: string }).name === 'NotAllowedError'
  );
}

function isNotSupportedError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: string }).name === 'NotSupportedError'
  );
}

/** Map `MediaError.code` to an app error code. */
export function classifyMediaError(mediaError: MediaErrorLike | null | undefined): AudioErrorCode {
  switch (mediaError?.code) {
    case 1:
      return 'ABORTED';
    case 2:
      return 'NETWORK';
    case 3:
      return 'DECODE';
    case 4:
      return 'UNAVAILABLE';
    default:
      return 'UNKNOWN';
  }
}

export class AudioEngine {
  private readonly audio: AudioElementLike;
  private readonly providers: readonly AudioProvider[];
  private readonly resolve: (verseKey: string, provider: AudioProvider) => string;
  private readonly listeners = new Set<PlayerListener>();
  private queue: string[] = [];
  private index = 0;
  private repeats = 1;
  private repeatDone = 0;
  private providerIndex = 0;
  /** Bumped on every playback attempt; stale events/promises are ignored. */
  private attempt = 0;
  private loadedVerseKey: string | null = null;
  private state: PlayerState = { status: 'idle' };

  constructor(options: AudioEngineOptions = {}) {
    this.providers =
      options.providers ??
      (options.provider ? [options.provider] : (['quran-cdn', 'islamic-network'] as const));
    this.resolve =
      options.resolveUrl ??
      ((verseKey, provider) =>
        resolveAudioUrl(verseKey, {
          provider,
          globalAyahNumber: options.globalAyahNumber?.(verseKey),
        }));
    this.audio = options.createElement
      ? options.createElement()
      : (new Audio() as unknown as AudioElementLike);
    this.audio.preload = 'metadata';
    this.audio.addEventListener('ended', this.handleEnded);
    this.audio.addEventListener('error', this.handleError);
  }

  getState(): PlayerState {
    return this.state;
  }

  /** Which provider is currently loaded (null before the first load). */
  getProvider(): AudioProvider | null {
    return this.providers[this.providerIndex] ?? null;
  }

  subscribe(listener: PlayerListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Replace the queue; the first verse loads paused, ready to play. */
  setQueue(verseKeys: readonly string[], repeatCount = 1): void {
    if (verseKeys.length === 0) {
      this.stop();
      return;
    }
    this.queue = [...verseKeys];
    this.repeats = Math.min(MAX_REPEATS, Math.max(MIN_REPEATS, Math.round(repeatCount)));
    this.attempt += 1;
    if (this.startVerse(0)) {
      this.emit({ status: 'idle' });
    }
  }

  async play(): Promise<void> {
    const verseKey = this.queue[this.index];
    if (!verseKey) return;
    if (this.loadedVerseKey !== verseKey) {
      if (!this.startVerse(this.index)) return;
    }
    this.attempt += 1;
    const attempt = this.attempt;
    this.emit({
      status: 'loading',
      verseKey,
      index: this.index,
      provider: this.currentProvider(),
    });
    await this.tryPlay(verseKey, attempt);
  }

  private async tryPlay(verseKey: string, attempt: number): Promise<void> {
    try {
      await this.audio.play();
      if (attempt !== this.attempt) return;
      this.emit({
        status: 'playing',
        verseKey,
        index: this.index,
        repeat: this.repeatDone + 1,
        repeats: this.repeats,
        provider: this.currentProvider(),
      });
    } catch (error) {
      if (attempt !== this.attempt) return;
      if (isNotAllowedError(error)) {
        this.attempt += 1;
        this.emitError('NOT_ALLOWED', verseKey, MESSAGES.NOT_ALLOWED);
        return;
      }
      const code = isNotSupportedError(error)
        ? 'UNAVAILABLE'
        : this.audio.error
          ? classifyMediaError(this.audio.error)
          : 'NETWORK';
      this.advanceProvider(code, attempt);
    }
  }

  /**
   * Move to the next provider and retry, or emit one final classified error.
   * The attempt token guarantees a source failure is classified exactly once.
   */
  private advanceProvider(code: AudioErrorCode, attempt: number, playNext = true): void {
    if (attempt !== this.attempt) return;
    const verseKey = this.queue[this.index];
    if (!verseKey) return;
    this.attempt += 1;
    this.providerIndex += 1;

    if (this.providerIndex < this.providers.length && this.loadSource(verseKey)) {
      this.loadedVerseKey = verseKey;
      if (!playNext) return;
      const nextAttempt = this.attempt;
      this.emit({
        status: 'loading',
        verseKey,
        index: this.index,
        provider: this.currentProvider(),
      });
      void this.tryPlay(verseKey, nextAttempt);
      return;
    }

    this.providerIndex = Math.max(0, this.providers.length - 1);
    this.loadedVerseKey = null;
    this.emitError(code, verseKey, MESSAGES[code]);
  }

  private emitError(code: AudioErrorCode, verseKey: string, message: string): void {
    this.emit({
      status: 'error',
      verseKey,
      code,
      message,
      provider: this.getProvider(),
    });
  }

  pause(): void {
    if (this.state.status !== 'playing') return;
    this.audio.pause();
    this.emit({
      status: 'paused',
      verseKey: this.state.verseKey,
      index: this.state.index,
      repeat: this.state.repeat,
      repeats: this.state.repeats,
      provider: this.state.provider,
    });
  }

  async resume(): Promise<void> {
    if (this.state.status !== 'paused') return;
    this.attempt += 1;
    const attempt = this.attempt;
    this.emit({
      status: 'loading',
      verseKey: this.state.verseKey,
      index: this.state.index,
      provider: this.currentProvider(),
    });
    await this.tryPlay(this.state.verseKey, attempt);
  }

  stop(): void {
    this.audio.pause();
    this.audio.currentTime = 0;
    this.queue = [];
    this.index = 0;
    this.repeatDone = 0;
    this.providerIndex = 0;
    this.loadedVerseKey = null;
    this.attempt += 1;
    this.emit({ status: 'idle' });
  }

  /** Manual navigation; restarts the repeat cycle and the provider chain. */
  async goTo(verseKey: string): Promise<void> {
    const target = this.queue.indexOf(verseKey);
    if (target === -1) return;
    this.attempt += 1;
    if (!this.startVerse(target)) return;
    await this.play();
  }

  async next(): Promise<void> {
    if (this.index + 1 >= this.queue.length) {
      this.attempt += 1;
      this.emit({ status: 'finished' });
      return;
    }
    this.attempt += 1;
    if (!this.startVerse(this.index + 1)) return;
    await this.play();
  }

  async previous(): Promise<void> {
    if (this.index === 0) return;
    this.attempt += 1;
    if (!this.startVerse(this.index - 1)) return;
    await this.play();
  }

  destroy(): void {
    this.audio.removeEventListener('ended', this.handleEnded);
    this.audio.removeEventListener('error', this.handleError);
    this.audio.pause();
    this.listeners.clear();
  }

  /** Load the source for `verseKey` from the current provider, skipping any
   * provider whose URL cannot be built (e.g. missing global ayah number). */
  private loadSource(verseKey: string): boolean {
    while (this.providerIndex < this.providers.length) {
      const provider = this.providers[this.providerIndex]!;
      let url: string;
      try {
        url = this.resolve(verseKey, provider);
      } catch {
        this.providerIndex += 1;
        continue;
      }
      this.audio.src = url;
      this.audio.currentTime = 0;
      return true;
    }
    return false;
  }

  /** Reset repeat/provider state for a new verse and load its first source. */
  private startVerse(index: number): boolean {
    const verseKey = this.queue[index];
    if (!verseKey) return false;
    this.index = index;
    this.repeatDone = 0;
    this.providerIndex = 0;
    const ok = this.loadSource(verseKey);
    this.loadedVerseKey = ok ? verseKey : null;
    if (!ok) this.emitError('UNAVAILABLE', verseKey, MESSAGES.UNAVAILABLE);
    return ok;
  }

  private currentProvider(): AudioProvider {
    return this.providers[this.providerIndex] ?? this.providers[this.providers.length - 1]!;
  }

  private readonly handleEnded = (): void => {
    const verseKey = this.queue[this.index];
    if (!verseKey) return;
    if (this.repeatDone + 1 < this.repeats) {
      this.repeatDone += 1;
      this.audio.currentTime = 0;
      this.attempt += 1;
      const attempt = this.attempt;
      this.emit({
        status: 'loading',
        verseKey,
        index: this.index,
        provider: this.currentProvider(),
      });
      void this.tryPlay(verseKey, attempt);
      return;
    }
    if (this.index + 1 < this.queue.length) {
      void this.next();
      return;
    }
    this.attempt += 1;
    this.emit({ status: 'finished' });
  };

  private readonly handleError = (): void => {
    const verseKey = this.queue[this.index];
    if (!verseKey) return;
    const code = classifyMediaError(this.audio.error);
    const active =
      this.state.status === 'loading' ||
      this.state.status === 'playing' ||
      this.state.status === 'paused';
    if (active) {
      this.advanceProvider(code, this.attempt, true);
      return;
    }
    // Preload failed while idle: switch source silently, do not autoplay.
    this.advanceProvider(code, this.attempt, false);
  };

  private emit(state: PlayerState): void {
    this.state = state;
    for (const listener of this.listeners) listener(state);
  }
}
