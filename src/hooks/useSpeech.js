import { useCallback, useEffect } from 'react';
import useAppStore from '../store/useAppStore';
import { voiceApi } from '../services/api';

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
const AUDIO_CACHE_LIMIT = 30;

// Module-level shared playback state so route navigation never kills active speech
const speechRuntime = {
  voices: [],
  voicesListenerBound: false,
  queue: [],
  isProcessingQueue: false,
  unlockedAudio: null,
  activeObjectUrl: null,
  audioCtx: null,
  activeBufferSource: null,
  audioCache: new Map(),
  playbackCancelled: false,
};

function getPersistentAudioElement() {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!speechRuntime.unlockedAudio) {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.playsInline = true;
    audio.setAttribute('playsinline', '');
    audio.setAttribute('webkit-playsinline', '');
    speechRuntime.unlockedAudio = audio;
  }
  return speechRuntime.unlockedAudio;
}

function ensureAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    if (!speechRuntime.audioCtx || speechRuntime.audioCtx.state === 'closed') {
      speechRuntime.audioCtx = new AudioCtx();
    }
    if (speechRuntime.audioCtx.state === 'suspended' || speechRuntime.audioCtx.state === 'interrupted') {
      speechRuntime.audioCtx.resume().catch(() => {});
    }
    return speechRuntime.audioCtx;
  } catch {
    return null;
  }
}

function base64ToUint8Array(base64) {
  const clean = base64.includes(',') ? base64.split(',').pop() : base64;
  const binary = window.atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function cacheKeyFor(text, lang) {
  const normLang = (lang || 'en').toLowerCase().split('-')[0];
  return `${normLang}|${(text || '').trim()}`;
}

export function cacheTtsAudio(text, lang, base64, format = 'audio/mpeg') {
  if (!text || !base64) return;
  const key = cacheKeyFor(text, lang);
  if (speechRuntime.audioCache.size >= AUDIO_CACHE_LIMIT && !speechRuntime.audioCache.has(key)) {
    const firstKey = speechRuntime.audioCache.keys().next().value;
    if (firstKey !== undefined) speechRuntime.audioCache.delete(firstKey);
  }
  speechRuntime.audioCache.set(key, { base64, format });
}

function loadAvailableVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const allVoices = window.speechSynthesis.getVoices() || [];
  speechRuntime.voices = allVoices.sort((a, b) => {
    const isNaturalA = a.name.includes('Natural') || a.name.includes('Google') ? 1 : 0;
    const isNaturalB = b.name.includes('Natural') || b.name.includes('Google') ? 1 : 0;
    return isNaturalB - isNaturalA;
  });
  return speechRuntime.voices;
}

function resolveSpeechVoice(voices, activeLang) {
  const norm = (activeLang || 'en').toLowerCase().split('-')[0];
  const findPrefix = (prefix) =>
    voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(prefix.toLowerCase()));

  if (norm === 'sd') {
    const voice =
      findPrefix('sd-PK') ||
      findPrefix('sd') ||
      findPrefix('ur-PK') ||
      findPrefix('ur') ||
      findPrefix('ar') ||
      findPrefix('hi') ||
      voices[0] ||
      null;
    return {
      voice,
      utteranceLang: voice?.lang && voice.lang.toLowerCase().startsWith('sd') ? voice.lang : 'sd-PK',
    };
  }

  if (norm === 'ur') {
    const voice =
      findPrefix('ur-PK') ||
      findPrefix('ur') ||
      findPrefix('hi') ||
      voices[0] ||
      null;
    return { voice, utteranceLang: 'ur-PK' };
  }

  if (norm === 'pa') {
    const voice =
      findPrefix('pa-PK') ||
      findPrefix('pa-IN') ||
      findPrefix('pa') ||
      findPrefix('ur-PK') ||
      findPrefix('hi') ||
      voices[0] ||
      null;
    return {
      voice,
      utteranceLang: voice?.lang && voice.lang.toLowerCase().startsWith('pa') ? voice.lang : 'pa-PK',
    };
  }

  if (norm === 'ps') {
    const voice =
      findPrefix('ps-AF') ||
      findPrefix('ps') ||
      findPrefix('ur-PK') ||
      findPrefix('ar') ||
      voices[0] ||
      null;
    return {
      voice,
      utteranceLang: voice?.lang && voice.lang.toLowerCase().startsWith('ps') ? voice.lang : 'ps-AF',
    };
  }

  const voice =
    voices.find((v) => v.lang === 'en-US' || v.lang === 'en-GB') ||
    findPrefix('en') ||
    voices[0] ||
    null;
  return { voice, utteranceLang: 'en-US' };
}

function chunkText(text, maxLength = 200) {
  const sentences = text.match(/[^.!?؟۔]+[.!?؟۔]+|[^.!?؟۔]+/g) || [text];
  const chunks = [];
  let currentChunk = '';

  sentences.forEach((sentence) => {
    if ((currentChunk + sentence).length > maxLength) {
      if (currentChunk) chunks.push(currentChunk.trim());
      currentChunk = sentence;
    } else {
      currentChunk += ` ${sentence}`;
    }
  });
  if (currentChunk) chunks.push(currentChunk.trim());
  return chunks;
}

/**
 * useSpeech — Navigation-safe Text-to-Speech hook using a persistent gesture-unlocked <audio>
 * element, Web Audio fallback, cached/on-demand server TTS, and browser SpeechSynthesis fallback.
 */
export function useSpeech() {
  const { isSpeaking, setIsSpeaking, language } = useAppStore();

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    loadAvailableVoices();
    if (!speechRuntime.voicesListenerBound && window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = loadAvailableVoices;
      speechRuntime.voicesListenerBound = true;
    }
  }, []);

  /**
   * Synchronously unlocks BOTH a persistent <audio> element and Web Audio AudioContext
   * inside a user click gesture so async TTS MP3 responses play reliably in Firefox.
   */
  const unlockAudio = useCallback(() => {
    const audio = getPersistentAudioElement();
    if (audio && audio.paused && !audio.dataset?.realPlaying) {
      try {
        audio.dataset.unlocking = '1';
        audio.muted = false;
        audio.volume = 1.0;
        audio.src = SILENT_WAV_DATA_URI;
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (audio.dataset.unlocking === '1') {
              try {
                audio.pause();
                audio.currentTime = 0;
              } catch {}
              audio.volume = 1.0;
              audio.muted = false;
              delete audio.dataset.unlocking;
            }
          }).catch(() => {
            audio.volume = 1.0;
            audio.muted = false;
            delete audio.dataset.unlocking;
          });
        }
      } catch {}
    }

    const ctx = ensureAudioContext();
    if (ctx) {
      try {
        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
          ctx.resume().catch(() => {});
        }
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
      } catch {}
    }
  }, []);

  const processQueue = useCallback(async (onEnded = null) => {
    if (speechRuntime.isProcessingQueue || speechRuntime.queue.length === 0) return;

    speechRuntime.isProcessingQueue = true;
    setIsSpeaking(true);

    while (speechRuntime.queue.length > 0 && !speechRuntime.playbackCancelled) {
      const { text, lang, voice } = speechRuntime.queue.shift();

      await new Promise((resolve) => {
        let done = false;
        const safetyMs = Math.min(25000, Math.max(8000, text.length * 140));
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(watchdog);
          resolve();
        };
        const watchdog = setTimeout(() => {
          console.warn('[useSpeech] SpeechSynthesis utterance watchdog expired');
          finish();
        }, safetyMs);

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 0.92;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        utterance.lang = lang;
        if (voice) utterance.voice = voice;

        utterance.onend = finish;
        utterance.onerror = (e) => {
          if (e.error !== 'interrupted' && e.error !== 'canceled') {
            console.warn('SpeechSynthesis chunk error:', e.error);
          }
          finish();
        };

        try {
          window.speechSynthesis.resume();
        } catch {}
        window.speechSynthesis.speak(utterance);
      });
    }

    speechRuntime.isProcessingQueue = false;
    setIsSpeaking(false);
    if (!speechRuntime.playbackCancelled && typeof onEnded === 'function') {
      onEnded();
    }
  }, [setIsSpeaking]);

  const stopActiveMedia = useCallback(() => {
    if (speechRuntime.activeBufferSource) {
      try {
        speechRuntime.activeBufferSource.onended = null;
        speechRuntime.activeBufferSource.stop();
        speechRuntime.activeBufferSource.disconnect();
      } catch {}
      speechRuntime.activeBufferSource = null;
    }
    const audio = speechRuntime.unlockedAudio;
    if (audio) {
      try {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        delete audio.dataset.realPlaying;
        delete audio.dataset.unlocking;
      } catch {}
    }
    if (speechRuntime.activeObjectUrl) {
      try { URL.revokeObjectURL(speechRuntime.activeObjectUrl); } catch {}
      speechRuntime.activeObjectUrl = null;
    }
  }, []);

  const cancel = useCallback(() => {
    speechRuntime.playbackCancelled = true;
    stopActiveMedia();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      speechRuntime.queue = [];
      speechRuntime.isProcessingQueue = false;
    }
    setIsSpeaking(false);
  }, [setIsSpeaking, stopActiveMedia]);

  /**
   * Plays base64 MP3 audio using the persistent gesture-unlocked <audio> element first
   * (supports 24kHz/concatenated Google MP3 cleanly in Firefox), then Web Audio, then fallback.
   */
  const playAudioBase64 = useCallback(
    (base64, format = 'audio/mpeg', onEnded = null, onErrorFallback = null) => {
      if (!base64 || typeof window === 'undefined') return false;

      cancel();
      speechRuntime.playbackCancelled = false;

      let settled = false;
      const notifyEnded = () => {
        if (settled) return;
        settled = true;
        if (!speechRuntime.playbackCancelled && typeof onEnded === 'function') {
          onEnded();
        }
      };

      const triggerFallback = () => {
        if (settled) return;
        settled = true;
        if (!speechRuntime.playbackCancelled && typeof onErrorFallback === 'function') {
          onErrorFallback();
        } else if (!speechRuntime.playbackCancelled && typeof onEnded === 'function') {
          onEnded();
        }
      };

      let bytes;
      try {
        bytes = base64ToUint8Array(base64);
      } catch (err) {
        console.warn('[useSpeech] Invalid base64 audio:', err);
        setIsSpeaking(false);
        return false;
      }

      const tryWebAudioFallback = () => {
        if (speechRuntime.playbackCancelled) return;
        const ctx = ensureAudioContext();
        if (!ctx || typeof ctx.decodeAudioData !== 'function') {
          setIsSpeaking(false);
          triggerFallback();
          return;
        }
        Promise.resolve()
          .then(() =>
            ctx.state === 'suspended' || ctx.state === 'interrupted' ? ctx.resume() : undefined
          )
          .then(() => ctx.decodeAudioData(bytes.buffer.slice(0)))
          .then((decodedBuffer) => {
            if (speechRuntime.playbackCancelled) {
              setIsSpeaking(false);
              return;
            }
            const source = ctx.createBufferSource();
            source.buffer = decodedBuffer;
            source.connect(ctx.destination);
            speechRuntime.activeBufferSource = source;
            setIsSpeaking(true);
            source.onended = () => {
              if (speechRuntime.activeBufferSource === source) {
                speechRuntime.activeBufferSource = null;
              }
              setIsSpeaking(false);
              notifyEnded();
            };
            source.start(0);
          })
          .catch((err) => {
            console.warn('[useSpeech] WebAudio fallback also failed:', err?.message || err);
            setIsSpeaking(false);
            triggerFallback();
          });
      };

      const audio = getPersistentAudioElement();
      if (audio) {
        try {
          const blob = new Blob([bytes], { type: format || 'audio/mpeg' });
          const objectUrl = URL.createObjectURL(blob);
          speechRuntime.activeObjectUrl = objectUrl;

          delete audio.dataset.unlocking;
          audio.dataset.realPlaying = '1';
          audio.muted = false;
          audio.volume = 1.0;

          const cleanupUrl = () => {
            delete audio.dataset.realPlaying;
            if (speechRuntime.activeObjectUrl === objectUrl) {
              try { URL.revokeObjectURL(objectUrl); } catch {}
              speechRuntime.activeObjectUrl = null;
            }
          };

          audio.onended = () => {
            setIsSpeaking(false);
            cleanupUrl();
            notifyEnded();
          };

          audio.onerror = () => {
            cleanupUrl();
            tryWebAudioFallback();
          };

          audio.src = objectUrl;
          audio.load();
          setIsSpeaking(true);
          audio.play().catch((err) => {
            console.warn('[useSpeech] Unlocked audio play rejected, trying WebAudio:', err?.message || err);
            cleanupUrl();
            tryWebAudioFallback();
          });
          return true;
        } catch (err) {
          console.warn('[useSpeech] Audio element setup failed:', err);
        }
      }

      tryWebAudioFallback();
      return true;
    },
    [cancel, setIsSpeaking]
  );

  /**
   * Speaks given text using browser native SpeechSynthesis (last-resort fallback).
   */
  const speak = useCallback(
    (text, targetLang = null, onEnded = null) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) {
        if (typeof onEnded === 'function') onEnded();
        return;
      }

      const activeLang = targetLang || language || 'en';

      stopActiveMedia();
      speechRuntime.playbackCancelled = false;
      window.speechSynthesis.cancel();
      speechRuntime.queue = [];
      speechRuntime.isProcessingQueue = false;

      const cleanText = text.replace(/[*_#`~]/g, '').replace(/https?:\/\/\S+/g, '').trim();
      if (!cleanText) {
        if (typeof onEnded === 'function') onEnded();
        return;
      }

      const voices = speechRuntime.voices.length > 0 ? speechRuntime.voices : loadAvailableVoices();
      const { voice: selectedVoice, utteranceLang } = resolveSpeechVoice(voices, activeLang);

      const chunks = chunkText(cleanText);
      chunks.forEach((chunk) => {
        speechRuntime.queue.push({ text: chunk, lang: utteranceLang, voice: selectedVoice });
      });

      processQueue(onEnded);
    },
    [language, processQueue, stopActiveMedia]
  );

  /**
   * Speaks text via cached or on-demand server TTS first (/api/v1/voice/tts),
   * falling back to browser SpeechSynthesis if unavailable.
   */
  const speakWithTts = useCallback(
    async (text, targetLang = null, onEnded = null) => {
      if (!text || !text.trim()) {
        if (typeof onEnded === 'function') onEnded();
        return;
      }

      unlockAudio();
      const activeLang = (targetLang || language || 'en').toLowerCase().split('-')[0];
      const fallbackBrowser = () => speak(text, activeLang, onEnded);

      const cached = speechRuntime.audioCache.get(cacheKeyFor(text, activeLang));
      if (cached?.base64) {
        playAudioBase64(cached.base64, cached.format || 'audio/mpeg', onEnded, fallbackBrowser);
        return;
      }

      try {
        const ttsText = text.trim().slice(0, 2000);
        const res = await voiceApi.synthesizeSpeech(ttsText, activeLang);
        const audioData = res?.data?.data;
        if (audioData?.base64) {
          cacheTtsAudio(text, activeLang, audioData.base64, audioData.format || 'audio/mpeg');
          playAudioBase64(
            audioData.base64,
            audioData.format || 'audio/mpeg',
            onEnded,
            fallbackBrowser
          );
          return;
        }
      } catch (err) {
        console.warn('[useSpeech] /voice/tts request failed, using SpeechSynthesis fallback:', err?.message || err);
      }

      fallbackBrowser();
    },
    [language, playAudioBase64, speak, unlockAudio]
  );

  return {
    speak,
    speakWithTts,
    playAudioBase64,
    cacheAudio: cacheTtsAudio,
    unlockAudio,
    cancel,
    isSpeaking,
    isSupported: typeof window !== 'undefined' && ('speechSynthesis' in window || typeof Audio !== 'undefined'),
  };
}

export default useSpeech;
