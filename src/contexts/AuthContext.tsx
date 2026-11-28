import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, invalidateProductsCache } from '../lib/api';
import { auth, signOut } from '../lib/firebase';
import { saveGreenApiConfig } from '../lib/greenApi';
import { clearLegacyUnscopedCaches } from '../lib/shopStorage';
import type { UserData, Shop } from '../types';

interface AuthContextType {
  user: any; // We just store the decoded user representation
  userData: UserData | null;
  shopData: Shop | null;
  loading: boolean;
  login: (token: string, user: UserData, shop?: Shop) => void;
  updateShopData: (updatedShop: Shop) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  userData: null,
  shopData: null,
  loading: true,
  login: () => {},
  updateShopData: () => {},
  logout: () => {},
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<any>(() => {
    try {
      const raw = localStorage.getItem('auth_user');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });
  const [userData, setUserData] = useState<UserData | null>(() => {
    try {
      const raw = localStorage.getItem('auth_user');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });
  const [shopData, setShopData] = useState<Shop | null>(() => {
    try {
      const raw = localStorage.getItem('auth_shop');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });
  const [loading, setLoading] = useState(true);

  // Helper to ensure shopData is always available if shop or user has shopId
  const resolveShop = (u: any, s?: any): Shop | null => {
    if (s && s.shopId) return s;
    const fallbackId = s?.shopId || u?.shopId;
    if (!fallbackId) return null;
    return {
      shopId: fallbackId,
      name: s?.name || (u?.displayName ? `${u.displayName} Store` : 'MartGPT Store'),
      ownerName: s?.ownerName || u?.displayName || 'Store Owner',
      phone: s?.phone || '',
      email: s?.email || u?.email || '',
      address: s?.address || '',
      plan: s?.plan || 'free',
      createdAt: s?.createdAt || new Date().toISOString()
    } as any;
  };

  const syncShopSideCaches = (shop: Shop | null) => {
    if (!shop?.shopId) return;
    const ga = (shop as any)?.settings?.greenApi;
    if (ga && typeof ga === 'object') {
      saveGreenApiConfig(
        {
          idInstance: ga.idInstance || '',
          apiTokenInstance: ga.apiTokenInstance || '',
          apiUrl: ga.apiUrl || 'https://api.green-api.com',
          enabled: Boolean(ga.enabled)
        },
        shop.shopId
      );
    }
  };

  const updateShopData = (updatedShop: Shop) => {
    if (!updatedShop?.shopId) return;
    setShopData(updatedShop);
    try {
      localStorage.setItem('auth_shop', JSON.stringify(updatedShop));
    } catch {}
    syncShopSideCaches(updatedShop);
  };

  const login = (token: string, u: UserData, s?: Shop) => {
    const resolvedShop = resolveShop(u, s);
    if (shopData?.shopId && resolvedShop?.shopId && shopData.shopId !== resolvedShop.shopId) {
      invalidateProductsCache();
      clearLegacyUnscopedCaches();
    }
    clearLegacyUnscopedCaches();
    localStorage.setItem('auth_token', token);
    localStorage.setItem('auth_user', JSON.stringify(u));
    setUser(u);
    setUserData(u);
    if (resolvedShop) {
      setShopData(resolvedShop);
      localStorage.setItem('auth_shop', JSON.stringify(resolvedShop));
      syncShopSideCaches(resolvedShop);
    }
  };

  const logout = () => {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    localStorage.removeItem('auth_shop');
    invalidateProductsCache();
    clearLegacyUnscopedCaches();
    try {
      signOut(auth);
    } catch (_e) {}
    setUser(null);
    setUserData(null);
    setShopData(null);
  };

  useEffect(() => {
    const initAuth = async () => {
      clearLegacyUnscopedCaches();
      const token = localStorage.getItem('auth_token');
      if (token) {
        try {
          const res = await api.auth.me();
          if (res && res.user) {
            setUser(res.user);
            setUserData(res.user);
            localStorage.setItem('auth_user', JSON.stringify(res.user));
            const resolvedShop = resolveShop(res.user, res.shop);
            if (resolvedShop) {
              setShopData(resolvedShop);
              localStorage.setItem('auth_shop', JSON.stringify(resolvedShop));
              syncShopSideCaches(resolvedShop);
            }
          }
        } catch (error: any) {
          console.warn('Backend session check notice (preserving local offline session):', error?.message || error);
          // CRITICAL FIX: NEVER logout if backend is offline or network drops!
          // Only logout if the backend explicitly replied with 401 Unauthorized or 403 Forbidden.
          const status = error?.status || error?.response?.status;
          if (status === 401 || status === 403) {
            logout();
          }
        }
      }
      setLoading(false);
    };

    initAuth();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-sm font-medium text-slate-300">Starting MartGPT...</p>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, userData, shopData, loading, login, updateShopData, logout }}>
      {children}
    </AuthContext.Provider>
  );
};
