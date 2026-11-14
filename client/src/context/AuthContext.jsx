import { useCallback, useEffect, useMemo, useState } from "react";

import api from "../api/axios";
import { useToast } from "../components/ui/useToast";
import { AuthContext } from "./AuthContextValue";

const authClearedMessages = {
  SESSION_EXPIRED: "Your session expired. Please sign in again.",
  SESSION_INVALIDATED: "Your session ended because this account signed in elsewhere.",
  TOKEN_INVALID: "Your session could not be verified. Please sign in again.",
};

const getAuthKeys = () => {
  const isStaffPath = window.location.pathname.startsWith("/manager") || window.location.pathname.startsWith("/admin");
  return {
    tokenKey: isStaffPath ? "adnate-staff-token" : "adnate-token",
    userKey: isStaffPath ? "adnate-staff-user" : "adnate-user",
  };
};

export const AuthProvider = ({ children }) => {
  const toast = useToast();
  const [user, setUser] = useState(() => {
    const { userKey } = getAuthKeys();
    const storedUser = localStorage.getItem(userKey);
    return storedUser ? JSON.parse(storedUser) : null;
  });
  const [token, setToken] = useState(() => {
    const { tokenKey } = getAuthKeys();
    return localStorage.getItem(tokenKey);
  });

  useEffect(() => {
    const { userKey } = getAuthKeys();
    if (user) {
      localStorage.setItem(userKey, JSON.stringify(user));
      return;
    }

    localStorage.removeItem(userKey);
  }, [user]);

  useEffect(() => {
    const { tokenKey } = getAuthKeys();
    if (token) {
      localStorage.setItem(tokenKey, token);
      return;
    }

    localStorage.removeItem(tokenKey);
  }, [token]);

  useEffect(() => {
    if (!token) {
      return;
    }

    let isMounted = true;

    api
      .get("/users/me")
      .then(({ data }) => {
        if (isMounted) {
          setUser(data.user);
        }
      })
      .catch((error) => {
        if (!isMounted) {
          return;
        }

        if ([401, 403].includes(error.response?.status)) {
          setUser(null);
          setToken(null);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [token]);

  useEffect(() => {
    const clearAuth = (event) => {
      const hadUser = Boolean(user);
      setUser(null);
      setToken(null);

      const message = authClearedMessages[event.detail?.reason];

      if (message && hadUser) {
        toast.warning(message);
      }
    };

    window.addEventListener("adnate-auth-cleared", clearAuth);

    return () => {
      window.removeEventListener("adnate-auth-cleared", clearAuth);
    };
  }, [toast, user]);

  const login = useCallback(async (email, password) => {
    const { data } = await api.post("/auth/login", { email, password });

    setToken(data.token);
    setUser(data.user);

    return data.user;
  }, []);

  const setSessionUser = useCallback((nextUser) => {
    setUser(nextUser);
  }, []);

  const logout = useCallback(async () => {
    const { tokenKey } = getAuthKeys();
    const currentToken = localStorage.getItem(tokenKey);

    setUser(null);
    setToken(null);

    if (!currentToken) {
      return;
    }

    try {
      await api.post(
        "/auth/logout",
        null,
        {
          headers: {
            Authorization: `Bearer ${currentToken}`,
          },
        }
      );
    } catch {
      // The local session is already cleared; server logout is best-effort.
    }
  }, []);

  const authValue = useMemo(
    () => ({ user, token, login, logout, setSessionUser }),
    [user, token, login, logout, setSessionUser]
  );

  return (
    <AuthContext.Provider value={authValue}>
      {children}
    </AuthContext.Provider>
  );
};
