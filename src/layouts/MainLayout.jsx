import { useEffect, useCallback } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  HiShoppingBag,
  HiChartBar,
  HiWallet,
  HiUser,
  HiMicrophone,
  HiHome,
} from 'react-icons/hi2';
import useChatStore from '../store/useChatStore';
import Header from '../components/layout/Header';
import Sidebar from '../components/layout/Sidebar';
import AIChatPanel from '../components/AIChatPanel';
import VoiceAssistant from '../components/voice/VoiceAssistant';

const MOBILE_NAV_ITEMS = [
  { path: '/', icon: HiHome, labelUr: 'ہوم', labelEn: 'Home' },
  { path: '/marketplace', icon: HiShoppingBag, labelUr: 'مارکیٹ', labelEn: 'Market' },
  { path: '/prices', icon: HiChartBar, labelUr: 'قیمتیں', labelEn: 'Prices' },
  { path: '/wallet', icon: HiWallet, labelUr: 'والیٹ', labelEn: 'Wallet' },
  { path: '/profile', icon: HiUser, labelUr: 'پروفائل', labelEn: 'Profile' },
];

export function MainLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { language, isOpen, setOpen, toggleOpen, isRecording, isProcessing } = useChatStore();
  const isHomePage = location.pathname === '/';

  // Sync document dir & lang with Zustand language state
  useEffect(() => {
    document.documentElement.dir = language === 'ur' ? 'rtl' : 'ltr';
    document.documentElement.lang = language;
  }, [language]);

  const handleClosePopover = useCallback(() => setOpen(false), [setOpen]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans selection:bg-emerald-600 selection:text-white antialiased">
      
      {/* ── Global Top Header ── */}
      <Header />

      {/* ── Main Layout Body ── */}
      <div className="flex-1 max-w-[1600px] mx-auto w-full px-4 sm:px-6 lg:px-8">
        <div className="flex lg:grid lg:grid-cols-[260px_minmax(0,1fr)] gap-6 lg:gap-10 w-full items-start">
          
          {/* Desktop Left Navigation Sidebar (Sticky) */}
          <div className="hidden lg:block shrink-0 w-[260px] sticky top-[72px] h-[calc(100vh-72px)] pt-6">
            <Sidebar />
          </div>

          {/* Flexible Main Workspace Outlet */}
          <main className="flex-1 min-w-0 py-6 lg:py-8 pb-28 lg:pb-12">
            <Outlet />
          </main>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════
          COMPACT NON-BLOCKING FLOATING CHAT POPOVER
          ═══════════════════════════════════════════════════════════ */}
      {isOpen && (
        <div className="fixed bottom-36 lg:bottom-24 right-4 sm:right-6 z-[95] w-[320px] max-w-[calc(100vw-2rem)] h-[380px] max-h-[55vh] rounded-2xl shadow-2xl border border-slate-200 overflow-hidden bg-white animate-fade-up">
          <AIChatPanel isDrawer onClose={handleClosePopover} />
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════
          MOBILE BOTTOM NAVIGATION BAR 
          ═══════════════════════════════════════════════════════════ */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/85 backdrop-blur-xl border-t border-slate-200/80 shadow-[0_-4px_20px_-10px_rgba(0,0,0,0.1)] pb-safe">
        <div className="max-w-md mx-auto flex items-center justify-around px-2 h-16">
          {MOBILE_NAV_ITEMS.map((item) => {
            const isActive = location.pathname === item.path;
            const Icon = item.icon;

            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className={`relative flex flex-col items-center justify-center w-16 h-full gap-1 transition-all duration-300 ${
                  isActive ? 'text-emerald-600' : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <Icon className={`text-[22px] transition-transform duration-300 ${isActive ? 'scale-110' : ''}`} />
                <span className={`text-[10px] font-semibold truncate max-w-full ${isActive ? 'font-bold' : ''}`}>
                  {language === 'ur' ? item.labelUr : item.labelEn}
                </span>
                {/* Active Dot */}
                {isActive && (
                  <span className="absolute bottom-1 w-1.5 h-1.5 rounded-full bg-emerald-500 animate-scale-in" />
                )}
              </button>
            );
          })}

          {/* Center Floating Voice/Chat Action Button */}
          <button
            type="button"
            onClick={toggleOpen}
            aria-label={language === 'ur' ? 'وائس چیٹ کھولیں' : 'Open voice assistant'}
            className={`relative flex items-center justify-center w-14 h-14 -mt-8 rounded-full shadow-lg shadow-emerald-600/30 transition-all duration-300 touch-manipulation ${
              isRecording 
                ? 'bg-red-500 animate-pulse ring-4 ring-red-500/20' 
                : isProcessing 
                ? 'bg-amber-500 ring-4 ring-amber-500/20'
                : 'bg-gradient-to-br from-emerald-500 to-emerald-700 hover:scale-105 active:scale-95 ring-4 ring-white'
            }`}
          >
            <HiMicrophone className="text-2xl text-white" />
          </button>
        </div>
      </nav>

      {/* ═══════════════════════════════════════════════════════════
          FLOATING COMPACT VOICE & CHAT BUTTONS (All non-home pages)
          ═══════════════════════════════════════════════════════════ */}
      {!isHomePage && <VoiceAssistant />}
      
    </div>
  );
}

export default MainLayout;