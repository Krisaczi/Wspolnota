import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, ArrowRight, Banknote, Building2, Coins, Landmark, Scale, TrendingUp, Wallet } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { StatCard } from '../../components/ui/StatCard';
import { PageHeader } from '../../components/ui/PageHeader';
import { useDashboardStore } from '../../stores/dashboardStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useUIStore } from '../../stores/uiStore';
import { formatMoney } from '../../lib/money';
import { DebtorsModal } from './DebtorsModal';
import { RecentPayments } from './RecentPayments';
import { settlementCategoryLabel } from './settlementLabels';

export function DashboardPage() {
  const { t } = useTranslation();
  const currency = useSettingsStore((state) => state.settings.currency);
  const summary = useDashboardStore((state) => state.summary);
  const accounting = useDashboardStore((state) => state.accounting);
  const settlement = useDashboardStore((state) => state.settlement);
  const refresh = useDashboardStore((state) => state.refresh);
  const navigate = useUIStore((state) => state.navigate);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const money = (value: number) => formatMoney(value, currency);

  return (
    <>
      <PageHeader title={t('dashboard.title')} description={t('dashboard.description')} />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t('dashboard.stats.receivables')} value={money(summary.receivables)} icon={<Scale size={18} />} tone="warning" />
        <StatCard label={t('dashboard.stats.totalBalance')} value={money(summary.totalBalance)} icon={<Landmark size={18} />} tone={summary.totalBalance < 0 ? 'error' : 'success'} />
        <StatCard label={t('dashboard.stats.bank')} value={money(accounting.bankBalance)} icon={<Banknote size={18} />} tone="success" />
        <StatCard label={t('dashboard.stats.cash')} value={money(accounting.cashBalance)} icon={<Wallet size={18} />} />
      </div>

      <div className="mb-6">
        <h2 className="mb-3 text-base font-semibold text-neutral-900 dark:text-neutral-100">{t('dashboard.settlement.title')}</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label={t('dashboard.settlement.totalCharged')} value={money(settlement.charged)} icon={<TrendingUp size={18} />} />
          <StatCard label={t('dashboard.settlement.totalCollected')} value={money(settlement.collected)} icon={<Coins size={18} />} tone="success" />
          <StatCard label={t('dashboard.settlement.totalOutstanding')} value={money(settlement.outstanding)} icon={<AlertCircle size={18} />} tone={settlement.outstanding > 0 ? 'warning' : 'success'} />
          <StatCard label={t('dashboard.settlement.collectionRate')} value={`${settlement.charged > 0 ? ((settlement.collected / settlement.charged) * 100).toFixed(1) : '0.0'}%`} icon={<Coins size={18} />} />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {settlement.topCategories.map((row) => (
            <StatCard
              key={row.category}
              label={settlementCategoryLabel(row.category)}
              value={money(row.outstanding)}
              hint={`${t('dashboard.settlement.collectionRate')}: ${row.collectionRate.toFixed(1)}%`}
              icon={<Coins size={18} />}
              tone={row.outstanding > 0 ? 'warning' : 'success'}
            />
          ))}
        </div>
      </div>

      <div className="mb-6">
        <RecentPayments />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => navigate('apartments')}
          className="group flex items-center justify-between rounded-xl border border-neutral-200 bg-white p-5 text-left shadow-sm transition hover:border-primary-400 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900"
        >
          <div>
            <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{t('dashboard.debtorsTitle')}</p>
            <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">{t('dashboard.debtorsDescription')}</p>
          </div>
          <ArrowRight size={20} className="text-neutral-400 transition group-hover:translate-x-1 group-hover:text-primary-600" />
        </button>
        <button
          type="button"
          onClick={() => navigate('accounting')}
          className="group flex items-center justify-between rounded-xl border border-neutral-200 bg-white p-5 text-left shadow-sm transition hover:border-primary-400 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900"
        >
          <div>
            <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{t('dashboard.accountingTitle')}</p>
            <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">{t('dashboard.accountingDescription')}</p>
          </div>
          <ArrowRight size={20} className="text-neutral-400 transition group-hover:translate-x-1 group-hover:text-primary-600" />
        </button>
        <div className="sm:col-span-2">
          <DebtorsModal />  
        </div>
      </div>
    </>
  )
}
