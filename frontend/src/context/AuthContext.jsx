import { createContext, useContext, useEffect, useState } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem('ht_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [patientProfile, setPatientProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('ht_token');
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get('/auth/me')
      .then((res) => {
        setUser(res.data.user);
        setPatientProfile(res.data.patientProfile || null);
        localStorage.setItem('ht_user', JSON.stringify(res.data.user));
      })
      .catch(() => {
        localStorage.removeItem('ht_token');
        localStorage.removeItem('ht_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (credentials) => {
    const res = await api.post('/auth/login', credentials);
    localStorage.setItem('ht_token', res.data.token);
    localStorage.setItem('ht_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    setPatientProfile(res.data.patientProfile || null);
    return res.data.user;
  };

  const register = async (payload) => {
    const res = await api.post('/auth/register', payload);
    localStorage.setItem('ht_token', res.data.token);
    localStorage.setItem('ht_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    setPatientProfile(res.data.patientProfile || null);
    return res.data.user;
  };

  const logout = () => {
    localStorage.removeItem('ht_token');
    localStorage.removeItem('ht_user');
    setUser(null);
    setPatientProfile(null);
  };

  const refreshProfile = async () => {
    const res = await api.get('/auth/me');
    setUser(res.data.user);
    setPatientProfile(res.data.patientProfile || null);
  };

  return (
    <AuthContext.Provider
      value={{ user, patientProfile, loading, login, register, logout, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
