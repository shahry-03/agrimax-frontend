import { useCallback, useRef, useEffect, useState } from 'react';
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
const VAD_SILENCE_MS = 1400;
const VAD_RMS_THRESHOLD = 0.018;
const AUDIO_BITRATE = 64000; // ✅ Improved from 16000 for better STT accuracy
const AUDIO_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4',
  'audio/aac',
];

function getSupportedMimeType() {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return '';
  for (const type of AUDIO_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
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
  active: false,
  wsState: 'IDLE',
};

function teardownContinuousResources() {
  continuousSession.active = false;
  continuousSession.isSpeakingUtterance = false;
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
    continuousSession.stream.getTracks().forEach((t) => t.stop());
    continuousSession.stream = null;
  }
  if (continuousSession.client) {
    continuousSession.client.disconnect();
    continuousSession.client = null;
  }
  continuousSession.wsState = 'IDLE';
}

export function useVoice() {
  // Refs
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const timerIntervalRef = useRef(null);
  const autoStopTimerRef = useRef(null);
  const resolveStopPromiseRef = useRef(null);
  
  // ✅ NEW: Race condition guards
  const isStartingRef = useRef(false);
  const abortControllerRef = useRef(null);

  // Shallow Store Selector
  const {
    language,
    sessionId,
    isRecording,
    recordingDuration,
    isProcessing,
    awaitingOtp,
    pendingPhone,
    wsState,
    continuousMode,
    awaitingConfirmation,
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
      isRecording: state.isRecording,
      recordingDuration: state.recordingDuration,
      isProcessing: state.isProcessing,
      awaitingOtp: state.awaitingOtp,
      pendingPhone: state.pendingPhone,
      wsState: state.wsState,
      continuousMode: state.continuousMode,
      awaitingConfirmation: state.awaitingConfirmation,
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

  // ✅ NEW: Warn user on tab close during recording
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

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (autoStopTimerRef.current) clearTimeout(autoStopTimerRef.current);
      // NOTE: Do not abort abortControllerRef on component unmount to prevent cutting
      // the TCP pipe while backend STT/LLM/TTS is processing (prevents Broken pipe).
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop(); } catch { /* ignore */ }
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const releaseMicrophone = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const requestMicPermission = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError({
        en: 'Microphone recording is not supported in this browser.',
        ur: 'یہ براؤزر مائیکروفون ریکارڈنگ کو سپورٹ نہیں کرتا۔',
      });
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;
      return true;
    } catch (err) {
      console.warn('[useVoice] Mic permission error:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setError({
          en: 'Microphone permission denied. Please allow in browser settings.',
          ur: 'مائیکروفون کی اجازت نہیں ملی۔ براؤزر سیٹنگز میں اجازت دیں۔',
        });
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setError({
          en: 'No microphone found. Please connect a microphone.',
          ur: 'کوئی مائیکروفون نہیں ملا۔ برائے مہربانی مائیکروفون منسلک کریں۔',
        });
      } else {
        setError({
          en: `Microphone error: ${err.message || 'Could not access audio'}`,
          ur: 'مائیکروفون دستیاب نہیں ہے۔',
        });
      }
      return false;
    }
  }, [setError]);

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
    unlockAudio();
    return new Promise((resolve) => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      if (autoStopTimerRef.current) {
        clearTimeout(autoStopTimerRef.current);
        autoStopTimerRef.current = null;
      }

      setRecording(false);

      const recorder = mediaRecorderRef.current;
      const mimeType = getSupportedMimeType() || 'audio/webm';

      if (!recorder || recorder.state === 'inactive') {
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];
        releaseMicrophone();
        resolve(blob);
        return;
      }

      resolveStopPromiseRef.current = resolve;

      try {
        recorder.stop();
      } catch (err) {
        console.warn('[useVoice] Error stopping recorder:', err);
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];
        releaseMicrophone();
        resolve(blob);
      }
    });
  }, [unlockAudio, setRecording, releaseMicrophone]);

  const processAudio = useCallback(async (blob, preferredLangHint = null) => {
    if (!blob || blob.size === 0) return null;

    unlockAudio();
    cancelSpeech();
    setProcessing(true);
    setError(null);

    // ⚡ Setup AbortController with 60s timeout guard matching backend/Caddy timeouts
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = setTimeout(() => {
      if (abortControllerRef.current === controller) {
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
      setError({
        en: 'Failed to process voice command. Please try again.',
        ur: 'کمانڈ پر عمل نہیں ہو سکا۔ دوبارہ کوشش کریں۔',
      });
    } finally {
      clearTimeout(timeoutId);
      setProcessing(false);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [unlockAudio, cancelSpeech, handleVoiceResponse, language, sessionId, setError, setProcessing]);

  const stopAndProcessAudio = useCallback(async (preferredLangHint = null) => {
    const blob = await stopRecording();
    if (blob && blob.size > 0) {
      return await processAudio(blob, preferredLangHint);
    }
    return null;
  }, [stopRecording, processAudio]);

  const startRecording = useCallback(async () => {
    // ✅ NEW: Race condition guard - prevent double-click starting 2 recorders
    if (isStartingRef.current || isRecording) {
      console.warn('[useVoice] Recording already in progress');
      return false;
    }
    isStartingRef.current = true;

    try {
      unlockAudio();
      cancelSpeech();
      setError(null);

      const hasMic = await requestMicPermission();
      if (!hasMic || !streamRef.current) return false;

      audioChunksRef.current = [];
      setRecordingDuration(0);

      const mimeType = getSupportedMimeType();
      const options = { audioBitsPerSecond: AUDIO_BITRATE }; // ✅ Improved bitrate
      if (mimeType) options.mimeType = mimeType;

      const recorder = new MediaRecorder(streamRef.current, options);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: finalMime });
        audioChunksRef.current = [];
        releaseMicrophone();

        if (resolveStopPromiseRef.current) {
          resolveStopPromiseRef.current(blob);
          resolveStopPromiseRef.current = null;
        }
      };

      recorder.onerror = (event) => {
        console.warn('[useVoice] MediaRecorder runtime error:', event.error);
        setError({
          en: 'Recording error occurred. Please try again.',
          ur: 'ریکارڈنگ میں خرابی پیش آئی۔ دوبارہ کوشش کریں۔',
        });
        stopRecording();
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);

      const startTime = Date.now();
      timerIntervalRef.current = setInterval(() => {
        setRecordingDuration(Math.floor((Date.now() - startTime) / 1000));
      }, 1000);

      autoStopTimerRef.current = setTimeout(async () => {
        await stopAndProcessAudio();
      }, MAX_RECORDING_DURATION_MS);

      return true;
    } catch (err) {
      console.warn('[useVoice] Failed to start MediaRecorder:', err);
      setError({
        en: 'Could not start audio recorder. Please try typing your command.',
        ur: 'آڈیو ریکارڈر شروع نہیں ہو سکا۔ برائے مہربانی لکھ کر کمانڈ دیں۔',
      });
      setRecording(false);
      releaseMicrophone();
      return false;
    } finally {
      isStartingRef.current = false; // ✅ Always reset
    }
  }, [unlockAudio, cancelSpeech, requestMicPermission, setError, setRecording, setRecordingDuration, stopRecording, stopAndProcessAudio, releaseMicrophone, isRecording]);

  const cancelRecording = useCallback(() => {
    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    if (autoStopTimerRef.current) clearTimeout(autoStopTimerRef.current);

    // ✅ NEW: Abort any in-flight request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop(); } catch { /* ignore */ }
    }

    releaseMicrophone();
    audioChunksRef.current = [];
    resolveStopPromiseRef.current = null;
    setRecording(false);
    setRecordingDuration(0);
  }, [setRecording, setRecordingDuration, releaseMicrophone]);

  const processCommand = useCallback(async (text, context = {}) => {
    if (!text?.trim()) return;

    const trimmedText = text.trim();
    unlockAudio();
    cancelSpeech();
    setProcessing(true);
    setError(null);

    // ⚡ Setup AbortController with 60s timeout guard matching backend/Caddy timeouts
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = setTimeout(() => {
      if (abortControllerRef.current === controller) {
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
      setError({
        en: 'Failed to process command. Please try again.',
        ur: 'کمانڈ پر عمل نہیں ہو سکا۔ دوبارہ کوشش کریں۔',
      });
    } finally {
      clearTimeout(timeoutId);
      setProcessing(false);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [addMessage, unlockAudio, cancelSpeech, handleVoiceResponse, language, sessionId, setError, setProcessing]);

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
    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
      setError({
        en: 'Continuous voice mode is not supported in this browser.',
        ur: 'یہ براؤزر مسلسل صوتی موڈ کو سپورٹ نہیں کرتا۔',
      });
      return false;
    }

    cancelSpeech();
    setError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      continuousSession.stream = stream;

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx();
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

      const startUtteranceRecorder = () => {
        if (!continuousSession.active || !continuousSession.stream) return;
        const options = { audioBitsPerSecond: AUDIO_BITRATE };
        if (mimeType) options.mimeType = mimeType;
        const rec = new MediaRecorder(continuousSession.stream, options);
        continuousSession.utteranceChunks = [];
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            continuousSession.utteranceChunks.push(ev.data);
          }
        };
        rec.onstop = async () => {
          const finalMime = rec.mimeType || mimeType || 'audio/webm';
          const blob = new Blob(continuousSession.utteranceChunks, { type: finalMime });
          continuousSession.utteranceChunks = [];
          if (!continuousSession.active || blob.size === 0) return;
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
        rec.start(200);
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
        continuousSession.analyser.getFloatTimeDomainData(timeDomain);
        let sumSq = 0;
        for (let i = 0; i < timeDomain.length; i += 1) {
          sumSq += timeDomain[i] * timeDomain[i];
        }
        const rms = Math.sqrt(sumSq / timeDomain.length);
        const now = Date.now();
        const state = continuousSession.wsState;

        if (rms > VAD_RMS_THRESHOLD) {
          continuousSession.lastVoiceAt = now;
          // Barge-in if AI is speaking or processing
          if (state === 'SPEAKING' || state === 'PROCESSING') {
            cancelSpeech();
            continuousSession.client?.interrupt();
            return;
          }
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
      setError({
        en: 'Could not start hands-free voice session.',
        ur: 'مسلسل صوتی سیشن شروع نہیں ہو سکا۔',
      });
      return false;
    }
  }, [
    cancelSpeech,
    handleVoiceResponse,
    language,
    sessionId,
    setAwaitingConfirmation,
    setContinuousMode,
    setError,
    setProcessing,
    setRecording,
    setWsState,
  ]);

  return {
    isSupported,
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