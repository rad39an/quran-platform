import { describe, expect, it } from 'vitest';
import {
  AudioEngine,
  classifyMediaError,
  type AudioElementLike,
  type PlayerState,
} from '../src/data/audio/AudioEngine';

class FakeAudio implements AudioElementLike {
  src = '';
  currentTime = 0;
  preload = '';
  duration = 10;
  played: string[] = [];
  paused = false;
  failWith: Error | null = null;
  error: { code: number } | null = null;
  private listeners = new Map<string, Set<() => void>>();

  async play(): Promise<void> {
    if (this.failWith) throw this.failWith;
    this.played.push(this.src);
    this.paused = false;
  }

  pause(): void {
    this.paused = true;
  }

  addEventListener(type: 'ended' | 'error', listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: 'ended' | 'error', listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: 'ended' | 'error', code?: number): void {
    if (type === 'error') this.error = code === undefined ? null : { code };
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

const flush = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

function setup(options: {
  providers?: readonly ('quran-cdn' | 'islamic-network')[];
  global?: (key: string) => number | undefined;
} = {}): { audio: FakeAudio; engine: AudioEngine; states: PlayerState[] } {
  const audio = new FakeAudio();
  const engine = new AudioEngine({
    createElement: () => audio,
    providers: options.providers ?? ['quran-cdn', 'islamic-network'],
    globalAyahNumber: options.global ?? (() => 8),
    resolveUrl: (verseKey, provider) => `${provider}:${verseKey}`,
  });
  const states: PlayerState[] = [];
  engine.subscribe((state) => states.push(state));
  return { audio, engine, states };
}

describe('AudioEngine', () => {
  it('plays the queue with repeats, then reports finished', async () => {
    const { audio, engine, states } = setup();
    engine.setQueue(['2:1', '2:2'], 2);
    await engine.play();
    expect(audio.played).toEqual(['quran-cdn:2:1']);

    audio.emit('ended');
    await flush();
    expect(audio.played).toEqual(['quran-cdn:2:1', 'quran-cdn:2:1']);

    audio.emit('ended');
    await flush();
    expect(audio.played).toEqual(['quran-cdn:2:1', 'quran-cdn:2:1', 'quran-cdn:2:2']);

    audio.emit('ended');
    await flush();
    expect(audio.played).toEqual([
      'quran-cdn:2:1',
      'quran-cdn:2:1',
      'quran-cdn:2:2',
      'quran-cdn:2:2',
    ]);

    audio.emit('ended');
    await flush();
    expect(engine.getState()).toEqual({ status: 'finished' });
    expect(states.some((state) => state.status === 'playing')).toBe(true);
  });

  it('pauses and resumes from the same position', async () => {
    const { audio, engine } = setup();
    engine.setQueue(['2:1'], 1);
    await engine.play();
    audio.currentTime = 3.5;
    engine.pause();
    expect(engine.getState().status).toBe('paused');
    expect(audio.paused).toBe(true);

    await engine.resume();
    expect(audio.currentTime).toBe(3.5);
    expect(engine.getState().status).toBe('playing');
    expect(audio.played).toEqual(['quran-cdn:2:1', 'quran-cdn:2:1']);
  });

  it('classifies a blocked autoplay as NOT_ALLOWED and does not try a fallback', async () => {
    const { audio, engine } = setup();
    const error = new Error('blocked');
    error.name = 'NotAllowedError';
    audio.failWith = error;
    engine.setQueue(['2:1'], 1);
    await engine.play();
    const state = engine.getState();
    expect(state.status).toBe('error');
    if (state.status === 'error') expect(state.code).toBe('NOT_ALLOWED');
    expect(audio.played).toEqual([]);
    expect(audio.src).toBe('quran-cdn:2:1');
  });

  it('switches to the fallback provider automatically when the primary fails', async () => {
    const { audio, engine } = setup();
    engine.setQueue(['2:1'], 1);
    await engine.play();
    expect(audio.played).toEqual(['quran-cdn:2:1']);

    audio.emit('error', 4); // MEDIA_ERR_SRC_NOT_SUPPORTED
    await flush();

    expect(audio.played).toEqual(['quran-cdn:2:1', 'islamic-network:2:1']);
    const state = engine.getState();
    expect(state.status).toBe('playing');
    if (state.status === 'playing') expect(state.provider).toBe('islamic-network');
  });

  it('keeps a single UNAVAILABLE error when both providers fail', async () => {
    const { audio, engine, states } = setup();
    engine.setQueue(['2:1'], 1);
    await engine.play();

    audio.emit('error', 4);
    await flush();
    audio.emit('error', 4);
    await flush();

    const errors = states.filter((state) => state.status === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ status: 'error', code: 'UNAVAILABLE' });
    expect(states.some((state) => state.status === 'error' && state.code === 'NETWORK')).toBe(
      false,
    );
  });

  it('classifies a decode failure as DECODE, not NETWORK', async () => {
    const { audio, engine, states } = setup({ providers: ['quran-cdn'] });
    engine.setQueue(['2:1'], 1);
    await engine.play();

    audio.emit('error', 3); // MEDIA_ERR_DECODE
    await flush();

    expect(engine.getState()).toMatchObject({ status: 'error', code: 'DECODE' });
    expect(states.filter((state) => state.status === 'error')).toHaveLength(1);
  });

  it('classifies a network media failure as NETWORK', async () => {
    const { audio, engine } = setup({ providers: ['quran-cdn'] });
    engine.setQueue(['2:1'], 1);
    await engine.play();
    audio.emit('error', 2); // MEDIA_ERR_NETWORK
    await flush();
    expect(engine.getState()).toMatchObject({ status: 'error', code: 'NETWORK' });
  });

  it('does not retry a NOT_ALLOWED play rejection on the fallback', async () => {
    const { audio, engine } = setup();
    const error = new Error('gesture required');
    error.name = 'NotAllowedError';
    audio.failWith = error;
    engine.setQueue(['2:1'], 1);
    await engine.play();
    expect(audio.played).toEqual([]);
    expect(engine.getState()).toMatchObject({ status: 'error', code: 'NOT_ALLOWED' });
  });

  it('skips the fallback when the fallback URL cannot be built', async () => {
    const audio = new FakeAudio();
    const engine = new AudioEngine({
      createElement: () => audio,
      providers: ['quran-cdn', 'islamic-network'],
      resolveUrl: (_verseKey, provider) => {
        if (provider === 'islamic-network') {
          throw new Error('globalAyahNumber is required');
        }
        return 'primary';
      },
    });
    engine.setQueue(['2:1'], 1);
    await engine.play();
    audio.emit('error', 4);
    await flush();
    expect(engine.getState()).toMatchObject({ status: 'error', code: 'UNAVAILABLE' });
    expect(audio.played).toEqual(['primary']);
  });

  it('treats NotSupportedError from play() as UNAVAILABLE', async () => {
    const { audio, engine } = setup({ providers: ['quran-cdn'] });
    const error = new Error('no supported source');
    error.name = 'NotSupportedError';
    audio.failWith = error;
    engine.setQueue(['2:1'], 1);
    await engine.play();
    expect(engine.getState()).toMatchObject({ status: 'error', code: 'UNAVAILABLE' });
  });

  it('navigates forward and backward, resetting the provider chain', async () => {
    const { audio, engine } = setup();
    engine.setQueue(['2:1', '2:2', '2:3'], 1);
    await engine.play();
    audio.emit('error', 4);
    await flush();
    expect(audio.played.at(-1)).toBe('islamic-network:2:1');

    await engine.next();
    expect(audio.played.at(-1)).toBe('quran-cdn:2:2');
    expect(engine.getState()).toMatchObject({ status: 'playing', verseKey: '2:2' });

    await engine.previous();
    expect(audio.played.at(-1)).toBe('quran-cdn:2:1');
    expect(engine.getState()).toMatchObject({ status: 'playing', verseKey: '2:1' });
  });

  it('resets to idle and clears the queue on stop', async () => {
    const { audio, engine } = setup();
    engine.setQueue(['2:1', '2:2'], 3);
    await engine.play();
    engine.stop();
    expect(engine.getState()).toEqual({ status: 'idle' });
    expect(audio.paused).toBe(true);
    await engine.play();
    expect(audio.played).toEqual(['quran-cdn:2:1']);
  });

  it('maps MediaError codes explicitly', () => {
    expect(classifyMediaError({ code: 1 })).toBe('ABORTED');
    expect(classifyMediaError({ code: 2 })).toBe('NETWORK');
    expect(classifyMediaError({ code: 3 })).toBe('DECODE');
    expect(classifyMediaError({ code: 4 })).toBe('UNAVAILABLE');
    expect(classifyMediaError(null)).toBe('UNKNOWN');
  });
});
