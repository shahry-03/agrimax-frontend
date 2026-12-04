import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  HiOutlineShieldCheck,
  HiOutlineUsers,
  HiOutlineShoppingBag,
  HiOutlineBanknotes,
  HiOutlineCpuChip,
  HiOutlineArrowPath,
  HiOutlineScale,
  HiOutlineCheckCircle,
  HiOutlineXCircle,
  HiOutlineBookOpen,
  HiOutlineMagnifyingGlass,
  HiOutlineTrash,
  HiOutlinePlusCircle,
} from 'react-icons/hi2';
import { dashboardApi, escrowApi, aiApi, ragApi } from '../services/api';
import useAppStore from '../store/useAppStore';

const formatPKR = (amount) => {
  const num = Number(amount);
  return isNaN(num) ? '₨ 0' : `₨ ${num.toLocaleString('en-PK')}`;
};

export default function AdminDashboardPage() {
  const language = useAppStore((s) => s.language);
  const isUrdu = language === 'ur';

  const [stats, setStats] = useState(null);
  const [llmStatus, setLlmStatus] = useState(null);
  const [cacheStats, setCacheStats] = useState(null);
  const [langMetrics, setLangMetrics] = useState(null);
  const [loading, setLoading] = useState(true);

  // Escrow arbitration state
  const [arbitrateDealId, setArbitrateDealId] = useState('');
  const [arbitrating, setArbitrating] = useState(false);
  const [arbitrationResult, setArbitrationResult] = useState(null);

  // Global RAG Knowledge Base state
  const [ragStats, setRagStats] = useState(null);
  const [globalDocs, setGlobalDocs] = useState([]);
  const [ragTitle, setRagTitle] = useState('');
  const [ragSourceType, setRagSourceType] = useState('PLATFORM_DOC');
  const [ragContent, setRagContent] = useState('');
  const [ingestingRag, setIngestingRag] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [searchingRag, setSearchingRag] = useState(false);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [dashRes, llmRes, cacheRes, langRes, ragStatsRes, ragDocsRes] = await Promise.allSettled([
        dashboardApi.getAdminDashboard(),
        aiApi.getLlmStatus(),
        aiApi.getCacheStats(),
        aiApi.getLanguageMetrics(),
        ragApi.getStats(),
        ragApi.listDocuments('GLOBAL'),
      ]);
      if (dashRes.status === 'fulfilled') setStats(dashRes.value.data?.data || null);
      if (llmRes.status === 'fulfilled') setLlmStatus(llmRes.value.data?.data || null);
      if (cacheRes.status === 'fulfilled') setCacheStats(cacheRes.value.data?.data || null);
      if (langRes.status === 'fulfilled') setLangMetrics(langRes.value.data?.data || null);
      if (ragStatsRes.status === 'fulfilled') setRagStats(ragStatsRes.value.data?.data || null);
      if (ragDocsRes.status === 'fulfilled') setGlobalDocs(ragDocsRes.value.data?.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleArbitrate = async (releaseToSeller) => {
    const cleanId = arbitrateDealId.trim();
    if (!cleanId) {
      toast.error(isUrdu ? 'براہ کرم ڈیل ID درج کریں' : 'Please enter a Deal ID');
      return;
    }
    const confirmed = window.confirm(
      releaseToSeller
        ? (isUrdu ? 'کیا آپ رقم بیچنے والے (کسان) کو جاری کرنا چاہتے ہیں؟' : 'Release disputed escrow funds to the seller?')
        : (isUrdu ? 'کیا آپ رقم خریدار کو واپس کرنا چاہتے ہیں؟' : 'Refund disputed escrow funds to the buyer?')
    );
    if (!confirmed) return;

    setArbitrating(true);
    try {
      const res = await escrowApi.arbitrate(cleanId, releaseToSeller);
      const escrow = res.data?.data;
      setArbitrationResult(escrow);
      toast.success(
        isUrdu
          ? (res.data?.messageUr || 'تنازع حل ہو گیا')
          : (res.data?.messageEn || 'Dispute resolved')
      );
      loadAdminData();
    } catch (err) {
      toast.error(
        err?.friendlyMessage?.[language] ||
        (isUrdu ? err?.response?.data?.messageUr : err?.response?.data?.messageEn) ||
        'Arbitration failed'
      );
    } finally {
      setArbitrating(false);
    }
  };

  const handleIngestGlobalDoc = async (e) => {
    e.preventDefault();
    if (!ragTitle.trim() || !ragContent.trim()) return;
    setIngestingRag(true);
    try {
      const res = await ragApi.ingestDocument({
        title: ragTitle.trim(),
        content: ragContent.trim(),
        scope: 'GLOBAL',
        sourceType: ragSourceType,
        language,
      });
      const chunks = res.data?.data?.chunksIngested ?? 1;
      toast.success(
        isUrdu ? `${chunks} حصے RAG نالج بیس میں شامل کر دیے گئے` : `Ingested ${chunks} chunk(s) into Global RAG`
      );
      setRagTitle('');
      setRagContent('');
      loadAdminData();
    } catch (err) {
      toast.error(err?.friendlyMessage?.[language] || 'Failed to ingest document');
    } finally {
      setIngestingRag(false);
    }
  };

  const handleDeleteGlobalDoc = async (id) => {
    try {
      await ragApi.deleteDocument(id);
      setGlobalDocs((prev) => prev.filter((d) => d.id !== id));
      toast.success(isUrdu ? 'دستاویز حذف ہو گئی' : 'Document deleted');
      loadAdminData();
    } catch (err) {
      toast.error(err?.friendlyMessage?.[language] || 'Failed to delete document');
    }
  };

  const handleSearchRag = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchingRag(true);
    try {
      const res = await ragApi.search(searchQuery.trim(), 5);
      setSearchResults(res.data?.data?.chunks || []);
    } catch (err) {
      toast.error(err?.friendlyMessage?.[language] || 'RAG search failed');
    } finally {
      setSearchingRag(false);
    }
  };

  return (
    <div dir={isUrdu ? 'rtl' : 'ltr'} className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-emerald-300 text-xs font-bold mb-2">
            <HiOutlineShieldCheck />
            <span>{isUrdu ? 'ایڈمن کنٹرول سینٹر' : 'Admin Control Center'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            {isUrdu ? 'ایگری میکس پلیٹ فارم ایڈمن' : 'AgriMax Platform Admin'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1">
            {isUrdu
              ? 'صارفین، سودے، ایسکرو تنازعات اور AI سسٹم کی نگرانی'
              : 'Platform metrics, escrow dispute arbitration, and AI diagnostics'}
          </p>
        </div>

        <button
          type="button"
          onClick={loadAdminData}
          disabled={loading}
          className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 border border-white/15 cursor-pointer self-start sm:self-auto"
        >
          <HiOutlineArrowPath className={`text-base ${loading ? 'animate-spin' : ''}`} />
          <span>{isUrdu ? 'تازہ کریں' : 'Refresh'}</span>
        </button>
      </div>

      {/* Platform KPI Grid */}
      {loading && !stats ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : stats ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricBox
            icon={HiOutlineUsers}
            title={isUrdu ? 'صارفین' : 'Users'}
            main={String(stats.totalUsers ?? 0)}
            rows={[
              [isUrdu ? 'کسان' : 'Farmers', stats.totalFarmers ?? 0],
              [isUrdu ? 'خریدار' : 'Buyers', stats.totalBuyers ?? 0],
              [isUrdu ? 'ایڈمن' : 'Admins', stats.totalAdmins ?? 0],
            ]}
          />
          <MetricBox
            icon={HiOutlineShoppingBag}
            title={isUrdu ? 'مارکیٹ پلیس' : 'Marketplace'}
            main={String(stats.totalPosts ?? 0)}
            rows={[
              [isUrdu ? 'فعال' : 'Active', stats.totalActivePosts ?? 0],
              [isUrdu ? 'فروخت شدہ' : 'Sold', stats.totalSoldPosts ?? 0],
              [isUrdu ? 'بولیاں' : 'Total Bids', stats.totalBids ?? 0],
            ]}
          />
          <MetricBox
            icon={HiOutlineScale}
            title={isUrdu ? 'سودے' : 'Deals'}
            main={String(stats.totalDeals ?? 0)}
            rows={[
              [isUrdu ? 'زیر التواء' : 'Pending', stats.pendingDeals ?? 0],
              [isUrdu ? 'مکمل' : 'Completed', stats.completedDeals ?? 0],
              [isUrdu ? 'منسوخ' : 'Cancelled', stats.cancelledDeals ?? 0],
            ]}
          />
          <MetricBox
            icon={HiOutlineBanknotes}
            title={isUrdu ? 'مالیات' : 'Financials'}
            main={formatPKR(stats.completedDealVolume)}
            rows={[
              [isUrdu ? 'کل والیٹ' : 'Wallets', formatPKR(stats.totalWalletBalance)],
              [isUrdu ? 'ایسکرو ہولڈ' : 'Escrow Held', formatPKR(stats.totalEscrowHeld)],
              [isUrdu ? 'لین دین' : 'Transactions', stats.totalTransactions ?? 0],
            ]}
          />
        </div>
      ) : null}

      {/* Escrow Arbitration & AI Diagnostics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Escrow Dispute Arbitration */}
        <section className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center">
              <HiOutlineScale className="text-xl" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                {isUrdu ? 'ایسکرو تنازع کا فیصلہ (Arbitration)' : 'Escrow Dispute Arbitration'}
              </h2>
              <p className="text-xs text-slate-500">
                {isUrdu
                  ? 'متنازع سودے کی ID درج کر کے رقم کسان کو جاری یا خریدار کو واپس کریں'
                  : 'Resolve a DISPUTED deal by releasing funds to seller or refunding buyer'}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              {isUrdu ? 'ڈیل ID (UUID)' : 'Deal ID (UUID)'}
            </label>
            <input
              type="text"
              value={arbitrateDealId}
              onChange={(e) => setArbitrateDealId(e.target.value)}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-mono text-slate-800 focus:outline-none focus:border-emerald-500"
              dir="ltr"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              disabled={arbitrating}
              onClick={() => handleArbitrate(true)}
              className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <HiOutlineCheckCircle className="text-base" />
              <span>{isUrdu ? 'کسان کو رقم جاری کریں' : 'Release to Seller'}</span>
            </button>
            <button
              type="button"
              disabled={arbitrating}
              onClick={() => handleArbitrate(false)}
              className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <HiOutlineXCircle className="text-base" />
              <span>{isUrdu ? 'خریدار کو رقم واپس کریں' : 'Refund to Buyer'}</span>
            </button>
          </div>

          {arbitrationResult && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
              <p className="font-bold">
                {isUrdu ? 'نتیجہ:' : 'Resolution Result:'} {arbitrationResult.status}
              </p>
              <p className="font-mono text-[11px]" dir="ltr">
                Deal: {arbitrationResult.dealId} · Amount: {formatPKR(arbitrationResult.amount)}
              </p>
            </div>
          )}
        </section>

        {/* AI & Language System Health */}
        <section className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center">
              <HiOutlineCpuChip className="text-xl" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                {isUrdu ? 'AI اور زبان کی صحت' : 'AI & Language Diagnostics'}
              </h2>
              <p className="text-xs text-slate-500">
                {isUrdu ? 'LLM سروسز، کیش اور زبان کی تشخیص' : 'Live LLM providers, intent cache, and detector metrics'}
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <DiagnosticBlock title="LLM Status" data={llmStatus} />
            <DiagnosticBlock title="Cache Stats" data={cacheStats} />
            <DiagnosticBlock title="Language Detector Metrics" data={langMetrics} />
          </div>
        </section>
      </div>

      {/* Global RAG Knowledge Base */}
      <section className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center">
              <HiOutlineBookOpen className="text-xl" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                {isUrdu ? 'عالمی RAG نالج بیس' : 'Global RAG Knowledge Base'}
              </h2>
              <p className="text-xs text-slate-500">
                {isUrdu
                  ? 'پروجیکٹ دستاویزات اور زرعی رہنمائی شامل کریں اور تلاش کی جانچ کریں'
                  : 'Ingest platform & agricultural knowledge chunks and test semantic retrieval'}
              </p>
            </div>
          </div>
          {ragStats && (
            <div className="flex items-center gap-2 text-xs">
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                {ragStats.globalChunks ?? 0} {isUrdu ? 'عالمی حصے' : 'Global Chunks'}
              </span>
              <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 font-mono font-bold" dir="ltr">
                {ragStats.embeddingModel}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Ingest Form */}
          <form onSubmit={handleIngestGlobalDoc} className="space-y-3 bg-slate-50 border border-slate-200/80 rounded-2xl p-4">
            <h3 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
              {isUrdu ? 'نئی دستاویز شامل کریں' : 'Ingest Global Document'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={ragTitle}
                onChange={(e) => setRagTitle(e.target.value)}
                placeholder={isUrdu ? 'عنوان' : 'Document title'}
                required
                className="sm:col-span-2 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs"
              />
              <select
                value={ragSourceType}
                onChange={(e) => setRagSourceType(e.target.value)}
                className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700"
              >
                <option value="PLATFORM_DOC">PLATFORM_DOC</option>
                <option value="AGRI_GUIDE">AGRI_GUIDE</option>
                <option value="MARKET_GUIDE">MARKET_GUIDE</option>
              </select>
            </div>
            <textarea
              rows={4}
              value={ragContent}
              onChange={(e) => setRagContent(e.target.value)}
              placeholder={isUrdu ? 'مواد یہاں پیسٹ کریں...' : 'Paste project specs, escrow rules, or crop guides...'}
              required
              className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={ingestingRag}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <HiOutlinePlusCircle className="text-base" />
              <span>{ingestingRag ? '...' : (isUrdu ? 'شامل کریں' : 'Ingest & Embed')}</span>
            </button>
          </form>

          {/* Retrieval Tester */}
          <div className="space-y-3 bg-slate-50 border border-slate-200/80 rounded-2xl p-4">
            <h3 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
              {isUrdu ? 'RAG تلاش کی جانچ' : 'Test Semantic Retrieval'}
            </h3>
            <form onSubmit={handleSearchRag} className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isUrdu ? 'سوال لکھیں (مثلاً: escrow OTP کیسے کام کرتا ہے؟)' : 'Query (e.g. How does escrow OTP work?)'}
                className="flex-1 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={searchingRag}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <HiOutlineMagnifyingGlass className="text-sm" />
                <span>{searchingRag ? '...' : (isUrdu ? 'تلاش' : 'Search')}</span>
              </button>
            </form>

            {Array.isArray(searchResults) && (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {searchResults.length === 0 ? (
                  <p className="text-xs text-slate-400">{isUrdu ? 'کوئی متعلقہ حصہ نہیں ملا' : 'No matching chunks above threshold'}</p>
                ) : (
                  searchResults.map((chunk) => (
                    <div key={chunk.id} className="bg-white border border-slate-200 rounded-xl p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-800 truncate">{chunk.title}</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-mono font-bold shrink-0">
                          {chunk.scope} · {chunk.score}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1 line-clamp-3">{chunk.content}</p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        {/* Global Documents List */}
        {globalDocs.length > 0 && (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {globalDocs.map((doc) => (
              <div key={doc.id} className="flex items-start justify-between gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800 truncate">{doc.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[9px] font-bold uppercase shrink-0">
                      {doc.sourceType} #{doc.chunkIndex}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{doc.content}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteGlobalDoc(doc.id)}
                  className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 cursor-pointer shrink-0"
                  aria-label="Delete global document"
                >
                  <HiOutlineTrash className="text-sm" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function MetricBox({ icon: Icon, title, main, rows }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{title}</span>
        <Icon className="text-xl text-emerald-600" />
      </div>
      <p className="text-2xl font-black text-slate-900">{main}</p>
      <div className="space-y-1 pt-2 border-t border-slate-100 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between text-slate-600">
            <span>{k}</span>
            <span className="font-bold text-slate-800">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function DiagnosticBlock({ title, data }) {
  return (
    <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3">
      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{title}</p>
      {data && typeof data === 'object' ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          {Object.entries(data).map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-500 truncate">{k}</span>
              <span className="font-bold text-slate-800 truncate" dir="ltr">
                {typeof v === 'object' ? JSON.stringify(v) : String(v)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-slate-400">Unavailable</p>
      )}
    </div>
  );
}
