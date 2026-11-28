import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ChevronLeft, ChevronRight } from 'lucide-react';
import api from '../../api/client';
import { StatusBadge, UrgencyBadge } from '../../components/StatusBadge';

export default function DoctorQueue({ view = 'all', title = 'Patient Queue' }) {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [urgencyFilter, setUrgencyFilter] = useState('all');
  const [sortBy, setSortBy] = useState('submittedAt');
  const [sortDir, setSortDir] = useState('desc');
  const [loading, setLoading] = useState(true);

  const navigate = useNavigate();

  const fetchQueue = async (page = 1) => {
    setLoading(true);
    try {
      const res = await api.get('/doctor/queue', {
        params: {
          view,
          search,
          status: statusFilter,
          urgency: urgencyFilter,
          sortBy,
          sortDir,
          page,
          limit: 10,
        },
      });
      setItems(res.data.items || []);
      setPagination(res.data.pagination || { page: 1, totalPages: 1, total: 0 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQueue(1);
  }, [view, statusFilter, urgencyFilter, sortBy, sortDir]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchQueue(1);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        <span className="text-xs text-slate-500 font-medium">{pagination.total} case(s)</span>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3">
        <form onSubmit={handleSearchSubmit} className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Reference No. or Patient Name..."
            className="w-full pl-10 pr-20 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            className="absolute right-1.5 top-1.5 px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold"
          >
            Search
          </button>
        </form>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="all">All Status</option>
          <option value="Pending Review">Pending Review</option>
          <option value="Under Review">Under Review</option>
          <option value="Additional Information Requested">Info Requested</option>
          <option value="Reviewed">Reviewed</option>
          <option value="Referred">Referred</option>
        </select>

        <select
          value={urgencyFilter}
          onChange={(e) => setUrgencyFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="all">All Urgency</option>
          <option value="emergency">Emergency</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        <select
          value={`${sortBy}:${sortDir}`}
          onChange={(e) => {
            const [f, d] = e.target.value.split(':');
            setSortBy(f);
            setSortDir(d);
          }}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          <option value="submittedAt:desc">Newest First</option>
          <option value="submittedAt:asc">Oldest First</option>
          <option value="highestUrgency:desc">Urgency</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase">
              <th className="py-3 pr-3">Ref No.</th>
              <th className="py-3 pr-3">Patient</th>
              <th className="py-3 pr-3">Age</th>
              <th className="py-3 pr-3">Complaint</th>
              <th className="py-3 pr-3">Submitted</th>
              <th className="py-3 pr-3">Urgency</th>
              <th className="py-3 pr-3">Status</th>
              <th className="py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {loading ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500">
                  Loading queue...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500">
                  No cases match the current filters.
                </td>
              </tr>
            ) : (
              items.map((row) => (
                <tr key={row._id} className="hover:bg-slate-50/80 transition">
                  <td className="py-3 pr-3 font-mono text-xs font-bold text-slate-900">
                    {row.referenceNumber}
                  </td>
                  <td className="py-3 pr-3 font-medium text-slate-800">{row.patientName}</td>
                  <td className="py-3 pr-3 text-slate-600">{row.age}</td>
                  <td className="py-3 pr-3 text-slate-700 max-w-xs truncate">{row.mainComplaint}</td>
                  <td className="py-3 pr-3 text-xs text-slate-500">
                    {new Date(row.submittedAt).toLocaleString()}
                  </td>
                  <td className="py-3 pr-3">
                    <UrgencyBadge urgency={row.highestUrgency} />
                  </td>
                  <td className="py-3 pr-3">
                    <StatusBadge status={row.status} />
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => navigate(`/doctor/assessments/${row._id}`)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-xs font-semibold text-blue-700 transition"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-600">
          <span>
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => fetchQueue(pagination.page - 1)}
              className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => fetchQueue(pagination.page + 1)}
              className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
