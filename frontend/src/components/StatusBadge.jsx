export function StatusBadge({ status }) {
  const styles = {
    Submitted: 'bg-slate-100 text-slate-700 border-slate-200',
    'Pending Review': 'bg-amber-50 text-amber-700 border-amber-200',
    'Under Review': 'bg-blue-50 text-blue-700 border-blue-200',
    'Additional Information Requested': 'bg-purple-50 text-purple-700 border-purple-200',
    Reviewed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Referred: 'bg-teal-50 text-teal-700 border-teal-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
        styles[status] || styles.Submitted
      }`}
    >
      {status}
    </span>
  );
}

export function UrgencyBadge({ urgency }) {
  const level = (urgency || 'low').toLowerCase();
  const styles = {
    low: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    medium: 'bg-amber-50 text-amber-700 border-amber-200',
    high: 'bg-orange-50 text-orange-700 border-orange-200',
    emergency: 'bg-red-50 text-red-700 border-red-200',
  };
  const labels = {
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    emergency: 'Emergency',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
        styles[level] || styles.low
      }`}
    >
      {labels[level] || level}
    </span>
  );
}
