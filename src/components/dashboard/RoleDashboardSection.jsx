import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  HiOutlineWallet,
  HiOutlineShoppingBag,
  HiOutlineBell,
  HiOutlineTag,
  HiOutlineShieldCheck,
  HiOutlineArrowPath,
  HiOutlineChartBar,
  HiOutlinePlusCircle,
  HiOutlineExclamationTriangle,
} from 'react-icons/hi2';
import { dashboardApi } from '../../services/api';
import useAppStore from '../../store/useAppStore';

const formatPKR = (amount) => {
  const num = Number(amount);
  return isNaN(num) ? '₨ 0' : `₨ ${num.toLocaleString('en-PK')}`;
};

export default function RoleDashboardSection() {
  const navigate = useNavigate();
  const { user, isAuthenticated, language } = useAppStore();
  const isUrdu = language === 'ur';
  const role = (user?.role || '').toUpperCase();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!isAuthenticated || !['FARMER', 'BUYER', 'ADMIN'].includes(role)) return;
    setLoading(true);
    try {
      const res =
        role === 'FARMER'
          ? await dashboardApi.getFarmerDashboard()
          : role === 'BUYER'
          ? await dashboardApi.getBuyerDashboard()
          : await dashboardApi.getAdminDashboard();
      setData(res.data?.data || null);
    } catch {
      // Silently fail so HomePage stays usable
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, role]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (!isAuthenticated || !['FARMER', 'BUYER', 'ADMIN'].includes(role)) {
    return null;
  }

  return (
    <section className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold uppercase">
              <HiOutlineChartBar className="text-sm" />
              {role === 'FARMER'
                ? isUrdu ? 'کسان ڈیش بورڈ' : 'Farmer Overview'
                : role === 'BUYER'
                ? isUrdu ? 'خریدار ڈیش بورڈ' : 'Buyer Dashboard'
                : isUrdu ? 'ایڈمن ڈیش بورڈ' : 'Admin Overview'}
            </span>
            {role === 'BUYER' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold">
                <span>💼</span>
                <span>{isUrdu ? 'خریدار اکاؤنٹ' : 'Buyer Account'}</span>
              </span>
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-black text-slate-800 mt-1">
            {isUrdu
              ? `خوش آمدید، ${data?.name || user?.name || (role === 'BUYER' ? 'خریدار' : '')}`
              : `Welcome back${data?.name || user?.name ? `, ${data?.name || user?.name}` : ''}`}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {role === 'BUYER' && (
            <>
              <button
                type="button"
                onClick={() => navigate('/wallet?topup=1')}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <HiOutlinePlusCircle className="text-base" />
                <span>{isUrdu ? '+ بیلنس شامل کریں' : '+ Add Balance'}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/marketplace')}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <HiOutlineShoppingBag className="text-base text-emerald-600" />
                <span>{isUrdu ? 'مارکیٹ دیکھیں' : 'Browse Market'}</span>
              </button>
            </>
          )}
          {role === 'ADMIN' && (
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <HiOutlineShieldCheck className="text-base" />
              <span>{isUrdu ? 'ایڈمن پینل کھولیں' : 'Open Admin Panel'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition cursor-pointer"
            title={isUrdu ? 'تازہ کریں' : 'Refresh'}
          >
            <HiOutlineArrowPath className={`text-base ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-slate-100 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : data && role === 'FARMER' ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              icon={HiOutlineWallet}
              label={isUrdu ? 'والیٹ بیلنس' : 'Wallet Balance'}
              value={formatPKR(data.walletBalance)}
              sub={`${isUrdu ? 'کل کمائی:' : 'Earnings:'} ${formatPKR(data.totalEarnings)}`}
              onClick={() => navigate('/wallet')}
              color="emerald"
            />
            <StatCard
              icon={HiOutlineTag}
              label={isUrdu ? 'زیر التواء بولیاں' : 'Pending Bids'}
              value={String(data.pendingBidsOnMyPosts ?? 0)}
              sub={`${isUrdu ? 'فعال پوسٹس:' : 'Active posts:'} ${data.activePosts ?? 0}`}
              onClick={() => navigate('/marketplace?tab=my-posts')}
              color="amber"
            />
            <StatCard
              icon={HiOutlineShoppingBag}
              label={isUrdu ? 'سودے (Deals)' : 'Active Deals'}
              value={String(data.pendingDeals ?? 0)}
              sub={`${isUrdu ? 'مکمل:' : 'Completed:'} ${data.completedDeals ?? 0}`}
              onClick={() => navigate('/marketplace?tab=deals')}
              color="blue"
            />
            <StatCard
              icon={HiOutlineBell}
              label={isUrdu ? 'غیر پڑھی اطلاعات' : 'Unread Alerts'}
              value={String(data.unreadNotifications ?? 0)}
              sub={isUrdu ? 'اطلاعات دیکھیں' : 'View notifications'}
              onClick={() => navigate('/notifications')}
              color="slate"
            />
          </div>

          <RecentActivityLists
            isUrdu={isUrdu}
            primaryTitle={isUrdu ? 'حالیہ فصلیں' : 'Recent Listings'}
            primaryItems={(data.recentPosts || []).map((p) => ({
              id: p.id,
              title: `${p.quantity} ${p.unit || 'kg'} · ${formatPKR(p.askingPrice)}`,
              status: p.status,
              onClick: () => navigate('/marketplace?tab=my-posts'),
            }))}
            deals={data.recentDeals || []}
            onDealClick={() => navigate('/marketplace?tab=deals')}
          />
        </>
      ) : data && role === 'BUYER' ? (
        <>
          {Number(data.walletBalance || 0) <= 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-amber-900">
                <HiOutlineExclamationTriangle className="text-amber-600 text-lg shrink-0" />
                <p className="text-xs font-semibold">
                  {isUrdu
                    ? 'آپ کا والیٹ بیلنس ₨ 0 ہے — فصلوں پر بولی لگانے کے لیے رقم شامل کریں۔'
                    : 'Your wallet balance is ₨ 0 — add balance to place bids on crop listings.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/wallet?topup=1')}
                className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                {isUrdu ? 'ابھی رقم شامل کریں' : 'Add Money Now'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              icon={HiOutlineWallet}
              label={isUrdu ? 'والیٹ بیلنس' : 'Wallet Balance'}
              value={formatPKR(data.walletBalance)}
              sub={`${isUrdu ? 'کل خرچ:' : 'Total spent:'} ${formatPKR(data.totalSpent)}`}
              onClick={() => navigate('/wallet')}
              color="emerald"
            />
            <StatCard
              icon={HiOutlineTag}
              label={isUrdu ? 'میری زیر التواء بولیاں' : 'My Pending Bids'}
              value={String(data.pendingBids ?? 0)}
              sub={`${isUrdu ? 'منظور شدہ:' : 'Accepted:'} ${data.acceptedBids ?? 0}`}
              onClick={() => navigate('/marketplace?tab=my-bids')}
              color="amber"
            />
            <StatCard
              icon={HiOutlineShoppingBag}
              label={isUrdu ? 'فعال سودے' : 'Active Deals'}
              value={String(data.pendingDeals ?? 0)}
              sub={`${isUrdu ? 'مکمل:' : 'Completed:'} ${data.completedDeals ?? 0}`}
              onClick={() => navigate('/marketplace?tab=deals')}
              color="blue"
            />
            <StatCard
              icon={HiOutlineBell}
              label={isUrdu ? 'دستیاب فصلیں' : 'Open Crop Listings'}
              value={String(data.activeMarketplacePosts ?? 0)}
              sub={`${isUrdu ? 'غیر پڑھی اطلاعات:' : 'Unread alerts:'} ${data.unreadNotifications ?? 0}`}
              onClick={() => navigate('/marketplace')}
              color="slate"
            />
          </div>

          <RecentActivityLists
            isUrdu={isUrdu}
            primaryTitle={isUrdu ? 'حالیہ بولیاں' : 'Recent Bids'}
            primaryItems={(data.recentBids || []).map((b) => ({
              id: b.id,
              title: `${formatPKR(b.bidPrice)}`,
              status: b.status,
              onClick: () => navigate('/marketplace?tab=my-bids'),
            }))}
            deals={data.recentDeals || []}
            onDealClick={() => navigate('/marketplace?tab=deals')}
          />
        </>
      ) : data && role === 'ADMIN' ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            icon={HiOutlineShieldCheck}
            label={isUrdu ? 'کل صارفین' : 'Total Users'}
            value={String(data.totalUsers ?? 0)}
            sub={`${data.totalFarmers ?? 0} Farmers · ${data.totalBuyers ?? 0} Buyers`}
            onClick={() => navigate('/admin')}
            color="emerald"
          />
          <StatCard
            icon={HiOutlineShoppingBag}
            label={isUrdu ? 'فعال پوسٹس' : 'Active Posts'}
            value={String(data.totalActivePosts ?? 0)}
            sub={`${isUrdu ? 'کل بولیاں:' : 'Total bids:'} ${data.totalBids ?? 0}`}
            onClick={() => navigate('/admin')}
            color="amber"
          />
          <StatCard
            icon={HiOutlineWallet}
            label={isUrdu ? 'ایسکرو میں محفوظ' : 'Escrow Held'}
            value={formatPKR(data.totalEscrowHeld)}
            sub={`${isUrdu ? 'زیر التواء سودے:' : 'Pending deals:'} ${data.pendingDeals ?? 0}`}
            onClick={() => navigate('/admin')}
            color="blue"
          />
          <StatCard
            icon={HiOutlineChartBar}
            label={isUrdu ? 'مکمل سودوں کا حجم' : 'Deal Volume'}
            value={formatPKR(data.completedDealVolume)}
            sub={`${isUrdu ? 'لین دین:' : 'Transactions:'} ${data.totalTransactions ?? 0}`}
            onClick={() => navigate('/admin')}
            color="slate"
          />
        </div>
      ) : null}
    </section>
  );
}

function StatCard({ icon: Icon, label, value, sub, onClick, color = 'emerald' }) {
  const styles = {
    emerald: 'bg-emerald-50/70 border-emerald-200/80 text-emerald-700',
    amber: 'bg-amber-50/70 border-amber-200/80 text-amber-700',
    blue: 'bg-blue-50/70 border-blue-200/80 text-blue-700',
    slate: 'bg-slate-50 border-slate-200 text-slate-700',
  }[color];

  return (
    <button
      type="button"
      onClick={onClick}
      className={`p-4 rounded-2xl border text-start transition-all hover:shadow-md cursor-pointer ${styles}`}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-bold uppercase tracking-wider opacity-80">{label}</span>
        <Icon className="text-lg shrink-0" />
      </div>
      <p className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight truncate">{value}</p>
      <p className="text-[11px] font-medium text-slate-500 mt-1 truncate">{sub}</p>
    </button>
  );
}

function RecentActivityLists({ isUrdu, primaryTitle, primaryItems, deals, onDealClick }) {
  if ((!primaryItems || primaryItems.length === 0) && (!deals || deals.length === 0)) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
      <div className="bg-slate-50/80 border border-slate-200/70 rounded-2xl p-4 space-y-2.5">
        <h3 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">{primaryTitle}</h3>
        {primaryItems.length === 0 ? (
          <p className="text-xs text-slate-400">{isUrdu ? 'کوئی ریکارڈ نہیں' : 'No recent items'}</p>
        ) : (
          <div className="space-y-2">
            {primaryItems.slice(0, 3).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="w-full flex items-center justify-between bg-white border border-slate-200/80 rounded-xl px-3 py-2 text-xs hover:border-emerald-300 transition cursor-pointer"
              >
                <span className="font-bold text-slate-800 truncate">{item.title}</span>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-bold text-[10px] shrink-0">
                  {item.status}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="bg-slate-50/80 border border-slate-200/70 rounded-2xl p-4 space-y-2.5">
        <h3 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
          {isUrdu ? 'حالیہ سودے' : 'Recent Deals'}
        </h3>
        {deals.length === 0 ? (
          <p className="text-xs text-slate-400">{isUrdu ? 'کوئی سودا نہیں' : 'No recent deals'}</p>
        ) : (
          <div className="space-y-2">
            {deals.slice(0, 3).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={onDealClick}
                className="w-full flex items-center justify-between bg-white border border-slate-200/80 rounded-xl px-3 py-2 text-xs hover:border-emerald-300 transition cursor-pointer"
              >
                <div className="text-start min-w-0">
                  <p className="font-bold text-slate-800 truncate">
                    {formatPKR(d.amount ?? d.finalPrice)}
                  </p>
                  {d.counterpartyName && (
                    <p className="text-[10px] text-slate-400 truncate">{d.counterpartyName}</p>
                  )}
                </div>
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold text-[10px] shrink-0">
                  {d.status}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
