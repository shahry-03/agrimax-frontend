import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import toast from 'react-hot-toast';
import {
  HiOutlineUser,
  HiOutlineShieldCheck,
  HiOutlinePhone,
  HiOutlineIdentification,
  HiOutlineGlobeAlt,
  HiOutlineMoon,
  HiOutlineSun,
  HiOutlineBell,
  HiOutlineBellSlash,
  HiOutlineClipboardDocument,
  HiOutlineCheck,
  HiOutlineArrowPath,
  HiOutlineArrowRightOnRectangle,
  HiOutlineMicrophone,
  HiOutlineQuestionMarkCircle,
  HiOutlineExclamationTriangle,
  HiOutlinePencilSquare,
  HiOutlineXMark,
  HiOutlineSparkles,
  HiOutlineDocumentText,
  HiOutlineKey,
  HiOutlineComputerDesktop,
  HiOutlineTrash,
  HiOutlineEnvelope,
  HiOutlineLockClosed,
  HiOutlineCpuChip,
  HiOutlinePlusCircle,
} from 'react-icons/hi2';
import useAppStore from '../store/useAppStore';
import { authApi, userApi, ragApi } from '../services/api';

const ROLE_META = {
  FARMER: { emoji: '🌾', en: 'Farmer', ur: 'کسان' },
  BUYER: { emoji: '💼', en: 'Buyer', ur: 'خریدار' },
  ADMIN: { emoji: '🛡️', en: 'Admin', ur: 'ایڈمن' },
  DELIVERY: { emoji: '🚚', en: 'Delivery', ur: 'ڈلیوری' },
};

function parseUserAgent(ua) {
  if (!ua) return 'Unknown device';
  if (ua.includes('Chrome') && !ua.includes('Edg')) return 'Chrome Browser';
  if (ua.includes('Firefox')) return 'Firefox Browser';
  if (ua.includes('Safari') && !ua.includes('Chrome')) return 'Safari Browser';
  if (ua.includes('Edg')) return 'Edge Browser';
  if (ua.includes('curl')) return 'CLI / API Client';
  return ua.slice(0, 32);
}

// ── Voice command examples (human-friendly, no tech codes) ──
const FARMER_VOICE_COMMANDS = [
  {
    icon: '🌾',
    titleEn: 'Check crop prices',
    titleUr: 'فصل کی قیمت دیکھیں',
    exampleEn: '"What is today\'s wheat price?"',
    exampleUr: '"آج گندم کی قیمت کیا ہے؟"',
  },
  {
    icon: '💰',
    titleEn: 'Sell your crop',
    titleUr: 'اپنی فصل بیچیں',
    exampleEn: '"Sell 50 kg wheat for 3000"',
    exampleUr: '"50 کلو گندم 3000 میں بیچنی ہے"',
  },
  {
    icon: '👛',
    titleEn: 'Check your wallet',
    titleUr: 'اپنا والیٹ دیکھیں',
    exampleEn: '"Show my wallet balance"',
    exampleUr: '"میرا والیٹ بیلنس دکھاؤ"',
  },
  {
    icon: '🧠',
    titleEn: 'Get farming advice',
    titleUr: 'زرعی مشورہ حاصل کریں',
    exampleEn: '"Give me fertilizer advice for cotton"',
    exampleUr: '"کپاس کے لیے کھاد کا مشورہ دو"',
  },
  {
    icon: '🧭',
    titleEn: 'Navigate the app',
    titleUr: 'ایپ میں جائیں',
    exampleEn: '"Open marketplace"',
    exampleUr: '"مارکیٹ کھولو"',
  },
];

const BUYER_VOICE_COMMANDS = [
  {
    icon: '🌾',
    titleEn: 'Check crop prices',
    titleUr: 'فصل کی قیمت دیکھیں',
    exampleEn: '"What is today\'s wheat price?"',
    exampleUr: '"آج گندم کی قیمت کیا ہے؟"',
  },
  {
    icon: '👛',
    titleEn: 'Check your wallet',
    titleUr: 'اپنا والیٹ دیکھیں',
    exampleEn: '"Show my wallet balance"',
    exampleUr: '"میرا والیٹ بیلنس دکھاؤ"',
  },
  {
    icon: '🏷️',
    titleEn: 'View your bids',
    titleUr: 'اپنی بولیاں دیکھیں',
    exampleEn: '"Show my bids"',
    exampleUr: '"میری بولیاں دکھاؤ"',
  },
  {
    icon: '📦',
    titleEn: 'Check your orders & deals',
    titleUr: 'اپنے سودے اور آرڈرز دیکھیں',
    exampleEn: '"Check my orders"',
    exampleUr: '"میرے آرڈرز دکھاؤ"',
  },
  {
    icon: '🧭',
    titleEn: 'Navigate the app',
    titleUr: 'ایپ میں جائیں',
    exampleEn: '"Open marketplace"',
    exampleUr: '"مارکیٹ کھولو"',
  },
];

// ── Avatar options ──
const AVATAR_EMOJIS = ['💼', '🧑‍💼', '👩‍💼', '👨‍🌾', '👩‍🌾', '🧑‍🌾', '🧕', '🌱'];

// ── Logout confirmation modal ──
function LogoutConfirmModal({ isOpen, onClose, onConfirm, isUrdu }) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 animate-fade-in">
      <div
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl motion-safe:animate-fade-up">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
          aria-label="Close"
        >
          <HiOutlineXMark className="text-lg" />
        </button>

        <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-4 mx-auto">
          <HiOutlineExclamationTriangle className="text-2xl" />
        </div>

        <h2 className="text-lg font-bold text-slate-800 text-center mb-2">
          {isUrdu ? 'لاگ آؤٹ کریں؟' : 'Sign out?'}
        </h2>
        <p className="text-sm text-slate-500 text-center leading-relaxed mb-6">
          {isUrdu
            ? 'آپ کو دوبارہ لاگ ان کرنا ہوگا۔ آپ کا ڈیٹا محفوظ رہے گا۔'
            : "You'll need to sign in again. Your data is safe."}
        </p>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-bold transition-colors cursor-pointer"
          >
            {isUrdu ? 'منسوخ' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-bold transition-colors cursor-pointer active:scale-95"
          >
            {isUrdu ? 'ہاں، لاگ آؤٹ' : 'Yes, Sign Out'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Edit Profile Modal ──
function EditProfileModal({ isOpen, onClose, onSave, currentName, currentAvatar, defaultAvatar = '👨‍🌾', isUrdu }) {
  const [name, setName] = useState(currentName || '');
  const [avatar, setAvatar] = useState(currentAvatar || defaultAvatar);

  // Reset when opened
  useEffect(() => {
    if (isOpen) {
      setName(currentName || '');
      setAvatar(currentAvatar || defaultAvatar);
    }
  }, [isOpen, currentName, currentAvatar, defaultAvatar]);

  if (!isOpen) return null;

  const handleSave = () => {
    if (!name.trim()) {
      toast.error(isUrdu ? 'نام درکار ہے' : 'Name is required', { id: 'prof-name-req' });
      return;
    }
    onSave({ name: name.trim(), avatar });
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 animate-fade-in">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl motion-safe:animate-fade-up">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
          aria-label="Close"
        >
          <HiOutlineXMark className="text-lg" />
        </button>

        <h2 className="text-lg font-bold text-slate-800 mb-5 flex items-center gap-2">
          <HiOutlinePencilSquare className="text-emerald-600" />
          {isUrdu ? 'پروفائل میں ترمیم' : 'Edit Profile'}
        </h2>

        {/* Avatar selector */}
        <div className="mb-4">
          <label className="text-xs font-bold text-slate-700 block mb-2">
            {isUrdu ? 'اپنا اوتار منتخب کریں' : 'Choose your avatar'}
          </label>
          <div className="flex flex-wrap gap-2">
            {AVATAR_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => setAvatar(emoji)}
                className={`w-12 h-12 rounded-xl text-2xl transition-all cursor-pointer ${
                  avatar === emoji
                    ? 'bg-emerald-100 border-2 border-emerald-500 scale-110'
                    : 'bg-slate-50 border border-slate-200 hover:border-emerald-300'
                }`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>

        {/* Name input */}
        <div className="mb-5">
          <label htmlFor="profile-name" className="text-xs font-bold text-slate-700 block mb-2">
            {isUrdu ? 'آپ کا نام' : 'Your Name'}
          </label>
          <input
            id="profile-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder={isUrdu ? 'اپنا نام لکھیں' : 'Enter your name'}
            className={`w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10 transition-all ${
              isUrdu ? 'urdu-text text-right' : ''
            }`}
            dir={isUrdu ? 'rtl' : 'ltr'}
          />
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-bold transition-colors cursor-pointer"
          >
            {isUrdu ? 'منسوخ' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition-colors cursor-pointer active:scale-95"
          >
            {isUrdu ? 'محفوظ کریں' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const navigate = useNavigate();
  const {
    user,
    isAuthenticated,
    refreshToken,
    logout,
    sessionId,
    resetSessionId,
    language,
    setLanguage,
    updateUser,
  } = useAppStore(
    useShallow((s) => ({
      user: s.user,
      isAuthenticated: s.isAuthenticated,
      refreshToken: s.refreshToken,
      logout: s.logout,
      sessionId: s.sessionId,
      resetSessionId: s.resetSessionId,
      language: s.language,
      setLanguage: s.setLanguage,
      updateUser: s.updateUser, // ← Agar store mein nahi hai to gracefully skip hoga
    }))
  );

  const isUrdu = language === 'ur';
  const userRole = (user?.role || 'FARMER').toUpperCase();
  const canUse2Fa = isAuthenticated && (userRole === 'BUYER' || userRole === 'ADMIN');

  // Local state
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [sessionCopied, setSessionCopied] = useState(false);

  // 2FA state
  const [twoFaStatus, setTwoFaStatus] = useState(null);
  const [twoFaLoading, setTwoFaLoading] = useState(false);
  const [setupData, setSetupData] = useState(null);
  const [enableCode, setEnableCode] = useState('');
  const [backupCodes, setBackupCodes] = useState(null);
  const [showDisableModal, setShowDisableModal] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');

  // Active sessions state
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  // Persistent AI Memory (RAG) state
  const [ragStats, setRagStats] = useState(null);
  const [ragDocs, setRagDocs] = useState([]);
  const [ragLoading, setRagLoading] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const fetchRagMemory = useCallback(async () => {
    if (!isAuthenticated) return;
    setRagLoading(true);
    try {
      const [statsRes, docsRes] = await Promise.allSettled([
        ragApi.getStats(),
        ragApi.listDocuments('USER'),
      ]);
      if (statsRes.status === 'fulfilled') setRagStats(statsRes.value.data?.data || null);
      if (docsRes.status === 'fulfilled') setRagDocs(docsRes.value.data?.data || []);
    } finally {
      setRagLoading(false);
    }
  }, [isAuthenticated]);

  const fetchSecurityData = useCallback(async () => {
    if (!isAuthenticated) return;
    setSessionsLoading(true);
    userApi.listSessions()
      .then((res) => setSessions(res.data?.data || []))
      .catch(() => {})
      .finally(() => setSessionsLoading(false));

    if (canUse2Fa) {
      setTwoFaLoading(true);
      userApi.get2faStatus()
        .then((res) => setTwoFaStatus(res.data?.data || null))
        .catch(() => {})
        .finally(() => setTwoFaLoading(false));
    }
  }, [isAuthenticated, canUse2Fa]);

  useEffect(() => {
    fetchSecurityData();
    fetchRagMemory();
  }, [fetchSecurityData, fetchRagMemory]);
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => {
    try {
      return localStorage.getItem('agrimax_notifications') !== 'false';
    } catch { return true; }
  });
  const [darkModeEnabled, setDarkModeEnabled] = useState(() => {
    try {
      return localStorage.getItem('agrimax_dark_mode') === 'true';
    } catch { return false; }
  });

  // ── Handlers ──
  const handleLogoutClick = useCallback(() => {
    setShowLogoutModal(true);
  }, []);

  const handleLogoutConfirm = useCallback(() => {
    authApi.logout(refreshToken).catch(() => {});
    logout();
    setShowLogoutModal(false);
    toast.success(
      isUrdu ? 'کامیابی سے لاگ آؤٹ ہو گئے' : 'Signed out successfully',
      { icon: '👋', id: 'prof-logout' }
    );
    navigate('/');
  }, [logout, navigate, isUrdu, refreshToken]);

  const handleStart2FaSetup = async () => {
    setTwoFaLoading(true);
    try {
      const res = await userApi.setup2fa();
      setSetupData(res.data?.data || null);
      setEnableCode('');
      setBackupCodes(null);
    } catch (err) {
      toast.error(err?.friendlyMessage?.[language] || 'Could not start 2FA setup');
    } finally {
      setTwoFaLoading(false);
    }
  };

  const handleEnable2Fa = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(enableCode.trim())) {
      toast.error(isUrdu ? '6 ہندسوں کا کوڈ درج کریں' : 'Enter a 6-digit code');
      return;
    }
    setTwoFaLoading(true);
    try {
      const res = await userApi.enable2fa({ code: enableCode.trim() });
      const data = res.data?.data;
      setBackupCodes(data?.backupCodes || []);
      setTwoFaStatus({ enabled: true, backupCodesRemaining: (data?.backupCodes || []).length });
      toast.success(isUrdu ? '2FA فعال ہو گیا!' : '2FA enabled! Save your backup codes.');
    } catch (err) {
      toast.error(err?.friendlyMessage?.[language] || 'Invalid 6-digit code');
    } finally {
      setTwoFaLoading(false);
    }
  };

  const handleDisable2Fa = async (e) => {
    e.preventDefault();
    if (!disablePassword || !/^\d{6}$/.test(disableCode.trim())) {
      toast.error(isUrdu ? 'پاس ورڈ اور 6 ہندسوں کا کوڈ درج کریں' : 'Enter password and 6-digit code');
      return;
    }
    setTwoFaLoading(true);
    try {
      await userApi.disable2fa({ password: disablePassword, code: disableCode.trim() });
      setShowDisableModal(false);
      setDisablePassword('');
      setDisableCode('');
      toast.success(isUrdu ? '2FA غیر فعال ہو گیا۔ دوبارہ لاگ ان کریں۔' : '2FA disabled. All sessions logged out.');
      logout();
      navigate('/login');
    } catch (err) {
      toast.error(err?.friendlyMessage?.[language] || 'Failed to disable 2FA');
    } finally {
      setTwoFaLoading(false);
    }
  };

  const handleRevokeSession = async (id) => {
    try {
      await userApi.revokeSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      toast.success(isUrdu ? 'سیشن ختم کر دیا گیا' : 'Session revoked');
    } catch (err) {
      toast.error(err?.friendlyMessage?.[language] || 'Failed to revoke session');
    }
  };

  const handleRevokeAllOther = async () => {
    if (!window.confirm(isUrdu ? 'موجودہ کے علاوہ تمام سیشنز ختم کریں؟' : 'Revoke all other active sessions?')) return;
    try {
      await userApi.revokeAllExceptCurrent();
      setSessions((prev) => prev.filter((s) => s.current));
      toast.success(isUrdu ? 'دیگر تمام سیشنز ختم کر دیے گئے' : 'All other sessions revoked');
    } catch (err) {
      toast.error(err?.friendlyMessage?.[language] || 'Failed to revoke sessions');
    }
  };

  const handleAddRagNote = async (e) => {
    e.preventDefault();
    if (!noteContent.trim()) return;
    setSavingNote(true);
    try {
      await ragApi.ingestDocument({
        title: noteTitle.trim() || (isUrdu ? 'ذاتی زرعی نوٹ' : 'Personal Context Note'),
        content: noteContent.trim(),
        scope: 'USER',
        sourceType: 'USER_FACT',
        language,
      });
      setNoteTitle('');
      setNoteContent('');
      toast.success(isUrdu ? 'AI یادداشت میں محفوظ ہو گیا!' : 'Saved to persistent AI memory!');
      fetchRagMemory();
    } catch (err) {
      toast.error(err?.friendlyMessage?.[language] || 'Could not save context note');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteRagDoc = async (docId) => {
    try {
      await ragApi.deleteDocument(docId);
      setRagDocs((prev) => prev.filter((d) => d.id !== docId));
      toast.success(isUrdu ? 'یادداشت حذف ہو گئی' : 'Memory removed');
      fetchRagMemory();
    } catch (err) {
      toast.error(err?.friendlyMessage?.[language] || 'Could not delete memory');
    }
  };

  const handleClearRagMemory = async () => {
    if (!window.confirm(isUrdu ? 'کیا آپ AI کی تمام گفتگو اور یادداشت صاف کرنا چاہتے ہیں؟' : 'Clear all your AI conversation memory?')) return;
    try {
      await ragApi.clearMemory();
      toast.success(isUrdu ? 'AI یادداشت صاف ہو گئی' : 'AI memory cleared');
      fetchRagMemory();
    } catch (err) {
      toast.error(err?.friendlyMessage?.[language] || 'Could not clear memory');
    }
  };

  const handleCopySession = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(sessionId);
      setSessionCopied(true);
      toast.success(
        isUrdu ? 'سیشن ID کاپی ہو گئی' : 'Session ID copied',
        { icon: '📋', id: 'prof-copy-session' }
      );
      setTimeout(() => setSessionCopied(false), 2000);
    } catch {
      toast.error(
        isUrdu ? 'کاپی نہیں ہو سکی' : 'Failed to copy',
        { id: 'prof-copy-fail' }
      );
    }
  }, [sessionId, isUrdu]);

  const handleResetSession = useCallback(() => {
    resetSessionId();
    toast.success(
      isUrdu ? 'نیا سیشن بن گیا' : 'New session created',
      { icon: '🔄', id: 'prof-reset-session' }
    );
  }, [resetSessionId, isUrdu]);

  const handleToggleNotifications = useCallback(() => {
    setNotificationsEnabled((prev) => {
      const next = !prev;
      try { localStorage.setItem('agrimax_notifications', String(next)); } catch { /* ignore */ }
      toast.success(
        next
          ? (isUrdu ? 'اطلاعات آن ہو گئیں' : 'Notifications enabled')
          : (isUrdu ? 'اطلاعات بند ہو گئیں' : 'Notifications disabled'),
        { icon: next ? '🔔' : '🔕', id: 'prof-notif' }
      );
      return next;
    });
  }, [isUrdu]);

  const handleToggleDarkMode = useCallback(() => {
    setDarkModeEnabled((prev) => {
      const next = !prev;
      try { localStorage.setItem('agrimax_dark_mode', String(next)); } catch { /* ignore */ }
      toast.success(
        next
          ? (isUrdu ? 'ڈارک موڈ آن' : 'Dark mode ON')
          : (isUrdu ? 'لائٹ موڈ آن' : 'Light mode ON'),
        { icon: next ? '🌙' : '☀️', id: 'prof-dark' }
      );
      return next;
    });
  }, [isUrdu]);

  const handleEditProfileSave = useCallback(({ name, avatar }) => {
    if (updateUser) {
      updateUser({ name, avatar });
    } else {
      // Fallback: update localStorage user directly
      try {
        const existing = JSON.parse(localStorage.getItem('agrimax_user') || '{}');
        localStorage.setItem('agrimax_user', JSON.stringify({ ...existing, name, avatar }));
      } catch { /* ignore */ }
    }
    setShowEditModal(false);
    toast.success(
      isUrdu ? 'پروفائل اپڈیٹ ہو گئی' : 'Profile updated',
      { icon: '✅', id: 'prof-updated' }
    );
  }, [updateUser, isUrdu]);

  // ── Display values ──
  const roleInfo = ROLE_META[userRole] || ROLE_META.FARMER;
  const displayName = user?.name || (isUrdu ? roleInfo.ur : roleInfo.en);
  const displayAvatar = user?.avatar || roleInfo.emoji;
  const userPhone = user?.phone || user?.phoneNumber || '—';
  const userEmail = user?.email || '—';
  const isVerified = Boolean(user?.emailVerified || user?.isVerified || user?.verified);

  const stats = useMemo(() => ({
    memberSince: user?.createdAt
      ? new Date(user.createdAt).toLocaleDateString(isUrdu ? 'ur-PK' : 'en-PK', {
          month: 'short', year: 'numeric',
        })
      : (isUrdu ? 'حال ہی میں' : 'Recently'),
  }), [user, isUrdu]);

  return (
    <div
      dir={isUrdu ? 'rtl' : 'ltr'}
      className="w-full max-w-3xl mx-auto pb-10 space-y-5 motion-safe:animate-fade-up"
    >
      {/* ═══════════════ HEADER / PROFILE CARD ═══════════════ */}
      <div className="relative overflow-hidden bg-gradient-to-br from-emerald-600 via-emerald-700 to-emerald-800 rounded-3xl p-6 sm:p-8 shadow-xl shadow-emerald-500/20">
        <div className="absolute -right-8 -top-8 w-40 h-40 bg-white/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-8 -bottom-8 w-32 h-32 bg-amber-300/10 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row items-center gap-5 text-center sm:text-start">
          {/* Avatar */}
          <div className="relative shrink-0">
            <div className="w-24 h-24 rounded-[1.75rem] bg-white/20 backdrop-blur-sm border-2 border-white/30 flex items-center justify-center text-5xl shadow-lg">
              {displayAvatar}
            </div>
            {isVerified && (
              <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-emerald-400 border-2 border-white flex items-center justify-center shadow-md">
                <HiOutlineCheck className="text-white text-sm" />
              </div>
            )}
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0">
            <h1 className={`text-2xl sm:text-3xl font-black text-white tracking-tight truncate ${isUrdu ? 'urdu-text' : ''}`}>
              {displayName}
            </h1>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mt-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 text-[11px] font-bold text-white uppercase tracking-wider">
                <HiOutlineShieldCheck className="text-sm" />
                {isUrdu ? roleInfo.ur : roleInfo.en}
                {isVerified ? (isUrdu ? ' · تصدیق شدہ' : ' · Verified') : ''}
              </span>
              {isAuthenticated && user?.phone && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 text-[11px] font-bold text-white">
                  <HiOutlinePhone className="text-sm" />
                  <span dir="ltr">{userPhone}</span>
                </span>
              )}
              {isAuthenticated && user?.email && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 text-[11px] font-bold text-white">
                  <HiOutlineEnvelope className="text-sm" />
                  <span dir="ltr">{userEmail}</span>
                </span>
              )}
            </div>
            {isAuthenticated && (
              <p className="text-emerald-100 text-xs mt-2 font-medium">
                {isUrdu ? 'رکنیت:' : 'Member since:'} {stats.memberSince}
              </p>
            )}
          </div>

          {/* Edit / Auth button */}
          {isAuthenticated ? (
            <button
              type="button"
              onClick={() => setShowEditModal(true)}
              className="shrink-0 px-4 py-2.5 bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/30 text-white rounded-xl text-sm font-bold transition-all flex items-center gap-2 cursor-pointer active:scale-95"
            >
              <HiOutlinePencilSquare className="text-base" />
              <span>{isUrdu ? 'ترمیم' : 'Edit'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="shrink-0 px-5 py-2.5 bg-white text-emerald-700 hover:bg-emerald-50 rounded-xl text-sm font-bold shadow-md transition-all cursor-pointer active:scale-95"
            >
              🔑 {isUrdu ? 'لاگ ان' : 'Sign In'}
            </button>
          )}
        </div>
      </div>

      {/* ═══════════════ GUEST PROMPT ═══════════════ */}
      {!isAuthenticated && (
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl p-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-700 flex items-center justify-center shrink-0">
              <HiOutlineUser className="text-lg" />
            </div>
            <div className="flex-1">
              <h2 className="font-bold text-amber-900 text-sm">
                {isUrdu ? 'مہمان صارف' : 'Guest Mode'}
              </h2>
              <p className="text-amber-700 text-xs mt-1 leading-relaxed">
                {isUrdu
                  ? 'والیٹ، فصل فروخت، اور پروفائل محفوظ کرنے کے لیے لاگ ان کریں۔'
                  : 'Sign in to access wallet, sell crops, and save your profile.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════ ACCOUNT INFO (if authenticated) ═══════════════ */}
      {isAuthenticated && (
        <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-1">
          <h2 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
            <HiOutlineIdentification className="text-emerald-600 text-lg" />
            {isUrdu ? 'اکاؤنٹ کی تفصیلات' : 'Account Details'}
          </h2>

          <InfoRow
            label={isUrdu ? 'فون نمبر' : 'Phone Number'}
            value={<span dir="ltr">{userPhone}</span>}
            icon={<HiOutlinePhone className="text-sm" />}
          />
          {user?.email && (
            <InfoRow
              label={isUrdu ? 'ای میل' : 'Email'}
              value={<span dir="ltr">{userEmail}</span>}
              icon={<HiOutlineEnvelope className="text-sm" />}
            />
          )}
          <InfoRow
            label={isUrdu ? 'صارف ID' : 'User ID'}
            value={
              <span className="font-mono text-xs truncate" title={user?.id}>
                {user?.id ? String(user.id).slice(0, 16) + (String(user.id).length > 16 ? '…' : '') : '—'}
              </span>
            }
            icon={<HiOutlineIdentification className="text-sm" />}
          />
          <InfoRow
            label={isUrdu ? 'اکاؤنٹ کی قسم' : 'Account Role'}
            value={
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase tracking-wide">
                <HiOutlineShieldCheck className="text-xs" />
                {userRole}{isVerified ? (isUrdu ? ' · تصدیق شدہ' : ' · Verified') : ''}
              </span>
            }
            icon={<HiOutlineShieldCheck className="text-sm" />}
          />
          {user?.preferredMode && (
            <InfoRow
              label={isUrdu ? 'ترجیحی موڈ' : 'Preferred UX Mode'}
              value={user.preferredMode}
              icon={<HiOutlineSparkles className="text-sm" />}
            />
          )}
        </section>
      )}

      {/* ═══════════════ 2FA SECURITY (BUYER / ADMIN) ═══════════════ */}
      {canUse2Fa && (
        <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center">
                <HiOutlineKey className="text-lg" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-800">
                  {isUrdu ? 'دو مرحلہ تصدیق (2FA)' : 'Two-Factor Authentication (2FA)'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {twoFaStatus?.enabled
                    ? (isUrdu
                        ? `فعال — باقی بیک اپ کوڈز: ${twoFaStatus.backupCodesRemaining ?? 0}`
                        : `Enabled · Backup codes remaining: ${twoFaStatus.backupCodesRemaining ?? 0}`)
                    : (isUrdu
                        ? 'Google Authenticator کے ساتھ اضافی سیکیورٹی'
                        : 'Protect your account with an authenticator app')}
                </p>
              </div>
            </div>

            {twoFaStatus?.enabled ? (
              <button
                type="button"
                disabled={twoFaLoading}
                onClick={() => setShowDisableModal(true)}
                className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold cursor-pointer"
              >
                {isUrdu ? '2FA بند کریں' : 'Disable 2FA'}
              </button>
            ) : (
              <button
                type="button"
                disabled={twoFaLoading}
                onClick={handleStart2FaSetup}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-sm"
              >
                {twoFaLoading ? '...' : (isUrdu ? '2FA فعال کریں' : 'Enable 2FA')}
              </button>
            )}
          </div>
        </section>
      )}

      {/* ═══════════════ ACTIVE SESSIONS ═══════════════ */}
      {isAuthenticated && (
        <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <HiOutlineComputerDesktop className="text-emerald-600 text-lg" />
              {isUrdu ? 'فعال لاگ ان سیشنز' : 'Active Login Sessions'}
            </h2>
            <div className="flex items-center gap-2">
              {sessions.filter((s) => !s.current).length > 0 && (
                <button
                  type="button"
                  onClick={handleRevokeAllOther}
                  className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-[11px] font-bold cursor-pointer"
                >
                  {isUrdu ? 'دیگر تمام سیشن ختم کریں' : 'Revoke All Other'}
                </button>
              )}
              <button
                type="button"
                onClick={fetchSecurityData}
                disabled={sessionsLoading}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                title={isUrdu ? 'تازہ کریں' : 'Refresh'}
              >
                <HiOutlineArrowPath className={`text-sm ${sessionsLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {sessionsLoading && sessions.length === 0 ? (
            <p className="text-xs text-slate-400">{isUrdu ? 'لوڈ ہو رہا ہے...' : 'Loading sessions...'}</p>
          ) : sessions.length === 0 ? (
            <p className="text-xs text-slate-400">{isUrdu ? 'کوئی فعال سیشن نہیں ملا' : 'No active sessions found'}</p>
          ) : (
            <div className="space-y-2">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800 truncate">{parseUserAgent(s.userAgent)}</span>
                      {s.current && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                          {isUrdu ? 'موجودہ' : 'Current'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5" dir="ltr">
                      IP: {s.ipAddress || 'unknown'} · Last used:{' '}
                      {s.lastUsedAt ? new Date(s.lastUsedAt).toLocaleString() : '—'}
                    </p>
                  </div>
                  {!s.current && (
                    <button
                      type="button"
                      onClick={() => handleRevokeSession(s.id)}
                      className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 hover:border-rose-200 font-bold text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <HiOutlineTrash className="text-sm" />
                      <span>{isUrdu ? 'ختم کریں' : 'Revoke'}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ═══════════════ PERSISTENT AI MEMORY & CONTEXT (RAG) ═══════════════ */}
      {isAuthenticated && (
        <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <HiOutlineCpuChip className="text-emerald-600 text-lg" />
                {isUrdu ? 'AI یادداشت اور ذاتی سیاق و سباق (RAG)' : 'Persistent AI Memory & Context (RAG)'}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isUrdu
                  ? 'ایگری میکس آپ کے کھیت، فصلوں اور پچھلی گفتگو کو مستقل طور پر یاد رکھتا ہے۔'
                  : 'AgriMax remembers your farm details, notes, and chat history across sessions.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleClearRagMemory}
              className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-[11px] font-bold cursor-pointer"
            >
              {isUrdu ? 'یادداشت صاف کریں' : 'Clear Chat Memory'}
            </button>
          </div>

          {ragStats && (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-emerald-50/70 border border-emerald-100 rounded-xl p-2.5">
                <p className="text-base font-black text-emerald-700">{ragStats.userChunks ?? 0}</p>
                <p className="text-[10px] font-bold text-slate-500 uppercase">
                  {isUrdu ? 'ذاتی نوٹس' : 'Saved Memories'}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                <p className="text-base font-black text-slate-800">{ragStats.userTurns ?? 0}</p>
                <p className="text-[10px] font-bold text-slate-500 uppercase">
                  {isUrdu ? 'گفتگو کے موڑ' : 'Remembered Turns'}
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                <p className="text-base font-black text-slate-800">{ragStats.globalChunks ?? 0}</p>
                <p className="text-[10px] font-bold text-slate-500 uppercase">
                  {isUrdu ? 'پروجیکٹ علم' : 'Global Knowledge'}
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleAddRagNote} className="space-y-2.5 bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3.5">
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder={isUrdu ? 'عنوان (مثلاً: میرا کھیت اور شہر)' : 'Title (e.g. My Farm & Crop Plan)'}
              className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-emerald-500"
            />
            <textarea
              rows={2}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder={
                isUrdu
                  ? 'AI کے لیے اہم معلومات لکھیں (مثلاً: میری 10 ایکڑ زمین ملتان میں ہے اور میں گندم اگاتا ہوں)'
                  : 'Add context for AgriMax to remember (e.g. I farm 10 acres of wheat near Multan)'
              }
              required
              className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={savingNote || !noteContent.trim()}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <HiOutlinePlusCircle className="text-sm" />
              <span>{savingNote ? '...' : (isUrdu ? 'یادداشت میں محفوظ کریں' : 'Save to AI Memory')}</span>
            </button>
          </form>

          {ragLoading && ragDocs.length === 0 ? (
            <p className="text-xs text-slate-400">{isUrdu ? 'لوڈ ہو رہا ہے...' : 'Loading memory...'}</p>
          ) : ragDocs.length > 0 ? (
            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {ragDocs.map((doc) => (
                <div key={doc.id} className="flex items-start justify-between gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800 truncate">{doc.title}</span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-bold uppercase shrink-0">
                        {doc.sourceType}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{doc.content}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteRagDoc(doc.id)}
                    className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 cursor-pointer shrink-0"
                    aria-label="Delete memory"
                  >
                    <HiOutlineTrash className="text-sm" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      )}

      {/* ═══════════════ PREFERENCES ═══════════════ */}
      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-1">
        <h2 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
          <HiOutlineSparkles className="text-emerald-600 text-lg" />
          {isUrdu ? 'ترجیحات' : 'Preferences'}
        </h2>

        {/* Language */}
        <PreferenceRow
          icon={<HiOutlineGlobeAlt />}
          title={isUrdu ? 'زبان' : 'Language'}
          subtitle={isUrdu ? 'اردو / English' : 'اردو / English'}
          action={
            <div className="flex items-center bg-slate-100 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setLanguage('ur')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  language === 'ur'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                اردو
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  language === 'en'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                English
              </button>
            </div>
          }
        />

        {/* Notifications */}
        <PreferenceRow
          icon={notificationsEnabled ? <HiOutlineBell /> : <HiOutlineBellSlash />}
          title={isUrdu ? 'اطلاعات' : 'Notifications'}
          subtitle={
            notificationsEnabled
              ? (isUrdu ? 'آن — اطلاعات موصول ہوں گی' : 'On — alerts will be received')
              : (isUrdu ? 'بند — کوئی اطلاعات نہیں' : 'Off — no alerts')
          }
          action={
            <ToggleSwitch
              checked={notificationsEnabled}
              onChange={handleToggleNotifications}
              label={isUrdu ? 'اطلاعات ٹوگل' : 'Notifications toggle'}
            />
          }
        />

        {/* Dark mode */}
        <PreferenceRow
          icon={darkModeEnabled ? <HiOutlineMoon /> : <HiOutlineSun />}
          title={isUrdu ? 'ڈارک موڈ' : 'Dark Mode'}
          subtitle={
            darkModeEnabled
              ? (isUrdu ? 'آن — رات کے لیے بہتر' : 'On — easier on the eyes')
              : (isUrdu ? 'بند — دن کے لیے بہتر' : 'Off — daytime view')
          }
          action={
            <ToggleSwitch
              checked={darkModeEnabled}
              onChange={handleToggleDarkMode}
              label={isUrdu ? 'ڈارک موڈ ٹوگل' : 'Dark mode toggle'}
            />
          }
        />
      </section>

      {/* ═══════════════ SESSION INFO ═══════════════ */}
      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm">
        <h2 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
          <HiOutlineDocumentText className="text-emerald-600 text-lg" />
          {isUrdu ? 'گفتگو سیشن' : 'Conversation Session'}
        </h2>

        <p className="text-xs text-slate-500 leading-relaxed mb-3">
          {isUrdu
            ? 'یہ سیشن ID بات چیت کی یادداشت کے لیے استعمال ہوتی ہے۔ اگر آپ نئی گفتگو شروع کرنا چاہیں تو نیا سیشن بنائیں۔'
            : 'This session ID keeps track of your conversation memory. Reset to start a fresh dialogue.'}
        </p>

        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <code
              className="text-[11px] font-mono text-slate-600 break-all select-all block"
              dir="ltr"
            >
              {sessionId}
            </code>
          </div>
          <button
            type="button"
            onClick={handleCopySession}
            className={`shrink-0 p-2.5 rounded-xl border transition-all cursor-pointer active:scale-95 ${
              sessionCopied
                ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                : 'bg-white border-slate-200 text-slate-500 hover:border-emerald-300 hover:text-emerald-600'
            }`}
            aria-label="Copy session ID"
            title={isUrdu ? 'کاپی کریں' : 'Copy'}
          >
            {sessionCopied ? <HiOutlineCheck className="text-lg" /> : <HiOutlineClipboardDocument className="text-lg" />}
          </button>
        </div>

        <button
          type="button"
          onClick={handleResetSession}
          className="mt-3 w-full py-2.5 bg-slate-50 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-slate-200 hover:border-emerald-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
        >
          <HiOutlineArrowPath className="text-base" />
          {isUrdu ? 'نیا سیشن شروع کریں' : 'Start New Session'}
        </button>
      </section>

      {/* ═══════════════ VOICE COMMANDS HELP ═══════════════ */}
      <section className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-3xl p-5 sm:p-6 shadow-sm">
        <div className="flex items-start gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-700 flex items-center justify-center shrink-0">
            <HiOutlineMicrophone className="text-lg" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-emerald-900 flex items-center gap-1.5">
              {isUrdu ? 'آواز سے کیا کر سکتے ہیں؟' : 'What can you do with voice?'}
            </h2>
            <p className="text-xs text-emerald-700 mt-0.5">
              {isUrdu ? 'بس مائیک دبا کر بولیں' : 'Just tap the mic and speak'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {(userRole === 'BUYER' ? BUYER_VOICE_COMMANDS : FARMER_VOICE_COMMANDS).map((cmd, idx) => (
            <div
              key={idx}
              className="bg-white/70 backdrop-blur-sm border border-emerald-200/60 rounded-xl p-3 hover:bg-white hover:border-emerald-300 transition-all cursor-default group"
            >
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-lg">{cmd.icon}</span>
                <h3 className="text-xs font-bold text-emerald-900">
                  {isUrdu ? cmd.titleUr : cmd.titleEn}
                </h3>
              </div>
              <p className={`text-[11px] text-slate-600 italic leading-relaxed ${isUrdu ? 'urdu-text text-right' : ''}`} dir={isUrdu ? 'rtl' : 'ltr'}>
                {isUrdu ? cmd.exampleUr : cmd.exampleEn}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* ═══════════════ SUPPORT & LEGAL ═══════════════ */}
      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm">
        <h2 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
          <HiOutlineQuestionMarkCircle className="text-emerald-600 text-lg" />
          {isUrdu ? 'مدد اور معلومات' : 'Support & Info'}
        </h2>

        <div className="space-y-1">
          <LinkRow
            icon={<HiOutlineQuestionMarkCircle />}
            label={isUrdu ? 'مدد اور سوالات' : 'Help & FAQ'}
            onClick={() => toast(
              isUrdu ? 'جلد دستیاب' : 'Coming soon',
              { icon: '🚧', id: 'prof-help' }
            )}
          />
          <LinkRow
            icon={<HiOutlineShieldCheck />}
            label={isUrdu ? 'پرائیویسی پالیسی' : 'Privacy Policy'}
            onClick={() => toast(
              isUrdu ? 'جلد دستیاب' : 'Coming soon',
              { icon: '🚧', id: 'prof-privacy' }
            )}
          />
          <LinkRow
            icon={<HiOutlineDocumentText />}
            label={isUrdu ? 'شرائط و ضوابط' : 'Terms of Service'}
            onClick={() => toast(
              isUrdu ? 'جلد دستیاب' : 'Coming soon',
              { icon: '🚧', id: 'prof-terms' }
            )}
          />
        </div>
      </section>

      {/* ═══════════════ LOGOUT (if authenticated) ═══════════════ */}
      {isAuthenticated && (
        <button
          type="button"
          onClick={handleLogoutClick}
          className="w-full py-4 bg-white hover:bg-rose-50 border-2 border-slate-200 hover:border-rose-300 text-slate-700 hover:text-rose-700 rounded-2xl font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
        >
          <HiOutlineArrowRightOnRectangle className="text-lg rtl:rotate-180" />
          <span>{isUrdu ? 'لاگ آؤٹ کریں' : 'Sign Out'}</span>
        </button>
      )}

      {/* Footer version */}
      <p className="text-center text-[10px] text-slate-400 font-medium pt-2">
        AgriMax • v1.0 • {isUrdu ? 'پاکستانی کسانوں کے لیے' : 'For Pakistani farmers'}
      </p>

      {/* ── Modals ── */}
      <LogoutConfirmModal
        isOpen={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        onConfirm={handleLogoutConfirm}
        isUrdu={isUrdu}
      />

      <EditProfileModal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        onSave={handleEditProfileSave}
        currentName={user?.name}
        currentAvatar={user?.avatar}
        defaultAvatar={roleInfo.emoji}
        isUrdu={isUrdu}
      />

      {/* 2FA Setup + Backup Codes Modal */}
      {setupData && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 relative max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => { setSetupData(null); setBackupCodes(null); }}
              className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-slate-100 text-slate-400"
              aria-label="Close"
            >
              <HiOutlineXMark className="text-lg" />
            </button>

            {backupCodes ? (
              <>
                <h3 className="text-lg font-bold text-slate-800">
                  {isUrdu ? 'بیک اپ کوڈز محفوظ کریں!' : 'Save Your Backup Codes!'}
                </h3>
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
                  {isUrdu
                    ? 'یہ کوڈز صرف ایک بار دکھائے جا رہے ہیں۔ انہیں محفوظ جگہ رکھیں۔'
                    : 'These backup codes are shown only ONCE. Store them in a safe place.'}
                </div>
                <div className="grid grid-cols-2 gap-2 bg-slate-50 border border-slate-200 rounded-2xl p-3 font-mono text-xs text-slate-800" dir="ltr">
                  {backupCodes.map((code) => (
                    <div key={code} className="bg-white px-2.5 py-1.5 rounded-lg border border-slate-100 text-center font-bold">
                      {code}
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(backupCodes.join('\n'));
                      toast.success(isUrdu ? 'کوڈز کاپی ہو گئے' : 'Backup codes copied');
                    }}
                    className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    {isUrdu ? 'سب کاپی کریں' : 'Copy All'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSetupData(null); setBackupCodes(null); }}
                    className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                  >
                    {isUrdu ? 'مکمل' : 'Done'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-lg font-bold text-slate-800">
                  {isUrdu ? '2FA سیٹ اپ کریں' : 'Set Up Two-Factor Auth'}
                </h3>
                <p className="text-xs text-slate-500">
                  {isUrdu
                    ? 'اپنی Authenticator ایپ سے یہ QR کوڈ اسکین کریں یا نیچے دیا گیا کوڈ درج کریں:'
                    : 'Scan this QR code with your authenticator app or enter the secret manually:'}
                </p>
                {setupData.qrCodeDataUri && (
                  <div className="flex justify-center bg-white p-3 rounded-2xl border border-slate-200">
                    <img src={setupData.qrCodeDataUri} alt="2FA QR Code" className="w-44 h-44" />
                  </div>
                )}
                {setupData.secret && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
                    <code className="text-xs font-mono text-slate-700 break-all" dir="ltr">
                      {setupData.secret}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(setupData.secret);
                        toast.success(isUrdu ? 'کاپی ہو گیا' : 'Secret copied');
                      }}
                      className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-emerald-600 cursor-pointer shrink-0"
                    >
                      <HiOutlineClipboardDocument className="text-sm" />
                    </button>
                  </div>
                )}
                <form onSubmit={handleEnable2Fa} className="space-y-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={enableCode}
                    onChange={(e) => setEnableCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    required
                    className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl py-3 text-center text-2xl font-mono font-bold tracking-[0.4em]"
                    dir="ltr"
                  />
                  <button
                    type="submit"
                    disabled={twoFaLoading || enableCode.length < 6}
                    className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-xl text-sm font-bold cursor-pointer"
                  >
                    {twoFaLoading ? '...' : (isUrdu ? 'تصدیق کر کے فعال کریں' : 'Verify & Enable 2FA')}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* 2FA Disable Modal */}
      {showDisableModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4 relative">
            <button
              type="button"
              onClick={() => setShowDisableModal(false)}
              className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-slate-100 text-slate-400"
              aria-label="Close"
            >
              <HiOutlineXMark className="text-lg" />
            </button>
            <h3 className="text-lg font-bold text-slate-800">
              {isUrdu ? '2FA بند کریں' : 'Disable Two-Factor Auth'}
            </h3>
            <p className="text-xs text-slate-500">
              {isUrdu
                ? 'تصدیق کے لیے اپنا پاس ورڈ اور 6 ہندسوں کا Authenticator کوڈ درج کریں۔ تمام سیشن لاگ آؤٹ ہو جائیں گے۔'
                : 'Enter your password and current 6-digit authenticator code. All sessions will be logged out.'}
            </p>
            <form onSubmit={handleDisable2Fa} className="space-y-3">
              <div className="relative">
                <HiOutlineLockClosed className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  placeholder={isUrdu ? 'پاس ورڈ' : 'Password'}
                  required
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl ps-9 pe-4 py-2.5 text-sm"
                />
              </div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
                required
                className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl py-2.5 text-center text-xl font-mono font-bold tracking-[0.4em]"
                dir="ltr"
              />
              <button
                type="submit"
                disabled={twoFaLoading}
                className="w-full py-3 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white rounded-xl text-sm font-bold cursor-pointer"
              >
                {twoFaLoading ? '...' : (isUrdu ? '2FA بند کریں' : 'Confirm Disable')}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Sub-components ──

function InfoRow({ icon, label, value }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-slate-100 last:border-b-0">
      <span className="text-xs text-slate-500 font-medium flex items-center gap-2">
        <span className="text-slate-400">{icon}</span>
        {label}
      </span>
      <span className="text-xs font-bold text-slate-800 text-end truncate max-w-[60%]">
        {value}
      </span>
    </div>
  );
}

function PreferenceRow({ icon, title, subtitle, action }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3 border-b border-slate-100 last:border-b-0">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="w-9 h-9 rounded-xl bg-slate-50 text-slate-500 border border-slate-100 flex items-center justify-center shrink-0">
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-800 truncate">{title}</p>
          <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>
        </div>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}

function ToggleSwitch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex items-center h-7 w-12 rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-4 focus:ring-emerald-500/20 ${
        checked ? 'bg-emerald-500' : 'bg-slate-300'
      }`}
    >
      <span
        className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow-md transition-transform ${
          checked ? 'translate-x-5.5' : 'translate-x-0.5'
        }`}
        style={{
          transform: checked ? 'translateX(22px)' : 'translateX(2px)',
        }}
      />
    </button>
  );
}

function LinkRow({ icon, label, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center justify-between py-2.5 px-2 -mx-2 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer group"
    >
      <span className="flex items-center gap-2.5 text-xs font-bold text-slate-700">
        <span className="text-slate-400 group-hover:text-emerald-600 transition-colors">{icon}</span>
        {label}
      </span>
      <span className="text-slate-300 group-hover:text-emerald-500 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-all">
        →
      </span>
    </button>
  );
}

export default ProfilePage;