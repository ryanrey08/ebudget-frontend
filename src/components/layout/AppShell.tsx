"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAppSelector } from "@/store/hooks";
import { selectAuthStatus, selectCurrentUser } from "@/store/slices/authSlice";
import { selectSidebarCollapsed } from "@/store/slices/uiSlice";
import { useGetCurrentUserQuery } from "@/features/auth/services/authApi";
import { REDIRECT_PARAM } from "@/lib/auth/session";
import { ROUTES } from "@/lib/constants/routes";
import { Spinner } from "@/components/ui/Spinner";
import { ErrorState } from "@/components/shared/ErrorState";
import { EmptyState } from "@/components/shared/EmptyState";
import { requiredPermission } from "@/config/navigation";
import { hasPermission } from "@/features/auth/utils";
import { cn } from "@/lib/utils/cn";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";

/**
 * Authenticated application frame. Middleware already blocks requests without
 * a session cookie; this additionally resolves the current user
 * (GET /auth/me) and sends the visitor back to login if the session turns out
 * to be invalid. Protected content renders only once the user is loaded.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const status = useAppSelector(selectAuthStatus);
  const user = useAppSelector(selectCurrentUser);
  const collapsed = useAppSelector(selectSidebarCollapsed);
  const session = useGetCurrentUserQuery();

  useEffect(() => {
    if (status === "unauthenticated") {
      // Keep the intended destination (path and query) for after sign-in.
      const target = `${pathname}${typeof window !== "undefined" ? window.location.search : ""}`;
      router.replace(`${ROUTES.login}?${REDIRECT_PARAM}=${encodeURIComponent(target)}`);
    }
  }, [status, router, pathname]);

  // The session check failed for a reason other than an invalid session
  // (backend unreachable, timeout, server error): show it instead of redirecting.
  if (status === "checking" && session.isError && !session.isFetching) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <ErrorState error={session.error} onRetry={session.refetch} />
      </div>
    );
  }

  if (status !== "authenticated") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner className="size-8 text-brand-600" label={status === "checking" ? "Loading eBudget…" : "Redirecting…"} />
      </div>
    );
  }

  // Pages the sidebar hides from this user are not opened by typing their
  // address either. UI only: the backend still answers 403 to every request.
  const needed = requiredPermission(pathname);
  const allowed = !needed || hasPermission(user, needed);

  return (
    <div className="min-h-screen">
      <a
        href="#main-content"
        className="sr-only z-[60] rounded-lg bg-white px-4 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <Header />
      <Sidebar />
      <main
        id="main-content"
        className={cn(
          "pt-[72px] transition-[padding] duration-200",
          collapsed ? "lg:pl-20" : "lg:pl-[276px]",
        )}
      >
        <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">{allowed ? children : (
          <EmptyState title="You don't have access to this page" description="Your role doesn't include the permission this page needs. Ask an administrator if you need it." />
        )}</div>
      </main>
    </div>
  );
}
