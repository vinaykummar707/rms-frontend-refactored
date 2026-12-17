import { useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuthStore } from "@/core/auth/authStore";
import { validateCurrentSession } from "@/core/auth/authService";
import { notify } from "@/core/notifications/notificationService";
import { ROUTES } from "@/navigation/routes";
import { Spinner } from "@/components/ui/spinner";
import { MaintenanceGuard } from "@/components/maintenance/MaintenanceGuard";

interface AuthGuardProps {
  children: ReactNode;
}

export function AuthGuard({ children }: AuthGuardProps) {
  const { isAuthenticated, user, logout } = useAuthStore();
  const [isValidating, setIsValidating] = useState(true);
  const [isSessionValid, setIsSessionValid] = useState(isAuthenticated);

  useEffect(() => {
    let isMounted = true;

    const validateSession = async () => {
      if (!isAuthenticated || !user) {
        if (isMounted) {
          setIsSessionValid(false);
          setIsValidating(false);
        }
        return;
      }

      try {
        const result = await validateCurrentSession();
        if (!isMounted) return;

        if (!result.isValid) {
          notify.error("Your session is invalid or inactive. Please sign in again.");
          logout();
          setIsSessionValid(false);
          return;
        }

        setIsSessionValid(true);
      } catch (err) {
        console.error("Session validation error:", err);
      } finally {
        if (isMounted) {
          setIsValidating(false);
        }
      }
    };

    validateSession();

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, user?.id, logout]);

  if (!isAuthenticated || !isSessionValid) {
    return <Navigate to={ROUTES.LOGIN} replace />;
  }

  if (isValidating) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <Spinner className="size-8 text-brand-text" />
          <span className="text-sm text-muted-foreground">Verifying session...</span>
        </div>
      </div>
    );
  }

  return <MaintenanceGuard scope="global">{children}</MaintenanceGuard>;
}

