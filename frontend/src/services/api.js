import axios from 'axios';

const isLocalhost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
const isHttps = window.location.protocol === 'https:';
const API_URL = isLocalhost && !isHttps
  ? (import.meta.env.VITE_API_URL || 'http://localhost:5000/api')
  : '/api';

const api = axios.create({
  baseURL: API_URL,
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('smart_campus_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const code = error.response?.data?.code;
    if (status === 401 && ['TOKEN_EXPIRED', 'INVALID_TOKEN', 'NO_TOKEN', 'USER_INACTIVE'].includes(code)) {
      localStorage.removeItem('smart_campus_token');
      localStorage.removeItem('smart_campus_user');
      if (!window.location.pathname.includes('/login')) {
        window.location.href = '/login?expired=1';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
