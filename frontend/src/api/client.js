import axios from 'axios';

const rawBase = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? 'https://doctorhelp-in-1.onrender.com/api' : '/api')
).replace(/\/$/, '');

const API_BASE = rawBase.endsWith('/api') ? rawBase : `${rawBase}/api`;

const api = axios.create({
  baseURL: API_BASE,
  timeout: 65000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('ht_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !err.config?.url?.includes('/auth/login')) {
      localStorage.removeItem('ht_token');
      localStorage.removeItem('ht_user');
    }
    return Promise.reject(err);
  }
);

export default api;
