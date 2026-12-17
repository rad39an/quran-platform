/**
 * Dev-only harness (never bundled in production: only index.html is a build
 * entry). It drives the real AudioEngine against the real licensed CDNs so the
 * player can be verified in an actual browser, not only with fake elements.
 */
import {
  AudioEngine,
  type AudioElementLike,
  type PlayerState,
} from '../data/audio/AudioEngine';
import { globalAyahNumberFor } from '../domain/quran/globalAyah';
import { resolveAudioUrl } from '../data/audio/resolveUrl';

interface LogEntry {
  t: number;
  event: string;
  data?: unknown;
}

const started = performance.now();
const log: LogEntry[] = [];
const logEl = document.getElementById('log') as HTMLPreElement;
const statusEl = document.getElementById('status') as HTMLDivElement;

function record(event: string, data?: unknown): void {
  log.push({ t: Math.round(performance.now() - started), event, data });
  (window as unknown as { __audioLog: LogEntry[] }).__audioLog = log;
  logEl.textContent = log
    .map(
      (entry) =>
        `${String(entry.t).padStart(6)}ms  ${entry.event}${
          entry.data === undefined ? '' : '  ' + JSON.stringify(entry.data)
        }`,
    )
    .join('\n');
  logEl.scrollTop = logEl.scrollHeight;
}

function describe(state: PlayerState): string {
  switch (state.status) {
    case 'playing':
    case 'paused':
      return `${state.status} — ${state.verseKey} (index ${state.index}) تكرار ${state.repeat}/${state.repeats} عبر ${state.provider}`;
    case 'loading':
      return `loading — ${state.verseKey} (index ${state.index}) عبر ${state.provider}`;
    case 'error':
      return `error — ${state.verseKey} ${state.code}: ${state.message} (${state.provider ?? '—'})`;
    case 'finished':
      return 'finished';
    default:
      return 'idle';
  }
}

const audio = new Audio() as unknown as HTMLAudioElement;
audio.preload = 'metadata';

const engine = new AudioEngine({
  createElement: () => audio as unknown as AudioElementLike,
  // Default chain: Quran CDN → Islamic Network. The fallback URL needs the
  // mushaf-wide ayah number, so the app supplies it here.
  globalAyahNumber: globalAyahNumberFor,
});

function render(extra = ''): void {
  const src = audio.currentSrc || audio.src || '—';
  statusEl.textContent = [
    `الحالة: ${describe(engine.getState())}`,
    `المزوّد الحالي: ${engine.getProvider() ?? '—'}`,
    `المصدر: ${src}`,
    `الوقت: ${audio.currentTime.toFixed(2)}s / ${
      Number.isFinite(audio.duration) ? audio.duration.toFixed(2) + 's' : '…'
    }`,
    extra,
  ]
    .filter(Boolean)
    .join('\n');
}

engine.subscribe((state) => {
  record('state', state);
  render();
});

for (const type of [
  'loadstart',
  'loadedmetadata',
  'canplay',
  'playing',
  'waiting',
  'stalled',
  'pause',
  'ended',
  'error',
] as const) {
  audio.addEventListener(type, () => {
    record(`audio:${type}`, {
      currentTime: Number(audio.currentTime.toFixed(2)),
      duration: Number.isFinite(audio.duration) ? Number(audio.duration.toFixed(2)) : null,
      currentSrc: audio.currentSrc,
      error: audio.error ? { code: audio.error.code, message: audio.error.message } : null,
    });
    render();
  });
}

// Failure laboratories: separate elements so they cannot disturb the player.
const autoAudio = new Audio() as unknown as HTMLAudioElement;
autoAudio.preload = 'metadata';
const autoEngine = new AudioEngine({
  createElement: () => autoAudio as unknown as AudioElementLike,
  resolveUrl: (verseKey, provider) =>
    provider === 'quran-cdn'
      ? 'https://audio.qurancdn.com/Alafasy/mp3/999999.mp3' // 404 on purpose
      : resolveAudioUrl(verseKey, {
          provider,
          globalAyahNumber: globalAyahNumberFor(verseKey),
        }),
});
autoEngine.subscribe((state) => record('auto-fallback:state', state));

const brokenAudio = new Audio() as unknown as HTMLAudioElement;
brokenAudio.preload = 'metadata';
const brokenEngine = new AudioEngine({
  createElement: () => brokenAudio as unknown as AudioElementLike,
  resolveUrl: () => 'https://audio.qurancdn.com/Alafasy/mp3/999999.mp3',
});
brokenEngine.subscribe((state) => record('both-fail:state', state));
brokenAudio.addEventListener('error', () =>
  record('both-fail:audio:error', { code: brokenAudio.error?.code }),
);

const bind = (id: string, handler: () => void): void => {
  document.getElementById(id)?.addEventListener('click', () => {
    record(`click:${id}`);
    handler();
  });
};

bind('btn-load', () => {
  engine.setQueue(['2:1', '2:2', '2:3'], 2);
  record('setQueue', { queue: ['2:1', '2:2', '2:3'], repeats: 2 });
  render();
});
bind('btn-play', () => void engine.play());
bind('btn-pause', () => engine.pause());
bind('btn-resume', () => void engine.resume());
bind('btn-next', () => void engine.next());
bind('btn-prev', () => void engine.previous());
bind('btn-auto-fallback', () => {
  autoEngine.setQueue(['2:1'], 1);
  void autoEngine.play();
});
bind('btn-fail', () => {
  brokenEngine.setQueue(['2:1'], 1);
  void brokenEngine.play();
});

record('harness:ready', {
  userAgent: navigator.userAgent,
  fallbackGlobalAyah: globalAyahNumberFor('2:1'),
});

type Lab = 'main' | 'auto' | 'broken';

interface HarnessApi {
  log: () => LogEntry[];
  state: () => PlayerState;
  labState: (lab?: Lab) => PlayerState;
  snapshot: () => Record<string, unknown>;
  load: (keys: string[], repeats?: number) => void;
  play: () => Promise<void>;
  pause: () => void;
  resume: () => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  autoFallback: () => Promise<PlayerState>;
  bothFail: () => Promise<PlayerState>;
  waitFor: (status: string, timeoutMs?: number, lab?: Lab) => Promise<PlayerState>;
}

const engines: Record<Lab, AudioEngine> = { main: engine, auto: autoEngine, broken: brokenEngine };

const api: HarnessApi = {
  log: () => log,
  state: () => engine.getState(),
  labState: (lab = 'main') => engines[lab].getState(),
  snapshot: () => ({
    state: engine.getState(),
    provider: engine.getProvider(),
    currentTime: audio.currentTime,
    duration: audio.duration,
    currentSrc: audio.currentSrc,
    paused: audio.paused,
    readyState: audio.readyState,
    networkState: audio.networkState,
    auto: autoEngine.getState(),
    autoSrc: autoAudio.currentSrc,
    broken: brokenEngine.getState(),
  }),
  load: (keys, repeats = 1) => {
    engine.setQueue(keys, repeats);
    record('setQueue', { keys, repeats });
    render();
  },
  play: () => engine.play(),
  pause: () => engine.pause(),
  resume: () => engine.resume(),
  next: () => engine.next(),
  previous: () => engine.previous(),
  autoFallback: async () => {
    autoEngine.setQueue(['2:1'], 1);
    await api.waitFor('playing', 25_000, 'auto');
    return autoEngine.getState();
  },
  bothFail: async () => {
    brokenEngine.setQueue(['2:1'], 1);
    await api.waitFor('error', 25_000, 'broken');
    return brokenEngine.getState();
  },
  waitFor: (status, timeoutMs = 25_000, lab = 'main') =>
    new Promise((resolve, reject) => {
      const target = engines[lab];
      if (target.getState().status === status) {
        resolve(target.getState());
        return;
      }
      const timer = setTimeout(() => {
        unsubscribe();
        reject(new Error(`timeout waiting for ${status}; now ${target.getState().status}`));
      }, timeoutMs);
      const unsubscribe = target.subscribe((state) => {
        if (state.status === status) {
          clearTimeout(timer);
          unsubscribe();
          resolve(state);
        }
      });
    }),
};

(window as unknown as { __h: HarnessApi }).__h = api;

render();
