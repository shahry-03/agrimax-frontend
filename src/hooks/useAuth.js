import { useCallback } from 'react';
import useAppStore from '../store/useAppStore';

export function checkTokenExpired(jwtToken) {
  if (!jwtToken || typeof window === 'undefined') return true;
  try {
    const base64Url = jwtToken.split('.')[1];
    if (!base64Url) return true;
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      window.atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    const { exp } = JSON.parse(jsonPayload);
    return typeof exp === 'number' && exp * 1000 < Date.now();
  } catch {
    return true;
  }
}

/**
 * useAuth — Advanced Hook for managing JWT tokens, user authentication, and roles.
 * Features:
 * - Role-Based Access Control (RBAC) helpers.
 * - User Initials generator for Avatars.
 * - Token Expiry check (JWT decode).
 */
export function useAuth() {
  const { 
    user, 
    token, 
    isAuthenticated, 
    login, 
    logout, 
    sessionId, 
    resetSessionId 
  } = useAppStore();

  // 1. Role Checking (Industry Standard)
  const normalizedRole =
    typeof user?.role === 'string' && user.role.toUpperCase() !== 'ANONYMOUS'
      ? user.role.toUpperCase()
      : null;
  const hasRole = (role) => normalizedRole === role;
  const hasAnyRole = (roles) => roles.includes(normalizedRole);

  const isFarmer = hasRole('FARMER') || (!normalizedRole && !user?.email);
  const isBuyer = hasRole('BUYER');
  const isAdmin = hasRole('ADMIN');
  const isDelivery = hasRole('DELIVERY');
  const isGuest = !isAuthenticated;

  // 2. Avatar Initials (e.g., "Ali Khan" -> "AK")
  const getUserInitials = () => {
    if (!user?.name) return isBuyer ? '💼' : '👨‍🌾';
    return user.name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const isTokenExpired = useCallback(() => checkTokenExpired(token), [token]);

  return {
    // Core State
    user,
    token,
    isAuthenticated,
    isGuest,
    sessionId,
    
    // Roles
    isFarmer,
    isBuyer,
    isAdmin,
    isDelivery,
    hasRole,
    hasAnyRole,

    // Actions
    login,
    logout,
    resetSessionId,
    
    // Helpers
    getUserInitials,
    isTokenExpired,
  };
}

export default useAuth;