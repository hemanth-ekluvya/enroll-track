import { useQuery } from "@tanstack/react-query";
import { apiGet, ApiError } from "./api";
import type { PublicOrg, UserSelf } from "./types";

export const ME_KEY = ["me"] as const;

export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: () => apiGet<UserSelf>("/auth/me"),
    retry: (count, err) => !(err instanceof ApiError && err.status === 401) && count < 1,
    staleTime: 60_000,
  });
}

export function usePublicOrg() {
  return useQuery({
    queryKey: ["org-public"],
    queryFn: () => apiGet<PublicOrg>("/org/public"),
    staleTime: 5 * 60_000,
  });
}

/** Build a query string, skipping empty values. */
export function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}
