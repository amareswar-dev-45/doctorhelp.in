import { ShieldAlert } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function DisclaimerBanner({ compact = false }) {
  const { t } = useLanguage();
  return (
    <div
      className={`rounded-xl border border-sky-200 bg-sky-50/80 text-sky-900 flex items-start gap-2.5 ${
        compact ? 'px-3 py-2 text-xs' : 'px-4 py-3 text-xs sm:text-sm'
      }`}
    >
      <ShieldAlert className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
      <p className="leading-relaxed">{t('disclaimer')}</p>
    </div>
  );
}
