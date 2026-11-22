"use client";
import React, { createContext, useContext, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
export type UserRole = "SUPER_ADMIN" | "SELECTOR_RH" | "SELECTOR_TECHNIQUE";
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  roleTitle: string;
  roleSubtitle: string;
  badgeLabel: string;
}
interface AuthContextType {
  user: AuthUser | null;
  role: UserRole | null;
  isLoading: boolean;
  canSwitchRole: boolean;
  refreshUser: () => Promise<void>;
  logout: () => void;
}
const AuthContext = createContext<AuthContextType | undefined>(undefined);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [canSwitchRole, setCanSwitchRole] = useState(false);
  const router = useRouter();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/me", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          setUser(null);
          return;
        }
        const data = await response.json();
        setUser(data.user ?? null);
        setCanSwitchRole(data.canSwitchRole === true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUser(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, []);
  const logout = async () => {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) throw new Error("La déconnexion a échoué.");
    setUser(null);
    router.push("/login");
    router.refresh();
  };
  const refreshUser = async () => {
    const response = await fetch("/api/auth/me", { cache: "no-store" });
    if (!response.ok) throw new Error("Chargement du compte impossible.");
    const data = await response.json();
    setUser(data.user ?? null);
    setCanSwitchRole(data.canSwitchRole === true);
  };
  return (
    <AuthContext.Provider
      value={{ user, role: user?.role ?? null, isLoading, canSwitchRole, refreshUser, logout }}
    >
      <React.Fragment key={user?.id ?? "anonymous"}>{children}</React.Fragment>
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
