import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import { QrCode, Search, Camera, AlertCircle } from 'lucide-react';
import api from '../../api/client';

export default function DoctorQRScanner() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [refInput, setRefInput] = useState(searchParams.get('ref') || '');
  const [tokenInput, setTokenInput] = useState(searchParams.get('token') || '');
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const scannerRef = useRef(null);

  // Auto-lookup if navigated via QR URL (/doctor/lookup?token=...) or ?ref=...
  useEffect(() => {
    const t = searchParams.get('token');
    const r = searchParams.get('ref');
    if (t) lookupByToken(t);
    else if (r) lookupByReference(r);

    return () => {
      stopScanner();
    };
  }, [searchParams]);

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        await scannerRef.current.clear();
      } catch {
        // ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  const startScanner = async () => {
    setError('');
    try {
      const html5QrCode = new Html5Qrcode('qr-reader-region');
      scannerRef.current = html5QrCode;
      setScanning(true);
      await html5QrCode.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        async (decodedText) => {
          await stopScanner();
          await lookupByToken(decodedText);
        }
      );
    } catch {
      setScanning(false);
      setError('Camera QR scanner unavailable. Please paste the QR token/URL or enter the Reference Number.');
    }
  };

  const lookupByToken = async (rawToken) => {
    setError('');
    setLoading(true);
    try {
      const res = await api.get('/doctor/lookup/qr', { params: { token: rawToken } });
      navigate(`/doctor/assessments/${res.data.assessment._id}`, { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || 'QR lookup failed. Verify authorization and token.');
    } finally {
      setLoading(false);
    }
  };

  const lookupByReference = async (ref) => {
    setError('');
    setLoading(true);
    try {
      const res = await api.get(`/doctor/lookup/ref/${encodeURIComponent(ref.trim().toUpperCase())}`);
      navigate(`/doctor/assessments/${res.data.assessment._id}`, { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || 'No assessment found for that reference number.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
            <QrCode className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">QR Scanner &amp; Reference Lookup</h1>
            <p className="text-xs text-slate-500">
              Authorized doctor access only. All lookups are recorded in the audit log.
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          {/* Method 1: QR Camera Scanner */}
          <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Method 1: Scan Patient QR Code</h2>
            <div
              id="qr-reader-region"
              className="w-full min-h-[200px] rounded-xl bg-slate-200/70 overflow-hidden flex items-center justify-center text-xs text-slate-500"
            >
              {!scanning && 'Camera preview will appear here'}
            </div>
            {!scanning ? (
              <button
                type="button"
                onClick={startScanner}
                className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" />
                <span>Start Camera Scanner</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopScanner}
                className="w-full py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
              >
                Stop Scanner
              </button>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (tokenInput.trim()) lookupByToken(tokenInput.trim());
              }}
              className="pt-2 border-t border-slate-200 space-y-2"
            >
              <label className="block text-xs font-semibold text-slate-600">
                Or paste QR URL / Token
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Paste QR token or URL..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-semibold"
                >
                  Open
                </button>
              </div>
            </form>
          </div>

          {/* Method 2: Reference Number */}
          <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Method 2: Lookup by Reference Number</h2>
              <p className="text-xs text-slate-500">
                Enter the patient&apos;s unique assessment reference number (e.g., HT-2026-000001).
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (refInput.trim()) lookupByReference(refInput);
                }}
                className="space-y-3"
              >
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={refInput}
                    onChange={(e) => setRefInput(e.target.value)}
                    placeholder="HT-2026-000001"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono uppercase"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
                >
                  {loading ? 'Searching...' : 'Retrieve Assessment'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
