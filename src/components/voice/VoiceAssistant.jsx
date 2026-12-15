import { useState, useMemo } from 'react';
import {
  HiMicrophone,
  HiStop,
  HiXMark,
  HiOutlineShieldCheck,
  HiChatBubbleLeftRight,
  HiSpeakerWave,
} from 'react-icons/hi2';
import { useShallow } from 'zustand/react/shallow';
import useVoice from '../../hooks/useVoice';
import useSpeech from '../../hooks/useSpeech';
import useAppStore from '../../store/useAppStore';
import useChatStore from '../../store/useChatStore';

const LANG_BADGE = {
  en: 'English',
  ur: 'اردو',
  sd: 'سنڌي',
  pa: 'پنجابی',
  ps: 'پښتو',
};

function formatDuration(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function VoiceAssistant() {
  const {
    startRecording,
    stopAndProcessAudio,
    cancelRecording,
    stopContinuousSession,
    interruptVoice,
    cancelDialog,
  } = useVoice();
  const { speakWithTts, isSpeaking, cancel: cancelSpeech } = useSpeech();
  const language = useAppStore((s) => s.language);
  const {
    messages,
    isOpen: isChatOpen,
    isStartingRecording,
    isRecording,
    recordingDuration,
    isProcessing,
    continuousMode,
    awaitingConfirmation,
    toggleOpen: toggleChatOpen,
  } = useChatStore(
    useShallow((s) => ({
      messages: s.messages,
      isOpen: s.isOpen,
      isStartingRecording: s.isStartingRecording,
      isRecording: s.isRecording,
      recordingDuration: s.recordingDuration,
      isProcessing: s.isProcessing,
      continuousMode: s.continuousMode,
      awaitingConfirmation: s.awaitingConfirmation,
      toggleOpen: s.toggleOpen,
    }))
  );

  const [dismissedMsgId, setDismissedMsgId] = useState(null);

  const latestAssistant = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if ((m.sender === 'assistant' || m.sender === 'bot') && m.id !== 'welcome-1') {
        return m;
      }
    }
    return null;
  }, [messages]);

  const replyLang = (latestAssistant?.detectedLanguage || language || 'en').toLowerCase().split('-')[0];
  const isRtlReply = replyLang === 'ur' || replyLang === 'sd' || replyLang === 'ps';
  const replyText = latestAssistant
    ? latestAssistant.spokenText ||
      (replyLang === 'ur'
        ? latestAssistant.messageUr || latestAssistant.messageEn
        : latestAssistant.messageEn || latestAssistant.messageUr)
    : '';

  const showFloatingAnswer =
    Boolean(latestAssistant && replyText) &&
    !isChatOpen &&
    !isRecording &&
    !isProcessing &&
    latestAssistant.id !== dismissedMsgId;

  const showStatusPill = !continuousMode && (isStartingRecording || isRecording || isProcessing);

  const handleToggleMic = async () => {
    if (continuousMode) {
      stopContinuousSession();
      return;
    }
    if (isProcessing || isStartingRecording) return;
    if (isRecording) {
      await stopAndProcessAudio();
    } else {
      await startRecording();
    }
  };

  const handleReplayBubble = () => {
    if (!replyText) return;
    if (isSpeaking) {
      if (continuousMode) interruptVoice();
      else cancelSpeech();
    } else {
      speakWithTts(replyText, replyLang);
    }
  };

  return (
    <div className="fixed bottom-24 lg:bottom-6 right-4 sm:right-6 z-[90] flex flex-col items-end gap-2">
      {/* ── Non-blocking Voice PIN / Confirmation Pill ── */}
      {awaitingConfirmation && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl px-3.5 py-2 shadow-lg text-xs font-bold flex items-center gap-2">
          <HiOutlineShieldCheck className="text-amber-600 text-base shrink-0" />
          <span>
            {language === 'ur'
              ? '4 ہندسوں کا وائس پن یا "ہاں تصدیق" بولیں'
              : 'Speak 4-digit Voice PIN or "yes confirm"'}
          </span>
          <button
            type="button"
            onClick={cancelDialog}
            className="px-2 py-0.5 bg-amber-200 hover:bg-amber-300 text-amber-900 rounded-lg text-[10px] font-extrabold cursor-pointer"
          >
            {language === 'ur' ? 'منسوخ' : 'Cancel'}
          </button>
        </div>
      )}

      {/* ── Compact Dismissible Spoken Answer Card ── */}
      {showFloatingAnswer && (
        <div className="w-[300px] sm:w-[320px] max-w-[calc(100vw-2rem)] bg-white/95 backdrop-blur-md border border-emerald-200 rounded-2xl p-3 shadow-xl shadow-slate-900/10 animate-fade-up">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                {LANG_BADGE[replyLang] || replyLang.toUpperCase()}
              </span>
              {isSpeaking && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600">
                  <HiSpeakerWave className="text-xs animate-pulse" />
                  <span>{language === 'ur' ? 'بول رہا ہے' : 'Speaking'}</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleReplayBubble}
                className="px-2 py-0.5 rounded-lg bg-slate-50 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-slate-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer touch-manipulation"
                title={isSpeaking ? 'Stop' : 'Listen again'}
              >
                {isSpeaking ? <HiStop className="text-xs text-red-600" /> : <HiSpeakerWave className="text-xs" />}
                <span>{isSpeaking ? (language === 'ur' ? 'روکیں' : 'Stop') : (language === 'ur' ? 'سنیں' : 'Listen')}</span>
              </button>
              <button
                type="button"
                onClick={() => setDismissedMsgId(latestAssistant.id)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Dismiss voice response"
              >
                <HiXMark className="text-xs" />
              </button>
            </div>
          </div>

          <p
            dir={isRtlReply ? 'rtl' : 'ltr'}
            className="text-xs sm:text-[13px] font-medium text-slate-800 leading-relaxed line-clamp-4 break-words"
          >
            {replyText}
          </p>

          {latestAssistant.intent === 'GET_CROP_PRICE' && latestAssistant.result?.avgPrice && (
            <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] font-bold text-emerald-700">
              <span>
                🌾 {latestAssistant.result.crop || 'Crop'}: Rs {Number(latestAssistant.result.avgPrice).toLocaleString('en-PK')}
                {latestAssistant.result.unit ? ` / ${latestAssistant.result.unit}` : ''}
              </span>
              {latestAssistant.result.minPrice != null && latestAssistant.result.maxPrice != null && (
                <span className="text-[10px] text-slate-500 font-semibold">
                  {Number(latestAssistant.result.minPrice).toLocaleString('en-PK')}–{Number(latestAssistant.result.maxPrice).toLocaleString('en-PK')}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Non-blocking Recording / Processing Status Pill ── */}
      {showStatusPill && (
        <div className="bg-white border border-slate-200 rounded-full px-3.5 py-1.5 shadow-lg flex items-center gap-2 text-xs font-bold">
          {isRecording ? (
            <>
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span className="text-red-600">
                {language === 'ur' ? 'ریکارڈنگ' : 'Listening'}
              </span>
              <span className="font-mono text-slate-700">
                {formatDuration(recordingDuration)}
              </span>
              <button
                type="button"
                onClick={cancelRecording}
                className="p-0.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Cancel recording"
              >
                <HiXMark className="text-sm" />
              </button>
            </>
          ) : (
            <>
              <div className="w-3.5 h-3.5 border-2 border-emerald-200 border-t-emerald-600 rounded-full animate-spin" />
              <span className="text-emerald-700">
                {isStartingRecording
                  ? language === 'ur' ? 'مائیک شروع ہو رہا ہے...' : 'Starting mic...'
                  : language === 'ur' ? 'تجزیہ ہو رہا ہے...' : 'Thinking...'}
              </span>
            </>
          )}
        </div>
      )}

      {continuousMode && (isSpeaking || isProcessing) && (
        <button
          type="button"
          onClick={interruptVoice}
          className="px-3 py-1.5 rounded-full bg-slate-900/90 hover:bg-slate-800 text-white text-xs font-bold shadow-lg cursor-pointer"
        >
          {language === 'ur' ? '⚡ روکیں (Interrupt)' : '⚡ Interrupt'}
        </button>
      )}

      {/* ── Compact Matched-Size Chat + Microphone Buttons ── */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={toggleChatOpen}
          aria-label={isChatOpen ? 'Close AI chat' : 'Open AI chat'}
          title={isChatOpen ? (language === 'ur' ? 'چیٹ بند کریں' : 'Close chat') : (language === 'ur' ? 'ایگری میکس چیٹ' : 'AgriMax Chat')}
          className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center shadow-lg border transition-all duration-200 cursor-pointer active:scale-95 ${
            isChatOpen
              ? 'bg-slate-800 text-white border-slate-700 hover:bg-slate-900'
              : 'bg-white text-emerald-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50'
          }`}
        >
          {isChatOpen ? (
            <HiXMark className="text-xl sm:text-2xl" />
          ) : (
            <>
              <HiChatBubbleLeftRight className="text-xl sm:text-2xl" />
              <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white" />
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleToggleMic}
          disabled={!continuousMode && (isProcessing || isStartingRecording)}
          aria-label="Talk to AgriMax voice assistant"
          title={
            isRecording
              ? (language === 'ur' ? 'ریکارڈنگ روکیں' : 'Stop recording')
              : (language === 'ur' ? 'مائیک سے بات کریں' : 'Talk to AgriMax')
          }
          className={`hidden lg:flex relative w-14 h-14 rounded-full items-center justify-center text-white shadow-lg transition-all duration-200 cursor-pointer select-none touch-manipulation active:scale-95 ${
            continuousMode
              ? 'bg-gradient-to-br from-teal-600 to-emerald-700 border border-emerald-400 ring-4 ring-emerald-500/30'
              : isRecording
              ? 'bg-gradient-to-br from-red-600 to-red-700 border border-red-400 ring-4 ring-red-500/30 scale-105'
              : isStartingRecording || isProcessing
              ? 'bg-gradient-to-br from-amber-500 to-amber-600 border border-amber-400 cursor-wait opacity-90'
              : 'bg-gradient-to-br from-[#065F38] to-[#0B854D] hover:from-[#054E2E] hover:to-[#096B3E] border border-emerald-400/30 hover:scale-105'
          }`}
        >
          {isRecording ? (
            <HiStop className="text-xl sm:text-2xl animate-pulse" />
          ) : isStartingRecording || isProcessing ? (
            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          ) : (
            <HiMicrophone className="text-xl sm:text-2xl" />
          )}
        </button>
      </div>
    </div>
  );
}
