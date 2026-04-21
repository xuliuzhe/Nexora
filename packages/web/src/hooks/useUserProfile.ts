import { useState, useEffect } from "react";
import type { UserProfile } from "@nexora/shared";

/**
 * Hook to get current user profile from system settings
 */
export function useUserProfile() {
  const [user, setUser] = useState<UserProfile>({
    name: "User",
    displayName: undefined,
    email: undefined,
    avatar: undefined,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((settings) => {
        if (settings.user) {
          setUser(settings.user);
        }
      })
      .catch((err) => console.error("Failed to load user profile:", err))
      .finally(() => setLoading(false));
  }, []);

  return { user, loading };
}
