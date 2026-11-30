import { useEffect, useState } from "react";
import { refreshToken } from "@/features/auth/auth.api";
import { useAuthStore } from "@/features/auth/authStore";

interface AuthInitializerProps {
  children: React.ReactNode;
}

/**
 * AuthInitializer — on mount, attempts to silently restore the session using
 * the HttpOnly refresh-token cookie. If successful, the Zustand auth store is
 * populated. The index.html splash stays up while this runs so route guards
 * don't flash the wrong page.
 */
export function AuthInitializer({ children }: AuthInitializerProps) {
  const { setAuth } = useAuthStore();
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    refreshToken()
      .then(({ user, accessToken }) => {
        setAuth(user, accessToken);
      })
      .catch(() => {
        // No valid session — user will land on /login, which is correct
      })
      .finally(() => {
        setIsReady(true);
        document.getElementById("splash")?.remove(); // splash lives in index.html
      });
  }, [setAuth]);

  // index.html's #splash covers the screen until the session check finishes
  if (!isReady) return null;

  return <>{children}</>;
}
