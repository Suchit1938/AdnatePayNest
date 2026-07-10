import axios from "axios";

const productionApiUrl = "https://securepaynest.onrender.com/api";
const fallbackApiUrl = import.meta.env.DEV ? "http://127.0.0.1:5000/api" : productionApiUrl;

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || fallbackApiUrl,
  withCredentials: true,
});

const authClearCodes = new Set(["SESSION_EXPIRED", "SESSION_INVALIDATED", "TOKEN_INVALID"]);

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("adnate-token");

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
      localStorage.removeItem("adnate-token");
      localStorage.removeItem("adnate-user");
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
