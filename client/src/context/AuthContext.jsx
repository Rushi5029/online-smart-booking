import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import api, { SOCKET_URL } from '../api/client';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('ritc_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('ritc_token'));
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('ritc_token')));
  const [socket, setSocket] = useState(null);

  // Verify token on app load
  useEffect(() => {
    let active = true;
    const verify = async () => {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const { data } = await api.get('/auth/me');
        if (active) {
          setUser(data.user);
          localStorage.setItem('ritc_user', JSON.stringify(data.user));
        }
      } catch {
        if (active) {
          setToken(null);
          setUser(null);
          localStorage.removeItem('ritc_token');
          localStorage.removeItem('ritc_user');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    verify();
    return () => {
      active = false;
    };
  }, [token]);

  // Connect Socket.IO once authenticated for instant seat lock broadcasts
  useEffect(() => {
    if (!token) {
      if (socket) {
        socket.disconnect();
        setSocket(null);
      }
      return undefined;
    }

    const s = io(SOCKET_URL || '/', {
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });
    s.on('connect', () => {
      s.emit('user:identify', { token });
    });
    setSocket(s);

    return () => {
      s.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const login = useCallback(async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('ritc_token', data.token);
    localStorage.setItem('ritc_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    return data;
  }, []);

  const requestLoginOtp = useCallback(async (email) => {
    const { data } = await api.post('/auth/login-otp/send', { email });
    return data;
  }, []);

  const loginWithOtp = useCallback(async (email, otp) => {
    const { data } = await api.post('/auth/login-otp/verify', { email, otp });
    localStorage.setItem('ritc_token', data.token);
    localStorage.setItem('ritc_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    return data;
  }, []);

  const register = useCallback(async ({ name, email, password, phone }) => {
    const { data } = await api.post('/auth/register', { name, email, password, phone });
    localStorage.setItem('ritc_token', data.token);
    localStorage.setItem('ritc_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    return data;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('ritc_token');
    localStorage.removeItem('ritc_user');
    setToken(null);
    setUser(null);
    if (socket) {
      socket.disconnect();
      setSocket(null);
    }
  }, [socket]);

  return (
    <AuthContext.Provider value={{ user, token, loading, socket, login, requestLoginOtp, loginWithOtp, register, logout, isAuthenticated: Boolean(user && token) }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
