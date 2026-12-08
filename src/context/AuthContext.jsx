import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { authService } from '../services/api';

const AuthContext = createContext();

const MAX_VERIFY_RETRIES = 3;

export const AuthProvider = ({ children }) => {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');
  const isAdminLoginRoute = location.pathname === '/admin/login';

  // 1. Independent Customer Session State
  const [customerUser, setCustomerUser] = useState(() => {
    try {
      const stored = localStorage.getItem('tee_customer_user') || localStorage.getItem('tee_user');
      if (!stored) return null;
      const parsed = JSON.parse(stored);
      return parsed?.role !== 'admin' ? parsed : null;
    } catch {
      return null;
    }
  });
  const [customerToken, setCustomerToken] = useState(() => {
    return localStorage.getItem('tee_customer_token') || localStorage.getItem('tee_auth_token') || null;
  });
  const [customerLoading, setCustomerLoading] = useState(() => {
    const tok = localStorage.getItem('tee_customer_token') || localStorage.getItem('tee_auth_token');
    return Boolean(tok) && !window.location.pathname.startsWith('/admin');
  });

  // 2. Independent Admin Session State
  const [adminUser, setAdminUser] = useState(() => {
    try {
      const stored = localStorage.getItem('tee_admin_user');
      if (!stored) return null;
      const parsed = JSON.parse(stored);
      return parsed?.role === 'admin' ? parsed : null;
    } catch {
      return null;
    }
  });
  const [adminToken, setAdminToken] = useState(() => {
    return localStorage.getItem('tee_admin_token') || null;
  });
  const [adminVerified, setAdminVerified] = useState(false);
  const [adminLoading, setAdminLoading] = useState(() => {
    const tok = localStorage.getItem('tee_admin_token');
    return Boolean(tok) && window.location.pathname.startsWith('/admin') && window.location.pathname !== '/admin/login';
  });

  const [backendUnavailable, setBackendUnavailable] = useState(false);
  const customerRetryTimer = useRef(null);
  const adminRetryTimer = useRef(null);

  const customerLogout = useCallback(() => {
    if (customerRetryTimer.current) clearTimeout(customerRetryTimer.current);
    setCustomerUser(null);
    setCustomerToken(null);
    setCustomerLoading(false);
    localStorage.removeItem('tee_customer_token');
    localStorage.removeItem('tee_customer_user');
    localStorage.removeItem('tee_auth_token');
    localStorage.removeItem('tee_user');
    sessionStorage.removeItem('tee_login_redirect');
  }, []);

  const adminLogout = useCallback(() => {
    if (adminRetryTimer.current) clearTimeout(adminRetryTimer.current);
    setAdminUser(null);
    setAdminToken(null);
    setAdminVerified(false);
    setAdminLoading(false);
    localStorage.removeItem('tee_admin_token');
    localStorage.removeItem('tee_admin_user');
  }, []);

  // Validate Customer Token ONLY on customer routes
  useEffect(() => {
    if (isAdminRoute) {
      setCustomerLoading(false);
      return undefined;
    }
    if (!customerToken) {
      setCustomerLoading(false);
      return undefined;
    }

    let cancelled = false;

    const verifyCustomer = async (attempt = 0) => {
      if (attempt === 0) setCustomerLoading(true);
      try {
        const res = await authService.getMe(customerToken);
        if (cancelled) return;
        if (res?.success && res.user && res.user.role !== 'admin') {
          setCustomerUser(res.user);
          setBackendUnavailable(false);
          localStorage.setItem('tee_customer_user', JSON.stringify(res.user));
        } else {
          customerLogout();
        }
        setCustomerLoading(false);
      } catch (err) {
        if (cancelled) return;
        const status = err.status || err.response?.status;
        if (status === 401 || status === 403) {
          customerLogout();
          return;
        }
        if (err.isNetworkError || status === 503) {
          setBackendUnavailable(true);
          if (attempt < MAX_VERIFY_RETRIES) {
            const delay = Math.pow(2, attempt + 1) * 1000;
            customerRetryTimer.current = setTimeout(() => verifyCustomer(attempt + 1), delay);
          } else {
            setCustomerLoading(false);
          }
        } else {
          setCustomerLoading(false);
        }
      }
    };

    verifyCustomer(0);

    return () => {
      cancelled = true;
      if (customerRetryTimer.current) clearTimeout(customerRetryTimer.current);
    };
  }, [customerToken, isAdminRoute, customerLogout]);

  // Validate Admin Token ONLY on admin routes (excluding /admin/login)
  useEffect(() => {
    if (!isAdminRoute || isAdminLoginRoute) {
      setAdminLoading(false);
      return undefined;
    }
    if (!adminToken) {
      setAdminVerified(false);
      setAdminLoading(false);
      return undefined;
    }

    let cancelled = false;

    const verifyAdmin = async (attempt = 0) => {
      if (attempt === 0) setAdminLoading(true);
      try {
        const res = await authService.getAdminMe(adminToken);
        if (cancelled) return;
        if (res?.success && res.user && res.user.role === 'admin') {
          setAdminUser(res.user);
          setAdminVerified(true);
          setBackendUnavailable(false);
          localStorage.setItem('tee_admin_user', JSON.stringify(res.user));
        } else {
          adminLogout();
        }
        setAdminLoading(false);
      } catch (err) {
        if (cancelled) return;
        const status = err.status || err.response?.status;
        if (status === 401 || status === 403) {
          adminLogout();
          return;
        }
        if (err.isNetworkError || status === 503) {
          setBackendUnavailable(true);
          if (attempt < MAX_VERIFY_RETRIES) {
            const delay = Math.pow(2, attempt + 1) * 1000;
            adminRetryTimer.current = setTimeout(() => verifyAdmin(attempt + 1), delay);
          } else {
            setAdminLoading(false);
          }
        } else {
          setAdminLoading(false);
        }
      }
    };

    verifyAdmin(0);

    return () => {
      cancelled = true;
      if (adminRetryTimer.current) clearTimeout(adminRetryTimer.current);
    };
  }, [adminToken, isAdminRoute, isAdminLoginRoute, adminLogout]);

  // Customer Login (Strictly for customers)
  const customerLogin = async (emailOrPhone, password) => {
    const res = await authService.login({
      email: emailOrPhone,
      phone: emailOrPhone,
      identifier: emailOrPhone,
      password
    });
    if (res?.success) {
      if (res.user?.role === 'admin') {
        throw new Error('Administrator accounts must sign in through the dedicated Admin Portal.');
      }
      setCustomerToken(res.token);
      setCustomerUser(res.user);
      setBackendUnavailable(false);
      localStorage.setItem('tee_customer_token', res.token);
      localStorage.setItem('tee_customer_user', JSON.stringify(res.user));
    }
    return res;
  };

  // Customer Register (Always creates customer role)
  const customerRegister = async (userData) => {
    const res = await authService.register(userData);
    if (res?.success) {
      setCustomerToken(res.token);
      setCustomerUser(res.user);
      setBackendUnavailable(false);
      localStorage.setItem('tee_customer_token', res.token);
      localStorage.setItem('tee_customer_user', JSON.stringify(res.user));
    }
    return res;
  };

  // Admin Login (Strictly for admin role via dedicated /api/auth/admin/login)
  const adminLogin = async (email, password) => {
    const res = await authService.adminLogin({ email, password });
    if (res?.success) {
      if (res.user?.role !== 'admin') {
        throw new Error('Access denied. Administrator privileges required.');
      }
      setAdminToken(res.token);
      setAdminUser(res.user);
      setAdminVerified(true);
      setBackendUnavailable(false);
      localStorage.setItem('tee_admin_token', res.token);
      localStorage.setItem('tee_admin_user', JSON.stringify(res.user));
    }
    return res;
  };

  const updateCustomerUser = (updated) => {
    setCustomerUser((prev) => {
      const next = { ...prev, ...updated };
      localStorage.setItem('tee_customer_user', JSON.stringify(next));
      return next;
    });
  };

  const isAuthenticated = Boolean(customerToken && customerUser && customerUser.role !== 'admin');
  const isAdminAuthenticated = Boolean(adminToken && adminUser && adminUser.role === 'admin' && adminVerified);

  return (
    <AuthContext.Provider
      value={{
        // Customer state & methods
        user: customerUser,
        token: customerToken,
        customerUser,
        customerToken,
        isAuthenticated,
        customerLoading,
        login: customerLogin,
        register: customerRegister,
        logout: customerLogout,
        updateUser: updateCustomerUser,

        // Admin state & methods
        adminUser,
        adminToken,
        isAdminAuthenticated,
        isAdmin: isAdminAuthenticated,
        adminLoading,
        adminVerified,
        adminLogin,
        adminLogout,

        // Shared connectivity & loading state
        backendUnavailable,
        loading: isAdminRoute ? adminLoading : customerLoading
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
