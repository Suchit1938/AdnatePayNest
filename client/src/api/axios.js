import axios from "axios";

const productionApiUrl = "https://securepaynest.onrender.com/api";
const fallbackApiUrl = import.meta.env.DEV ? "http://127.0.0.1:5000/api" : productionApiUrl;

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || fallbackApiUrl,
  withCredentials: true,
});

const authClearCodes = new Set(["SESSION_EXPIRED", "SESSION_INVALIDATED", "TOKEN_INVALID"]);

const getAuthKeys = () => {
  const isStaffPath = window.location.pathname.startsWith("/manager") || window.location.pathname.startsWith("/admin");
  return {
    tokenKey: isStaffPath ? "adnate-staff-token" : "adnate-token",
    userKey: isStaffPath ? "adnate-staff-user" : "adnate-user",
  };
};

api.interceptors.request.use((config) => {
  const { tokenKey } = getAuthKeys();
  const token = localStorage.getItem(tokenKey);

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const authCode = error.response?.data?.code;

    if (error.response?.status === 401 && authClearCodes.has(authCode)) {
      const { tokenKey, userKey } = getAuthKeys();
      localStorage.removeItem(tokenKey);
      localStorage.removeItem(userKey);
      window.dispatchEvent(
        new CustomEvent("adnate-auth-cleared", {
          detail: { reason: authCode },
        })
      );
    }

    return Promise.reject(error);
  }
);

export default api;
