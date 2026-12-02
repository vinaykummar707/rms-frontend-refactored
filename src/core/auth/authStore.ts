import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ILoggedUser } from "@/shared/types/user";
import type { AccessProfile } from "@/core/access/types";

export interface AuthState {
  isAuthenticated: boolean;
  user: ILoggedUser | null;
  accessProfile: AccessProfile | null;
  rememberMe: boolean;
  setRememberMe: (val: boolean) => void;
  login: (user: ILoggedUser, accessProfile?: AccessProfile | null) => void;
  setAccessProfile: (accessProfile: AccessProfile | null) => void;
  logout: () => void;
  updateUser: (patch: Partial<ILoggedUser>) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      isAuthenticated: false,
      user: null,
      accessProfile: null,
      rememberMe: true,
      setRememberMe: (rememberMe) => set({ rememberMe }),
      login: (user, accessProfile = null) =>
        set({ isAuthenticated: true, user, accessProfile }),
      setAccessProfile: (accessProfile) => set({ accessProfile }),
      logout: () => {
        set({ isAuthenticated: false, user: null, accessProfile: null });
        try {
          sessionStorage.clear();
        } catch {
          // Ignore storage access errors
        }
      },
      updateUser: (patch) =>
        set((state) => ({
          user: state.user ? { ...state.user, ...patch } : null,
        })),
    }),
    {
      name: "logged-user-store",
      partialize: (state) => ({
        isAuthenticated: state.isAuthenticated,
        user: state.user,
        accessProfile: state.accessProfile,
        rememberMe: state.rememberMe,
      }),
    }
  )
);

export default useAuthStore;

