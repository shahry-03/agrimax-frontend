import { useCallback, useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import toast from 'react-hot-toast';
import useChatStore from '../store/useChatStore';
import useAppStore from '../store/useAppStore';
import { authApi } from '../services/api';
import voiceService from '../services/voiceService';
import VoiceWebSocketClient from '../services/voiceSocket';
import useSpeech from './useSpeech';
import useVoiceAction from './useVoiceAction';

// --- Constants ---
const MAX_RECORDING_DURATION_MS = 30000;
const MAX_CONTINUOUS_UTTERANCE_MS = 15000;
const MIN_AUDIO_BYTES = 400;
const VAD_SILENCE_MS = 1400;
const VAD_RMS_THRESHOLD = 0.018;
const VAD_DESKTOP_BARGE_IN_THRESHOLD = 0.045;
const VAD_DESKTOP_BARGE_IN_FRAMES = 3;
const AUDIO_BITRATE = 64000;
const AUDIO_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/aac',
];

function isAppleMobileOrSafari() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const isSafari =
    /Safari/i.test(ua) && !/Chrome|Chromium|Android|Edg|CriOS|FxiOS/i.test(ua);
  return isIOS || isSafari;
}

function isMobileDevice() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches;
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return Boolean(coarsePointer || mobileUa);
}

function shouldSkipTimeslice(mimeType) {
  const m = (mimeType || '').toLowerCase();
  return isAppleMobileOrSafari() || m.includes('mp4') || m.includes('m4a') || m.includes('aac');
}

function getSupportedMimeType() {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return '';
  if (typeof MediaRecorder.isTypeSupported !== 'function') return '';
  for (const type of AUDIO_MIME_TYPES) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      /* ignore unsupported probe */
    }
  }
  return '';
}

function createMediaRecorder(stream, mimeType) {
  const candidates = [];
  if (mimeType) {
    candidates.push({ mimeType, audioBitsPerSecond: AUDIO_BITRATE });
    candidates.push({ mimeType });
  }
  candidates.push({ audioBitsPerSecond: AUDIO_BITRATE });
  candidates.push(undefined);

  let lastErr;
  for (const opts of candidates) {
    try {
      return opts ? new MediaRecorder(stream, opts) : new MediaRecorder(stream);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('MediaRecorder could not be initialized');
}

function resolveFinalMimeType(recorderMime, preferredMime) {
  if (recorderMime && recorderMime.trim()) return recorderMime;
  if (preferredMime && preferredMime.trim()) return preferredMime;
  return isAppleMobileOrSafari() ? 'audio/mp4' : 'audio/webm';
}

async function acquireMicStream() {
  if (typeof window === 'undefined' || !navigator?.mediaDevices?.getUserMedia) {
    const insecure = typeof window !== 'undefined' && window.isSecureContext === false;
    const err = new Error(
      insecure
        ? 'Microphone requires an HTTPS connection.'
        : 'Microphone recording is not available in this browser.'
    );
    err.code = insecure ? 'INSECURE_CONTEXT' : 'MEDIA_UNAVAILABLE';
    throw err;
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (err) {
    const nonConstraintError =
      err?.name === 'NotAllowedError' ||
      err?.name === 'PermissionDeniedError' ||
      err?.name === 'NotFoundError' ||
      err?.name === 'DevicesNotFoundError';
    if (nonConstraintError) throw err;

    // Fallback for mobile drivers that reject optional audio processing constraints
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  }
}

function mapMicErrorToBilingual(err) {
  if (err?.code === 'INSECURE_CONTEXT') {
    return {
      en: 'Microphone requires HTTPS. Please open AgriMax using a secure https:// link.',
      ur: 'مائیکروفون کے لیے محفوظ HTTPS لنک درکار ہے۔ براہ کرم https:// لنک استعمال کریں۔',
    };
  }
  if (err?.code === 'MEDIA_UNAVAILABLE') {
    return {
      en: 'Microphone is unavailable in this in-app browser. Please open AgriMax in Chrome or Safari.',
      ur: 'اس براؤزر میں مائیکروفون دستیاب نہیں۔ براہ کرم Chrome یا Safari میں کھولیں۔',
    };
  }
  if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
    return {
      en: 'Microphone permission denied. Please allow microphone access in your browser settings.',
      ur: 'مائیکروفون کی اجازت نہیں ملی۔ براہ کرم براؤزر سیٹنگز میں مائیک کی اجازت دیں۔',
    };
  }
  if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
    return {
      en: 'No microphone found on this device.',
      ur: 'اس ڈیوائس پر کوئی مائیکروفون نہیں ملا۔',
    };
  }
  if (err?.name === 'NotReadableError' || err?.name === 'AbortError' || err?.name === 'TrackStartError') {
    return {
      en: 'Microphone is busy in another app or call. Close other apps and try again.',
      ur: 'مائیکروفون کسی اور ایپ یا کال میں مصروف ہے۔ دوسری ایپس بند کر کے دوبارہ کوشش کریں۔',
    };
  }
  return {
    en: `Microphone error: ${err?.message || 'Could not access audio'}`,
    ur: 'مائیکروفون دستیاب نہیں ہے۔ براہ کرم دوبارہ کوشش کریں۔',
  };
}

// Module-level push-to-talk recording singleton so multiple UI buttons share the active recorder
const recordingRuntime = {
  mediaRecorder: null,
  stream: null,
  audioChunks: [],
  mimeType: '',
  timerInterval: null,
  autoStopTimer: null,
  resolveStopPromise: null,
  pendingStopPromise: null,
  visibilityCleanupTimer: null,
  isStarting: false,
  isStopping: false,
  startedAt: 0,
  abortController: null,
  lifecycleBound: false,
};

function clearRecordingTimers() {
  if (recordingRuntime.timerInterval) {
    clearInterval(recordingRuntime.timerInterval);
    recordingRuntime.timerInterval = null;
  }
  if (recordingRuntime.autoStopTimer) {
    clearTimeout(recordingRuntime.autoStopTimer);
    recordingRuntime.autoStopTimer = null;
  }
}

function releaseMicStream() {
  if (recordingRuntime.stream) {
    recordingRuntime.stream.getTracks().forEach((track) => {
      try { track.stop(); } catch {}
    });
    recordingRuntime.stream = null;
  }
}

// Module-level continuous WS session manager so multiple useVoice() consumers stay in sync
const continuousSession = {
  client: null,
  stream: null,
  audioCtx: null,
  analyser: null,
  sourceNode: null,
  vadInterval: null,
  utteranceRecorder: null,
  utteranceChunks: [],
  isSpeakingUtterance: false,
  speechStartAt: 0,
  lastVoiceAt: 0,
  bargeInFrames: 0,
  echoCooldownUntil: 0,
  active: false,
  wsState: 'IDLE',
};

function teardownContinuousResources() {
  continuousSession.active = false;
  continuousSession.isSpeakingUtterance = false;
  continuousSession.bargeInFrames = 0;
  continuousSession.echoCooldownUntil = 0;
  if (continuousSession.vadInterval) {
    clearInterval(continuousSession.vadInterval);
    continuousSession.vadInterval = null;
  }
  if (continuousSession.utteranceRecorder && continuousSession.utteranceRecorder.state !== 'inactive') {
    try { continuousSession.utteranceRecorder.stop(); } catch {}
  }
  continuousSession.utteranceRecorder = null;
  continuousSession.utteranceChunks = [];
  if (continuousSession.sourceNode) {
    try { continuousSession.sourceNode.disconnect(); } catch {}
    continuousSession.sourceNode = null;
  }
  if (continuousSession.audioCtx) {
    try { continuousSession.audioCtx.close(); } catch {}
    continuousSession.audioCtx = null;
  }
  continuousSession.analyser = null;
  if (continuousSession.stream) {
    continuousSession.stream.getTracks().forEach((t) => {
      try { t.stop(); } catch {}
    });
    continuousSession.stream = null;
  }
  if (continuousSession.client) {
    continuousSession.client.disconnect();
    continuousSession.client = null;
  }
  continuousSession.wsState = 'IDLE';
}

function cancelActiveRecordingSilently() {
  clearRecordingTimers();
  recordingRuntime.isStarting = false;
  recordingRuntime.isStopping = false;

  const rec = recordingRuntime.mediaRecorder;
  recordingRuntime.mediaRecorder = null;
  if (rec && rec.state !== 'inactive') {
    try {
      rec.ondataavailable = null;
      rec.onstop = null;
      rec.onerror = null;
      rec.stop();
    } catch {}
  }
  releaseMicStream();
  recordingRuntime.audioChunks = [];
  recordingRuntime.mimeType = '';
  recordingRuntime.resolveStopPromise = null;
  recordingRuntime.pendingStopPromise = null;
  recordingRuntime.startedAt = 0;

  const store = useChatStore.getState();
  store.setStartingRecording(false);
  store.setRecording(false);
  store.setRecordingDuration(0);
}

export function useVoice() {
  // Shallow Store Selector
  const {
    language,
    sessionId,
    isStartingRecording,
    isRecording,
    recordingDuration,
    isProcessing,
    awaitingOtp,
    pendingPhone,
    wsState,
    continuousMode,
    awaitingConfirmation,
    setStartingRecording,
    setRecording,
    setRecordingDuration,
    setProcessing,
    setError,
    setAwaitingOtp,
    setWsState,
    setContinuousMode,
    setAwaitingConfirmation,
    addMessage,
  } = useChatStore(
    useShallow((state) => ({
      language: state.language,
      sessionId: state.sessionId,
      isStartingRecording: state.isStartingRecording,
      isRecording: state.isRecording,
      recordingDuration: state.recordingDuration,
      isProcessing: state.isProcessing,
      awaitingOtp: state.awaitingOtp,
      pendingPhone: state.pendingPhone,
      wsState: state.wsState,
      continuousMode: state.continuousMode,
      awaitingConfirmation: state.awaitingConfirmation,
      setStartingRecording: state.setStartingRecording,
      setRecording: state.setRecording,
      setRecordingDuration: state.setRecordingDuration,
      setProcessing: state.setProcessing,
      setError: state.setError,
      setAwaitingOtp: state.setAwaitingOtp,
      setWsState: state.setWsState,
      setContinuousMode: state.setContinuousMode,
      setAwaitingConfirmation: state.setAwaitingConfirmation,
      addMessage: state.addMessage,
    }))
  );

  const { login, logout } = useAppStore();
  const { speak, speakWithTts, playAudioBase64, cacheAudio, unlockAudio, cancel: cancelSpeech } = useSpeech();
  const { executeAction } = useVoiceAction();

  const [isSupported] = useState(() => {
    return (
      typeof window !== 'undefined' &&
      !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder)
    );
  });

  // Warn user on tab close during recording
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isRecording) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isRecording]);

  // Bind a single global mobile background/screen-lock mic cleanup listener
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined' || recordingRuntime.lifecycleBound) {
      return undefined;
    }
    recordingRuntime.lifecycleBound = true;

    const cleanupOnBackground = () => {
      if (recordingRuntime.stream || recordingRuntime.mediaRecorder || recordingRuntime.isStarting) {
        cancelActiveRecordingSilently();
      }
      if (continuousSession.active) {
        try {
          if (continuousSession.client?.isConnected()) {
            continuousSession.client.stopListening();
          }
        } catch {}
        cancelSpeech();
        teardownContinuousResources();
        const store = useChatStore.getState();
        store.setContinuousMode(false);
        store.setWsState('IDLE');
        store.setRecording(false);
        store.setProcessing(false);
        store.setAwaitingConfirmation(false);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (recordingRuntime.visibilityCleanupTimer) {
          clearTimeout(recordingRuntime.visibilityCleanupTimer);
          recordingRuntime.visibilityCleanupTimer = null;
        }
        return;
      }

      if (document.visibilityState === 'hidden') {
        // Mobile browsers often briefly lose focus during native mic permission prompts
        if (recordingRuntime.isStarting) return;
        if (recordingRuntime.visibilityCleanupTimer) {
          clearTimeout(recordingRuntime.visibilityCleanupTimer);
        }
        recordingRuntime.visibilityCleanupTimer = setTimeout(() => {
          recordingRuntime.visibilityCleanupTimer = null;
          if (document.visibilityState === 'hidden' && !recordingRuntime.isStarting) {
            cleanupOnBackground();
          }
        }, 1500);
      }
    };

    const handlePageHide = () => {
      if (recordingRuntime.visibilityCleanupTimer) {
        clearTimeout(recordingRuntime.visibilityCleanupTimer);
        recordingRuntime.visibilityCleanupTimer = null;
      }
      cleanupOnBackground();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      if (recordingRuntime.visibilityCleanupTimer) {
        clearTimeout(recordingRuntime.visibilityCleanupTimer);
        recordingRuntime.visibilityCleanupTimer = null;
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      recordingRuntime.lifecycleBound = false;
    };
  }, [cancelSpeech]);

  const releaseMicrophone = useCallback(() => {
    releaseMicStream();
  }, []);

  const reportError = useCallback(
    (errObj) => {
      setError(errObj);
      const currentLang = useChatStore.getState().language || language || 'en';
      const msg =
        typeof errObj === 'string'
          ? errObj
          : currentLang === 'ur'
          ? errObj?.ur || errObj?.en
          : errObj?.en || errObj?.ur;
      if (msg) {
        toast.error(msg, { id: 'voice-error-toast', duration: 4000 });
      }
    },
    [language, setError]
  );

  const requestMicPermission = useCallback(async () => {
    try {
      const stream = await acquireMicStream();
      recordingRuntime.stream = stream;
      return true;
    } catch (err) {
      console.warn('[useVoice] Mic permission error:', err);
      reportError(mapMicErrorToBilingual(err));
      return false;
    }
  }, [reportError]);

  const handleVoiceResponse = useCallback(async (response, { onPlaybackDone = null } = {}) => {
    const data = response?.data || response;
    const transcriptText = data?.transcript || '';
    const intent = data?.intent || 'UNKNOWN';
    const result = data?.result || null;
    const confidence = data?.confidence || null;
    const rawDetected = data?.detectedLanguage || data?.language || response?.detectedLanguage || response?.language || null;
    const replyLang = (rawDetected || language || 'en').toLowerCase().split('-')[0];
    const spokenText =
      data?.spokenText ||
      data?.messageLocalized ||
      response?.spokenText ||
      response?.messageLocalized ||
      (replyLang === 'ur'
        ? response?.messageUr || response?.messageEn
        : response?.messageEn || response?.messageUr);
    const serverAudio = data?.audio || response?.audio;

    // Strip bulky base64 audio before storing message in persisted chat store
    let storableData = data;
    if (data && typeof data === 'object' && 'audio' in data) {
      const { audio: _omitAudio, ...restData } = data;
      storableData = restData;
    }

    if (response?.isAudioCommand || transcriptText) {
      if (response?.isAudioCommand || response?.type === 'response') {
        addMessage({
          sender: 'user',
          text: transcriptText.trim() || (replyLang === 'ur' ? '🎤 صوتی پیغام' : '🎤 Voice Command'),
        });
      }
    }

    addMessage({
      sender: 'assistant',
      messageEn: response?.messageEn,
      messageUr: response?.messageUr,
      spokenText,
      intent,
      confidence,
      detectedLanguage: replyLang,
      result,
      data: storableData,
      success: response?.success,
    });

    if (typeof data?.awaitingConfirmation === 'boolean') {
      setAwaitingConfirmation(data.awaitingConfirmation);
    }

    // Prefer server-side synthesized TTS audio; auto-fallback to /voice/tts or browser SpeechSynthesis
    const speakFallback = () => {
      if (spokenText) {
        try {
          speakWithTts(spokenText, replyLang, onPlaybackDone);
        } catch {
          try {
            speak(spokenText, replyLang, onPlaybackDone);
          } catch {
            if (typeof onPlaybackDone === 'function') onPlaybackDone();
          }
        }
      } else if (typeof onPlaybackDone === 'function') {
        onPlaybackDone();
      }
    };

    let audioStarted = false;
    if (serverAudio?.base64) {
      if (spokenText) {
        cacheAudio(spokenText, replyLang, serverAudio.base64, serverAudio.format || 'audio/mpeg');
      }
      audioStarted = playAudioBase64(
        serverAudio.base64,
        serverAudio.format || 'audio/mpeg',
        onPlaybackDone,
        () => speak(spokenText, replyLang, onPlaybackDone)
      );
    }

    if (!audioStarted) {
      speakFallback();
    }

    if (intent === 'LOGIN' && response?.success) {
      setAwaitingOtp(true, data?.parameters?.phone || data?.parameters?.phoneNumber || '');
    }

    if (intent === 'VERIFY_OTP' && response?.success && result?.accessToken) {
      localStorage.setItem('agrimax_token', result.accessToken);
      if (result.refreshToken) {
        localStorage.setItem('agrimax_refresh_token', result.refreshToken);
      }
      const resolvedRole =
        (result.role && result.role !== 'ANONYMOUS' ? result.role : null) ||
        (data?.userRole && data.userRole !== 'ANONYMOUS' ? data.userRole : null) ||
        'FARMER';
      login(
        {
          id: result.userId,
          name: result.name || 'Farmer',
          phone: pendingPhone || result.phoneNumber || '',
          role: resolvedRole,
        },
        result.accessToken,
        result.refreshToken
      );
      setAwaitingOtp(false, '');
      toast.success(
        language === 'ur' ? 'لاگ ان کامیاب ہو گیا!' : 'Logged in successfully!',
        { icon: '🌾' }
      );
    }

    const isLogoutIntent =
      intent === 'LOGOUT' ||
      result?.loggedOut === true ||
      data?.uiAction?.params?.action === 'logout' ||
      response?.uiAction?.params?.action === 'logout';

    if (isLogoutIntent && response?.success !== false) {
      const currentRefreshToken = useAppStore.getState().refreshToken;
      authApi.logout(currentRefreshToken).catch(() => {});
      logout();
      setAwaitingOtp(false, '');
      setAwaitingConfirmation(false);
      useChatStore.getState().setOpen(false);
      if (continuousSession.active) {
        teardownContinuousResources();
        setWsState('IDLE');
        setContinuousMode(false);
      }
      toast.success(
        replyLang === 'ur' ? 'آپ کامیابی سے لاگ آؤٹ ہو گئے ہیں۔' : 'Logged out successfully!',
        { icon: '👋', id: 'voice-logout-toast' }
      );
    }

    executeAction(result, intent, data?.uiAction || response?.uiAction);
    return response;
  }, [addMessage, cacheAudio, executeAction, language, login, logout, pendingPhone, playAudioBase64, setAwaitingConfirmation, setAwaitingOtp, setContinuousMode, setWsState, speak, speakWithTts]);

  const stopRecording = useCallback(() => {
    // Unlock audio on the user's Stop tap gesture before uploading audio and receiving TTS
    unlockAudio();

    if (recordingRuntime.isStopping && recordingRuntime.pendingStopPromise) {
      return recordingRuntime.pendingStopPromise;
    }

    const stopPromise = new Promise((resolve) => {
      clearRecordingTimers();
      setRecording(false);
      setRecordingDuration(0);

      const recorder = recordingRuntime.mediaRecorder;
      const mimeType = resolveFinalMimeType(recorder?.mimeType, recordingRuntime.mimeType);

      if (!recorder || recorder.state === 'inactive') {
        const blob = new Blob(recordingRuntime.audioChunks, { type: mimeType });
        recordingRuntime.audioChunks = [];
        recordingRuntime.mimeType = '';
        recordingRuntime.mediaRecorder = null;
        recordingRuntime.isStopping = false;
        recordingRuntime.startedAt = 0;
        recordingRuntime.pendingStopPromise = null;
        releaseMicrophone();
        resolve(blob);
        return;
      }

      recordingRuntime.isStopping = true;
      let settled = false;
      const finish = (blob) => {
        if (settled) return;
        settled = true;
        recordingRuntime.isStopping = false;
        recordingRuntime.mediaRecorder = null;
        recordingRuntime.resolveStopPromise = null;
        recordingRuntime.pendingStopPromise = null;
        recordingRuntime.startedAt = 0;
        resolve(blob);
      };

      const stopSafetyTimer = setTimeout(() => {
        console.warn('[useVoice] MediaRecorder stop timeout — finalizing collected chunks');
        const fallbackBlob = new Blob(recordingRuntime.audioChunks, { type: mimeType });
        recordingRuntime.audioChunks = [];
        recordingRuntime.mimeType = '';
        releaseMicrophone();
        finish(fallbackBlob);
      }, 2500);

      recordingRuntime.resolveStopPromise = (blob) => {
        clearTimeout(stopSafetyTimer);
        finish(blob);
      };

      try {
        recorder.stop();
      } catch (err) {
        clearTimeout(stopSafetyTimer);
        console.warn('[useVoice] Error stopping recorder:', err);
        const blob = new Blob(recordingRuntime.audioChunks, { type: mimeType });
        recordingRuntime.audioChunks = [];
        recordingRuntime.mimeType = '';
        releaseMicrophone();
        finish(blob);
      }
    });

    recordingRuntime.pendingStopPromise = stopPromise;
    return stopPromise;
  }, [unlockAudio, setRecording, setRecordingDuration, releaseMicrophone]);

  const processAudio = useCallback(async (blob, preferredLangHint = null) => {
    if (!blob || blob.size === 0) return null;

    cancelSpeech();
    unlockAudio();
    setProcessing(true);
    setError(null);

    // Setup AbortController with 60s timeout guard matching backend/Caddy timeouts
    const controller = new AbortController();
    recordingRuntime.abortController = controller;
    const timeoutId = setTimeout(() => {
      if (recordingRuntime.abortController === controller) {
        controller.abort();
      }
    }, 60000);

    const hint = preferredLangHint || undefined;

    try {
      const response = await voiceService.sendAudioCommand({
        audioBlob: blob,
        sessionId,
        languageHint: hint,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response?.error === 'TIMEOUT' || response?.isTimeout) {
        toast.error(
          language === 'ur'
            ? (response?.messageUr || 'درخواست کا وقت ختم ہو گیا۔ دوبارہ کوشش کریں۔')
            : (response?.messageEn || 'Request timed out. Please try again.')
        );
        return null;
      }
      if (response?.error === 'ABORTED' || response?.isAborted) {
        return null;
      }

      if (response && response.success === false) {
        const errMsg =
          language === 'ur'
            ? response.messageUr || response.messageEn || 'آواز پر عمل نہیں ہو سکا۔'
            : response.messageEn || response.messageUr || 'Could not process voice command.';
        toast.error(errMsg, { id: 'voice-audio-err' });
      }

      if (response) response.isAudioCommand = true;
      return await handleVoiceResponse(response);
    } catch (err) {
      clearTimeout(timeoutId);
      if (err.name === 'AbortError' || err.code === 'ERR_CANCELED') {
        toast.error(
          language === 'ur'
            ? 'درخواست کا وقت ختم ہو گیا۔ دوبارہ کوشش کریں۔'
            : 'Request timed out. Please try again.'
        );
        return null;
      }
      console.error('[useVoice] Audio processing error:', err);
      reportError({
        en: 'Failed to process voice command. Please try again.',
        ur: 'کمانڈ پر عمل نہیں ہو سکا۔ دوبارہ کوشش کریں۔',
      });
    } finally {
      clearTimeout(timeoutId);
      setProcessing(false);
      if (recordingRuntime.abortController === controller) {
        recordingRuntime.abortController = null;
      }
    }
  }, [unlockAudio, cancelSpeech, handleVoiceResponse, language, sessionId, setError, reportError, setProcessing]);

  const stopAndProcessAudio = useCallback(async (preferredLangHint = null, force = false) => {
    // Ignore accidental mobile double-tap bounce right after starting recording
    if (!force && recordingRuntime.startedAt > 0 && Date.now() - recordingRuntime.startedAt < 400) {
      return null;
    }
    const blob = await stopRecording();
    if (!blob || blob.size === 0) return null;
    if (blob.size < MIN_AUDIO_BYTES) {
      toast(
        language === 'ur'
          ? 'آواز بہت مختصر تھی۔ مائیک دبا کر صاف بولیں اور پھر بند کریں۔'
          : 'Recording was too short. Tap mic, speak clearly, then tap stop.',
        { icon: '🎙️', id: 'short-audio-warn' }
      );
      return null;
    }
    return await processAudio(blob, preferredLangHint);
  }, [stopRecording, processAudio, language]);

  const startRecording = useCallback(async () => {
    const storeState = useChatStore.getState();
    if (
      recordingRuntime.isStarting ||
      recordingRuntime.isStopping ||
      storeState.isStartingRecording ||
      storeState.isRecording
    ) {
      console.warn('[useVoice] Recording already in progress');
      return false;
    }
    recordingRuntime.isStarting = true;
    setStartingRecording(true);

    try {
      // Stop active playback before opening mic (do NOT play silent audio before getUserMedia)
      cancelSpeech();
      setError(null);

      const hasMic = await requestMicPermission();
      if (!hasMic || !recordingRuntime.stream) return false;

      recordingRuntime.audioChunks = [];
      setRecordingDuration(0);

      const mimeType = getSupportedMimeType();
      recordingRuntime.mimeType = mimeType;
      const recorder = createMediaRecorder(recordingRuntime.stream, mimeType);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordingRuntime.audioChunks.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = resolveFinalMimeType(recorder.mimeType, mimeType);
        const blob = new Blob(recordingRuntime.audioChunks, { type: finalMime });
        recordingRuntime.audioChunks = [];
        recordingRuntime.mimeType = '';
        releaseMicrophone();

        if (recordingRuntime.resolveStopPromise) {
          const resolver = recordingRuntime.resolveStopPromise;
          recordingRuntime.resolveStopPromise = null;
          resolver(blob);
        }
      };

      recorder.onerror = (event) => {
        console.warn('[useVoice] MediaRecorder runtime error:', event.error);
        reportError({
          en: 'Recording error occurred. Please try again.',
          ur: 'ریکارڈنگ میں خرابی پیش آئی۔ دوبارہ کوشش کریں۔',
        });
        stopRecording();
      };

      recordingRuntime.mediaRecorder = recorder;
      if (shouldSkipTimeslice(mimeType)) {
        recorder.start();
      } else {
        recorder.start(250);
      }
      recordingRuntime.startedAt = Date.now();
      setStartingRecording(false);
      setRecording(true);

      recordingRuntime.timerInterval = setInterval(() => {
        setRecordingDuration(Math.floor((Date.now() - recordingRuntime.startedAt) / 1000));
      }, 1000);

      recordingRuntime.autoStopTimer = setTimeout(async () => {
        await stopAndProcessAudio(null, true);
      }, MAX_RECORDING_DURATION_MS);

      return true;
    } catch (err) {
      console.warn('[useVoice] Failed to start MediaRecorder:', err);
      reportError({
        en: 'Could not start audio recorder. Please try typing your command.',
        ur: 'آڈیو ریکارڈر شروع نہیں ہو سکا۔ برائے مہربانی لکھ کر کمانڈ دیں۔',
      });
      setRecording(false);
      releaseMicrophone();
      return false;
    } finally {
      recordingRuntime.isStarting = false;
      setStartingRecording(false);
    }
  }, [cancelSpeech, requestMicPermission, setError, reportError, setStartingRecording, setRecording, setRecordingDuration, stopRecording, stopAndProcessAudio, releaseMicrophone]);

  const cancelRecording = useCallback(() => {
    clearRecordingTimers();
    recordingRuntime.isStarting = false;
    recordingRuntime.isStopping = false;
    recordingRuntime.startedAt = 0;

    if (recordingRuntime.abortController) {
      recordingRuntime.abortController.abort();
      recordingRuntime.abortController = null;
    }

    const recorder = recordingRuntime.mediaRecorder;
    recordingRuntime.mediaRecorder = null;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        recorder.stop();
      } catch { /* ignore */ }
    }

    releaseMicrophone();
    recordingRuntime.audioChunks = [];
    recordingRuntime.mimeType = '';
    recordingRuntime.resolveStopPromise = null;
    recordingRuntime.pendingStopPromise = null;
    setStartingRecording(false);
    setRecording(false);
    setRecordingDuration(0);
  }, [setStartingRecording, setRecording, setRecordingDuration, releaseMicrophone]);

  const processCommand = useCallback(async (text, context = {}) => {
    if (!text?.trim()) return;

    const trimmedText = text.trim();
    cancelSpeech();
    unlockAudio();
    setProcessing(true);
    setError(null);

    // Setup AbortController with 60s timeout guard matching backend/Caddy timeouts
    const controller = new AbortController();
    recordingRuntime.abortController = controller;
    const timeoutId = setTimeout(() => {
      if (recordingRuntime.abortController === controller) {
        controller.abort();
      }
    }, 60000);

    addMessage({ sender: 'user', text: trimmedText });

    try {
      const response = await voiceService.sendTextCommand({
        transcript: trimmedText,
        sessionId,
        signal: controller.signal,
        contextPostId: context?.contextPostId,
        contextBidId: context?.contextBidId,
        contextDealId: context?.contextDealId,
      });

      clearTimeout(timeoutId);

      if (response?.error === 'TIMEOUT' || response?.isTimeout) {
        toast.error(
          language === 'ur'
            ? (response?.messageUr || 'درخواست کا وقت ختم ہو گیا۔ دوبارہ کوشش کریں۔')
            : (response?.messageEn || 'Request timed out. Please try again.')
        );
        return null;
      }
      if (response?.error === 'ABORTED' || response?.isAborted) {
        return null;
      }

      return await handleVoiceResponse(response);
    } catch (err) {
      clearTimeout(timeoutId);
      if (err.name === 'AbortError' || err.code === 'ERR_CANCELED') {
        toast.error(
          language === 'ur'
            ? 'درخواست کا وقت ختم ہو گیا۔ دوبارہ کوشش کریں۔'
            : 'Request timed out. Please try again.'
        );
        return null;
      }
      console.error('[useVoice] Text command processing error:', err);
      reportError({
        en: 'Failed to process command. Please try again.',
        ur: 'کمانڈ پر عمل نہیں ہو سکا۔ دوبارہ کوشش کریں۔',
      });
    } finally {
      clearTimeout(timeoutId);
      setProcessing(false);
      if (recordingRuntime.abortController === controller) {
        recordingRuntime.abortController = null;
      }
    }
  }, [addMessage, unlockAudio, cancelSpeech, handleVoiceResponse, language, sessionId, setError, reportError, setProcessing]);

  const stopContinuousSession = useCallback(() => {
    try {
      if (continuousSession.client?.isConnected()) {
        continuousSession.client.stopListening();
      }
    } catch {}
    cancelSpeech();
    teardownContinuousResources();
    setContinuousMode(false);
    setWsState('IDLE');
    setRecording(false);
    setProcessing(false);
    setAwaitingConfirmation(false);
  }, [cancelSpeech, setAwaitingConfirmation, setContinuousMode, setProcessing, setRecording, setWsState]);

  const interruptVoice = useCallback(() => {
    cancelSpeech();
    if (continuousSession.client?.isConnected()) {
      continuousSession.client.interrupt();
    }
  }, [cancelSpeech]);

  const cancelDialog = useCallback(() => {
    cancelSpeech();
    setAwaitingConfirmation(false);
    if (continuousSession.client?.isConnected()) {
      continuousSession.client.cancelDialog();
    }
  }, [cancelSpeech, setAwaitingConfirmation]);

  const startContinuousSession = useCallback(async (preferredLangHint = null) => {
    if (continuousSession.active) return true;
    cancelSpeech();
    // Unlock audio synchronously inside tap handler before async operations (critical on iOS Safari)
    unlockAudio();

    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
      const insecure = typeof window !== 'undefined' && window.isSecureContext === false;
      reportError(
        insecure
          ? mapMicErrorToBilingual({ code: 'INSECURE_CONTEXT' })
          : {
              en: 'Continuous voice mode is not supported in this browser.',
              ur: 'یہ براؤزر مسلسل صوتی موڈ کو سپورٹ نہیں کرتا۔',
            }
      );
      return false;
    }

    setError(null);

    try {
      const stream = await acquireMicStream();
      continuousSession.stream = stream;

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted') {
        audioCtx.resume().catch(() => {});
      }
      const sourceNode = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      sourceNode.connect(analyser);

      continuousSession.audioCtx = audioCtx;
      continuousSession.sourceNode = sourceNode;
      continuousSession.analyser = analyser;

      const client = new VoiceWebSocketClient({
        onStateChange: (nextState) => {
          continuousSession.wsState = nextState;
          setWsState(nextState);
          setProcessing(nextState === 'PROCESSING');
          setAwaitingConfirmation(nextState === 'AWAITING_CONFIRMATION');
          setRecording(
            nextState === 'LISTENING' ||
            nextState === 'CONTINUOUS_LISTENING' ||
            nextState === 'AWAITING_CONFIRMATION'
          );
          if (nextState === 'DISCONNECTED' || nextState === 'ENDED') {
            teardownContinuousResources();
            setContinuousMode(false);
            setRecording(false);
          }
        },
        onResponse: (msg) => {
          handleVoiceResponse(msg, {
            onPlaybackDone: () => {
              continuousSession.echoCooldownUntil = Date.now() + 450;
              if (continuousSession.client?.isConnected()) {
                continuousSession.client.notifyPlaybackDone();
              }
            },
          });
        },
        onError: (errMsg) => {
          const msgText =
            errMsg?.code === 'SERVER_BUSY'
              ? (language === 'ur'
                  ? 'صوتی سرور اس وقت مصروف ہے، براہ کرم تھوڑی دیر بعد کوشش کریں۔'
                  : 'Voice server is busy, please try again shortly.')
              : (errMsg?.message || (language === 'ur' ? 'صوتی رابطے میں خرابی' : 'Voice stream error'));
          if (errMsg?.code && errMsg.code !== 'EMPTY_TRANSCRIPT') {
            toast.error(msgText, { id: 'ws-voice-err' });
          }
        },
        onSessionEnd: () => {
          cancelSpeech();
          teardownContinuousResources();
          setContinuousMode(false);
          setWsState('ENDED');
          setRecording(false);
          setProcessing(false);
          setAwaitingConfirmation(false);
        },
      });

      await client.connect();
      continuousSession.client = client;
      continuousSession.active = true;
      setContinuousMode(true);

      const hint = preferredLangHint || null;
      client.startSession({
        sessionId,
        languageHint: hint,
        token: useAppStore.getState().token || null,
        continuous: true,
      });

      const mimeType = getSupportedMimeType();
      const timeDomain = new Float32Array(analyser.fftSize);
      const mobile = isMobileDevice();

      const startUtteranceRecorder = () => {
        if (!continuousSession.active || !continuousSession.stream) return;
        const rec = createMediaRecorder(continuousSession.stream, mimeType);
        continuousSession.utteranceChunks = [];
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            continuousSession.utteranceChunks.push(ev.data);
          }
        };
        rec.onstop = async () => {
          const finalMime = resolveFinalMimeType(rec.mimeType, mimeType);
          const blob = new Blob(continuousSession.utteranceChunks, { type: finalMime });
          continuousSession.utteranceChunks = [];
          if (!continuousSession.active || blob.size < MIN_AUDIO_BYTES) return;
          if (!continuousSession.client?.isConnected()) return;
          try {
            const buf = await blob.arrayBuffer();
            continuousSession.client.sendAudioChunk(buf);
            continuousSession.client.finishUtterance(finalMime, true);
          } catch (e) {
            console.warn('[useVoice] Failed to send WS utterance:', e);
          }
        };
        continuousSession.utteranceRecorder = rec;
        if (shouldSkipTimeslice(mimeType)) {
          rec.start();
        } else {
          rec.start(200);
        }
      };

      const stopUtteranceRecorder = () => {
        continuousSession.isSpeakingUtterance = false;
        const rec = continuousSession.utteranceRecorder;
        continuousSession.utteranceRecorder = null;
        if (rec && rec.state !== 'inactive') {
          try { rec.stop(); } catch {}
        }
      };

      continuousSession.vadInterval = setInterval(() => {
        if (!continuousSession.active || !continuousSession.analyser) return;
        if (continuousSession.audioCtx?.state === 'suspended' || continuousSession.audioCtx?.state === 'interrupted') {
          continuousSession.audioCtx.resume().catch(() => {});
        }
        continuousSession.analyser.getFloatTimeDomainData(timeDomain);
        let sumSq = 0;
        for (let i = 0; i < timeDomain.length; i += 1) {
          sumSq += timeDomain[i] * timeDomain[i];
        }
        const rms = Math.sqrt(sumSq / timeDomain.length);
        const now = Date.now();
        const state = continuousSession.wsState;
        const speakingNow = state === 'SPEAKING' || useAppStore.getState().isSpeaking;

        if (speakingNow || state === 'PROCESSING') {
          if (!mobile && rms > VAD_DESKTOP_BARGE_IN_THRESHOLD) {
            continuousSession.bargeInFrames += 1;
            if (continuousSession.bargeInFrames >= VAD_DESKTOP_BARGE_IN_FRAMES) {
              continuousSession.bargeInFrames = 0;
              cancelSpeech();
              continuousSession.client?.interrupt();
            }
          } else {
            continuousSession.bargeInFrames = 0;
          }
          return;
        }

        continuousSession.bargeInFrames = 0;
        if (now < continuousSession.echoCooldownUntil) return;

        if (rms > VAD_RMS_THRESHOLD) {
          continuousSession.lastVoiceAt = now;
          if (
            !continuousSession.isSpeakingUtterance &&
            (state === 'CONTINUOUS_LISTENING' || state === 'LISTENING' || state === 'AWAITING_CONFIRMATION')
          ) {
            continuousSession.isSpeakingUtterance = true;
            continuousSession.speechStartAt = now;
            startUtteranceRecorder();
          }
        } else if (continuousSession.isSpeakingUtterance) {
          const silenceDuration = now - continuousSession.lastVoiceAt;
          const totalDuration = now - continuousSession.speechStartAt;
          if (silenceDuration >= VAD_SILENCE_MS || totalDuration >= MAX_CONTINUOUS_UTTERANCE_MS) {
            stopUtteranceRecorder();
          }
        }
      }, 100);

      toast.success(
        language === 'ur' ? 'ہینڈز فری وائس موڈ آن ہو گیا' : 'Hands-free voice mode active',
        { icon: '🎙️', id: 'ws-continuous-on' }
      );
      return true;
    } catch (err) {
      console.error('[useVoice] Continuous mode error:', err);
      teardownContinuousResources();
      setContinuousMode(false);
      setWsState('IDLE');
      const isKnownMicErr =
        err?.code === 'INSECURE_CONTEXT' ||
        err?.code === 'MEDIA_UNAVAILABLE' ||
        err?.name === 'NotAllowedError' ||
        err?.name === 'PermissionDeniedError' ||
        err?.name === 'NotFoundError' ||
        err?.name === 'DevicesNotFoundError' ||
        err?.name === 'NotReadableError';
      reportError(
        isKnownMicErr
          ? mapMicErrorToBilingual(err)
          : {
              en: 'Could not start hands-free voice session.',
              ur: 'مسلسل صوتی سیشن شروع نہیں ہو سکا۔',
            }
      );
      return false;
    }
  }, [
    cancelSpeech,
    handleVoiceResponse,
    language,
    reportError,
    sessionId,
    setAwaitingConfirmation,
    setContinuousMode,
    setError,
    setProcessing,
    setRecording,
    setWsState,
    unlockAudio,
  ]);

  return {
    isSupported,
    isStartingRecording,
    isRecording,
    recordingDuration,
    isProcessing,
    awaitingOtp,
    pendingPhone,
    wsState,
    continuousMode,
    awaitingConfirmation,
    startRecording,
    stopRecording,
    stopAndProcessAudio,
    cancelRecording,
    processAudio,
    processCommand,
    startContinuousSession,
    stopContinuousSession,
    interruptVoice,
    cancelDialog,
    isListening: isRecording,
    startListening: startRecording,
    stopListening: stopAndProcessAudio,
  };
}

export default useVoice;