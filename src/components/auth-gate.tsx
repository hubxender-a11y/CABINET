"use client";

import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import {
  expireSession,
  getSessionToken,
  sessionExpiration,
  sessionRole,
  sessionWorkspaceKey,
  setSessionToken,
  shouldRenewSession,
  SESSION_EXPIRED_EVENT,
  subscribeToSession,
} from "@/lib/session";

import { apiRequest } from "@/lib/api";

const requiresSession = Boolean(process.env.NEXT_PUBLIC_API_URL);
const getServerSession = () => undefined;
const expiredSession = Symbol("expired session");

function getBrowserSession(): string | typeof expiredSession | null {
  const token = getSessionToken();
  return token && sessionExpiration(token) <= Date.now() ? expiredSession : token;
}

function returnPath() {
  const requested = new URLSearchParams(window.location.search).get("next");
  if (!requested?.startsWith("/")) return "/";
  const target = new URL(requested, window.location.origin);
  return target.origin === window.location.origin && target.pathname !== "/login"
    ? target.pathname + target.search + target.hash
    : "/";
}

export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const token = useSyncExternalStore<string | typeof expiredSession | null | undefined>(
    subscribeToSession,
    getBrowserSession,
    getServerSession,
  );
  const expired = useRef(false);
  const lastActivity = useRef(0);
  const renewing = useRef<string | null>(null);
  const finalToken = useRef<string | null>(null);
  const lastAttempt = useRef({ token: "", at: 0 });
  const isLogin = pathname === "/login";
  const assetOnly = typeof token === "string" && sessionRole(token) === "ASSET_MANAGER";
  const isAssetPage = pathname === "/patrimoine" || pathname.startsWith("/patrimoine/");

  useEffect(() => {
    const onExpired = () => { expired.current = true; };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  useEffect(() => {
    if (!requiresSession || !token) return;
    if (token === expiredSession) {
      expireSession(getSessionToken());
      return;
    }
    const timeout = window.setTimeout(() => expireSession(token), Math.max(0, sessionExpiration(token) - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [token]);

  useEffect(() => {
    if (!requiresSession || isLogin || typeof token !== "string") return;
    const check = () => {
      const now = Date.now();
      if (getSessionToken() !== token || renewing.current || finalToken.current === token ||
        (lastAttempt.current.token === token && now - lastAttempt.current.at < 30_000) ||
        !shouldRenewSession(sessionExpiration(token), lastActivity.current, now, !document.hidden)) return;
      renewing.current = token;
      lastAttempt.current = { token, at: now };
      void apiRequest<{ accessToken: string | null }>("/auth/renew", { method: "POST" })
        .then(({ accessToken }) => {
          if (getSessionToken() !== token) return;
          if (typeof accessToken === "string" && sessionExpiration(accessToken) > sessionExpiration(token)) {
            setSessionToken(accessToken);
          } else {
            finalToken.current = token;
          }
        })
        .catch(() => { /* A temporary network failure must not end the current session. */ })
        .finally(() => { if (renewing.current === token) renewing.current = null; });
    };
    const onActivity = (event: Event) => {
      if (!event.isTrusted) return;
      lastActivity.current = Date.now();
      check();
    };
    const events = ["pointerdown", "keydown", "input", "wheel", "touchstart"];
    for (const event of events) window.addEventListener(event, onActivity, { passive: true });
    document.addEventListener("visibilitychange", check);
    const interval = window.setInterval(check, 20_000);
    return () => {
      for (const event of events) window.removeEventListener(event, onActivity);
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(interval);
    };
  }, [isLogin, token]);

  useEffect(() => {
    if (!requiresSession || token === undefined || token === expiredSession) return;
    if (assetOnly && !isAssetPage) {
      router.replace("/patrimoine");
    } else if (!isLogin && !token) {
      const query = new URLSearchParams();
      if (expired.current) {
        query.set("reason", "session-expired");
        expired.current = false;
      }
      if (pathname !== "/") query.set("next", pathname + window.location.search);
      router.replace(query.size ? `/login?${query}` : "/login");
    } else if (isLogin && token) {
      router.replace(
        sessionRole(token) === "PLATFORM_SUPER_ADMIN"
          ? "/platform-admin"
          : sessionRole(token) === "PLATFORM_MANAGING_PARTNER"
            ? "/managing-partner"
          : returnPath(),
      );
    }
  }, [assetOnly, isAssetPage, isLogin, pathname, router, token]);

  if (!requiresSession) return children;
  if ((!assetOnly || isAssetPage) && (isLogin ? token === null : typeof token === "string")) {
    return <Fragment key={typeof token === "string" ? sessionWorkspaceKey(token) : "login"}>{children}</Fragment>;
  }
  return (
    <div role="status" className="flex min-h-screen items-center justify-center text-sm text-slate-500">
      Vérification de la session…
    </div>
  );
}
