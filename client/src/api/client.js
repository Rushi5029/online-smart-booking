import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api`
  : '/api';

export const SOCKET_URL = import.meta.env.VITE_API_URL
  ? import.meta.env.VITE_API_URL.replace(/\/$/, '')
  : undefined; // uses same origin / Vite proxy in dev

const api = axios.create({
  baseURL,
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('ritc_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.url?.includes('/auth/login')) {
      localStorage.removeItem('ritc_token');
      localStorage.removeItem('ritc_user');
    }
    return Promise.reject(error);
  }
);

export const releaseSeatsBeacon = ({ trainNumber, journeyDate, coach, seatNumbers } = {}) => {
  const token = localStorage.getItem('ritc_token');
  if (!token) return;
  const url = `${baseURL}/seats/release-beacon`;
  const payload = JSON.stringify({
    token,
    trainNumber,
    journeyDate,
    coach,
    seatNumbers,
  });

  if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
    const blob = new Blob([payload], { type: 'application/json' });
    const sent = navigator.sendBeacon(url, blob);
    if (sent) return;
  }

  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: true,
  }).catch(() => {});
};

export default api;
