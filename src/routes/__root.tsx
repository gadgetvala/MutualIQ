import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { AppShell } from "@/components/layout/AppShell";
import { AddFundModal } from "@/components/funds/AddFundModal";
import { ApiMonitor } from "@/components/ui/ApiMonitor";
import { Toaster } from "@/components/ui/sonner";
import { useUIStore } from "@/store/ui";
import { useEffect, useState } from "react";

import appCss from "../styles.css?url";

const faviconSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="g" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
      <stop stop-color="oklch(0.55 0.14 245)"/>
      <stop offset="1" stop-color="oklch(0.45 0.12 240)"/>
    </linearGradient>
  </defs>
  <rect x="8" y="8" width="48" height="48" rx="12" fill="url(#g)"/>
  <path
    d="M20 40L30 30L36 36L46 22M38 22H46V30"
    stroke="white"
    stroke-width="4.5"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
</svg>
`;

const faviconHref = `data:image/svg+xml,${encodeURIComponent(faviconSvg)}`;

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "MutualIQ — Mutual fund portfolio intelligence" },
      {
        name: "description",
        content:
          "Track your mutual fund portfolio, detect overlap, and analyze diversification — 100% in your browser.",
      },
      { property: "og:title", content: "MutualIQ — Mutual fund portfolio intelligence" },
      {
        property: "og:description",
        content: "Mutual fund portfolio intelligence — overlap, sectors, risk.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "MutualIQ — Mutual fund portfolio intelligence" },
      {
        name: "description",
        content:
          "Mutual Portfolio Insight is a browser-based app for tracking mutual fund investments and analyzing portfolio diversification.",
      },
      {
        property: "og:description",
        content:
          "Mutual Portfolio Insight is a browser-based app for tracking mutual fund investments and analyzing portfolio diversification.",
      },
      {
        name: "twitter:description",
        content:
          "Mutual Portfolio Insight is a browser-based app for tracking mutual fund investments and analyzing portfolio diversification.",
      },
    ],
    links: [
      {
        rel: "icon",
        href: faviconHref,
        type: "image/svg+xml",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const theme = useUIStore((s) => s.theme);
  const [actualTheme, setActualTheme] = useState<"light" | "dark" | "system">("dark");

  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove("light", "dark");

    let currentTheme: "light" | "dark" = "dark";
    if (theme === "system") {
      currentTheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } else {
      currentTheme = theme as "light" | "dark";
    }

    root.classList.add(currentTheme);
    setActualTheme(currentTheme);
  }, [theme]);

  return (
    <QueryClientProvider client={queryClient}>
      <AppShell>
        <Outlet />
      </AppShell>
      <AddFundModal />
      <ApiMonitor />
      <Toaster theme={actualTheme as any} position="top-right" richColors />
    </QueryClientProvider>
  );
}
