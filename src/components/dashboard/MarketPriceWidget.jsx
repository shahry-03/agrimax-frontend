import { useState, useEffect, useCallback } from 'react';
import { catalogApi } from '../../services/api';
import useAppStore from '../../store/useAppStore';
import {
  HiArrowTrendingUp,
  HiArrowTrendingDown,
  HiMinus,
  HiOutlineArrowPath,
  HiOutlineArrowRight,
  HiOutlineExclamationTriangle,
} from 'react-icons/hi2';

const SOURCE_LABELS = {
  WFP_PAKISTAN: { en: 'UN WFP Pakistan', ur: 'اقوام متحدہ WFP پاکستان' },
  CBOT_LIVE_FX: { en: 'CBOT · Live FX', ur: 'عالمی منڈی · لائیو FX' },
  ICE_LIVE_FX: { en: 'ICE · Live FX', ur: 'عالمی منڈی · لائیو FX' },
  LAHORE_SABZI_MANDI: { en: 'Lahore Sabzi Mandi', ur: 'لاہور سبزی منڈی' },
};

function formatSource(source, isUrdu) {
  if (!source || source === 'MANUAL') return null;
  const entry = SOURCE_LABELS[source];
  if (entry) return isUrdu ? entry.ur : entry.en;
  return source.replace(/_/g, ' ');
}

export default function MarketPriceWidget({ onSelectCrop }) {
  const { language } = useAppStore();
  const isUrdu = language === 'ur';
  const [priceData, setPriceData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadTodayPrice = useCallback(async () => {
    setLoading(true);
    setError(false);

    try {
      const { data: pricesRes } = await catalogApi.listPrices();
      const priceRows = Array.isArray(pricesRes?.data) ? pricesRes.data : [];

      let chosen =
        priceRows.find((p) => p.crop?.nameEn?.toLowerCase().includes('wheat')) ||
        priceRows.find((p) => p.crop?.nameEn?.toLowerCase().includes('rice')) ||
        priceRows[0];

      // Fallback to listCrops + getCropPrice only if /prices list has no entries yet
      if (!chosen) {
        const { data: listRes } = await catalogApi.listCrops();
        const crops = listRes?.data || [];
        const targetCrop =
          crops.find((c) => c.nameEn?.toLowerCase().includes('wheat')) ||
          crops.find((c) => c.nameEn?.toLowerCase().includes('rice')) ||
          crops[0];
        if (targetCrop?.id) {
          const { data: singleRes } = await catalogApi.getCropPrice(targetCrop.id);
          if (singleRes?.data) {
            chosen = { ...singleRes.data, crop: singleRes.data.crop || targetCrop };
          }
        }
      }

      if (!chosen || chosen.avgPrice == null) {
        setPriceData(null);
        return;
      }

      const crop = chosen.crop || {};
      const changeNum = chosen.changePercent != null ? Number(chosen.changePercent) : 0;

      setPriceData({
        cropNameEn: crop.nameEn || 'Market Rate',
        cropNameUr: crop.nameUr || crop.nameEn || 'منڈی ریٹ',
        unit: crop.unit || 'kg',
        marketName: chosen.marketName || (isUrdu ? 'پاکستان منڈی' : 'Pakistan Market'),
        avgPrice: Number(chosen.avgPrice).toLocaleString('en-PK', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
        minPrice:
          chosen.minPrice != null
            ? Number(chosen.minPrice).toLocaleString('en-PK', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })
            : '—',
        maxPrice:
          chosen.maxPrice != null
            ? Number(chosen.maxPrice).toLocaleString('en-PK', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })
            : '—',
        changePercent: Number.isFinite(changeNum) ? changeNum : 0,
        source: chosen.source,
        priceDate: chosen.priceDate || null,
      });
    } catch {
      setError(true);
      setPriceData(null);
    } finally {
      setLoading(false);
    }
  }, [isUrdu]);

  useEffect(() => {
    loadTodayPrice();
  }, [loadTodayPrice]);

  const changeVal = priceData?.changePercent ?? 0;
  const isUp = changeVal > 0;
  const isDown = changeVal < 0;
  const trendLabel =
    changeVal === 0
      ? isUrdu ? 'مستحکم (0.0%)' : '0.0% Stable'
      : `${isUp ? '+' : ''}${changeVal.toFixed(1)}%`;

  const sourceLabel = formatSource(priceData?.source, isUrdu);

  return (
    <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 transition-all hover:shadow-md hover:border-emerald-100 group">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-100">
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
              <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
            </svg>
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-800 leading-tight truncate">
              {loading
                ? (isUrdu ? 'منڈی ریٹ لوڈ ہو رہا ہے...' : 'Loading Live Rate...')
                : priceData
                ? (isUrdu ? `${priceData.cropNameUr} کا ریٹ` : `${priceData.cropNameEn} Price`)
                : (isUrdu ? 'منڈی ریٹ' : 'Market Rate')}
            </h3>
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mt-0.5 truncate">
              {sourceLabel
                ? `${sourceLabel}${priceData?.priceDate ? ` · ${priceData.priceDate}` : ''}`
                : (isUrdu ? 'لائیو مارکیٹ' : 'Live Market')}
            </p>
          </div>
        </div>

        {priceData?.marketName && (
          <span className="bg-slate-100 text-slate-600 text-[11px] font-bold px-3 py-1 rounded-lg border border-slate-200 max-w-[160px] truncate" title={priceData.marketName}>
            {priceData.marketName}
          </span>
        )}
      </div>

      {/* Main Price Area */}
      {loading ? (
        <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-100 animate-pulse space-y-3">
          <div className="h-9 bg-slate-200 rounded-lg w-44" />
          <div className="h-4 bg-slate-200 rounded w-32" />
        </div>
      ) : error || !priceData ? (
        <div className="bg-amber-50/70 rounded-2xl p-4 sm:p-5 border border-amber-200/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-amber-900 text-xs sm:text-sm font-semibold">
            <HiOutlineExclamationTriangle className="text-amber-600 text-lg shrink-0" />
            <span>
              {isUrdu
                ? 'لائیو منڈی قیمت ابھی دستیاب نہیں ہے۔'
                : 'Live market rate is currently unavailable.'}
            </span>
          </div>
          <button
            type="button"
            onClick={loadTodayPrice}
            className="shrink-0 px-3 py-1.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <HiOutlineArrowPath className="text-sm" />
            <span>{isUrdu ? 'دوبارہ کوشش' : 'Retry'}</span>
          </button>
        </div>
      ) : (
        <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-100 relative overflow-hidden">
          <div className="absolute -right-4 -top-4 w-24 h-24 bg-emerald-500/5 rounded-full blur-2xl pointer-events-none" />

          <div className="flex items-end justify-between gap-3 relative z-10">
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-sm font-bold text-slate-400 tracking-wider">PKR</span>
                <span className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tighter leading-none">
                  {priceData.avgPrice}
                </span>
                <span className="text-sm font-bold text-slate-400">/{priceData.unit}</span>
              </div>
              <p className="text-xs font-medium text-slate-500 mt-2">
                {isUrdu ? 'رینج:' : 'Range:'}{' '}
                <span className="text-slate-700 font-semibold">{priceData.minPrice}</span>
                {' - '}
                <span className="text-slate-700 font-semibold">{priceData.maxPrice}</span>
              </p>
            </div>

            {/* Real Trend Badge */}
            <div
              className={`px-3 py-1.5 rounded-xl flex items-center gap-1.5 shadow-sm shrink-0 mb-1 border ${
                isUp
                  ? 'bg-emerald-100 border-emerald-200 text-emerald-700'
                  : isDown
                  ? 'bg-rose-100 border-rose-200 text-rose-700'
                  : 'bg-slate-200/70 border-slate-300 text-slate-700'
              }`}
            >
              {isUp ? (
                <HiArrowTrendingUp className="text-sm" />
              ) : isDown ? (
                <HiArrowTrendingDown className="text-sm" />
              ) : (
                <HiMinus className="text-sm" />
              )}
              <span className="text-xs font-bold">{trendLabel}</span>
            </div>
          </div>
        </div>
      )}

      {/* Footer Link */}
      <div className="mt-5 flex items-center justify-end">
        {onSelectCrop && (
          <button
            type="button"
            onClick={onSelectCrop}
            className="text-emerald-600 hover:text-emerald-700 font-bold text-sm cursor-pointer flex items-center gap-2 group/btn transition-colors"
          >
            <span>{isUrdu ? 'تمام ریٹس دیکھیں' : 'View all prices'}</span>
            <div className="w-6 h-6 rounded-full bg-emerald-50 group-hover/btn:bg-emerald-100 flex items-center justify-center transition-colors">
              <HiOutlineArrowRight className="text-xs rtl:rotate-180 group-hover/btn:translate-x-0.5 transition-transform" />
            </div>
          </button>
        )}
      </div>
    </div>
  );
}
