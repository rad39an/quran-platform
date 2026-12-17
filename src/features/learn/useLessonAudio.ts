import { useEffect, useRef, useState } from 'react';
import { AudioEngine, type PlayerState } from '../../data/audio/AudioEngine';
import { globalAyahNumberFor } from '../../domain/quran/globalAyah';

/**
 * Thin React binding over the existing, already-tested AudioEngine. The engine
 * itself is not modified: this hook only feeds it the lesson's verse keys and
 * exposes play/pause/stop/navigation. Audio streams from the licensed CDN, so
 * listening needs a connection; reading the lesson does not.
 */

export function useLessonAudio(verseKeys: readonly string[]) {
  const engineRef = useRef<AudioEngine | null>(null);
  const [player, setPlayer] = useState<PlayerState>({ status: 'idle' });

  useEffect(() => {
    const engine = new AudioEngine({ globalAyahNumber: globalAyahNumberFor });
    engineRef.current = engine;
    const unsubscribe = engine.subscribe(setPlayer);
    engine.setQueue(verseKeys, 1);
    return () => {
      unsubscribe();
      engine.destroy();
      engineRef.current = null;
    };
  }, [verseKeys]);

  const isPlaying = player.status === 'playing';
  const isPaused = player.status === 'paused';
  const currentVerseKey =
    player.status === 'playing' || player.status === 'paused' || player.status === 'loading'
      ? player.verseKey
      : null;

  return {
    player,
    currentVerseKey,
    isPlaying,
    isPaused,
    play: () => {
      void engineRef.current?.play();
    },
    pause: () => engineRef.current?.pause(),
    resume: () => {
      void engineRef.current?.resume();
    },
    stop: () => engineRef.current?.stop(),
    /** Stop, rebuild the queue and play the lesson from its first verse. */
    restart: () => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.stop();
      engine.setQueue(verseKeys, 1);
      void engine.play();
    },
    next: () => {
      void engineRef.current?.next();
    },
    previous: () => {
      void engineRef.current?.previous();
    },
  };
}

export const AUDIO_ERROR_TEXT: Record<string, string> = {
  NETWORK: 'تعذّر تحميل ملف الصوت. تحقق من الاتصال ثم أعد المحاولة.',
  DECODE: 'تعذّر فك ترميز ملف الصوت.',
  ABORTED: 'أُلغي تحميل الصوت.',
  NOT_ALLOWED: 'منع المتصفح التشغيل التلقائي؛ اضغط «تشغيل» للبدء.',
  UNAVAILABLE: 'لا يوجد مصدر صوتي متاح لهذه الآية.',
  UNKNOWN: 'تعذّر تشغيل الصوت.',
};
