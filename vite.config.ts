import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, mergeConfig, type UserConfig } from "vite";

const SANDBOX_ENV_VAR = "DEV_SERVER__PROJECT_PATH";
const HMR_SEND_KEY = "__TANSTACK_SERVER_FN_HMR_SEND__";
const RESTART_ANNOUNCE_PATH = "/__dev/restart-announce";
const RESTART_EVENT = "dev-server-restarting";
const MAX_BODY_BYTES = 1024;

function isSandboxEnvironment() {
  return !!process.env[SANDBOX_ENV_VAR];
}

function logWarning(message: string) {
  console.warn(`[@app/vite-config] ${message}`);
}

function isExternalUrl(url: string) {
  try {
    const parsed = new URL(url);
    return !["localhost", "127.0.0.1", "::1", "0.0.0.0", "::"].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function validateConfig(config: UserConfig) {
  const headers = config.server?.headers;
  if (headers && Object.keys(headers).length > 0) {
    logWarning(
      `Your config includes server headers that will be removed in sandbox mode: ${Object.keys(headers).join(", ")}`,
    );
  }

  const proxy = config.server?.proxy;
  if (proxy) {
    for (const [path, proxyConfig] of Object.entries(proxy)) {
      if (typeof proxyConfig === "string") {
        if (isExternalUrl(proxyConfig)) {
          logWarning(
            `Proxy '${path}' targets external URL: ${proxyConfig}. This may cause issues in the sandbox environment.`,
          );
        }
        continue;
      }

      if (!proxyConfig) continue;

      const target = typeof proxyConfig.target === "string" ? proxyConfig.target : undefined;
      if (target && isExternalUrl(target)) {
        logWarning(
          `Proxy '${path}' targets external URL: ${target}. This may cause issues in the sandbox environment.`,
        );
      }
      if (proxyConfig.ws) {
        logWarning(`Proxy '${path}' enables WebSocket proxying, which may interfere with HMR.`);
      }
      if (proxyConfig.changeOrigin) {
        logWarning(`Proxy '${path}' changes origin, which may cause CORS issues.`);
      }
    }
  }

  if (
    config.server?.cors &&
    typeof config.server.cors !== "boolean" &&
    config.server.cors !== null
  ) {
    logWarning(
      "Custom CORS config detected. Sandbox requires specific CORS settings for proxy compatibility.",
    );
  }

  if (config.server?.port && config.server.port !== 8080) {
    logWarning(
      `Port ${config.server.port} configured, but sandbox requires port 8080. Using 8080.`,
    );
  }
}

function cleanServerConfig(config: UserConfig): UserConfig {
  if (config.server?.headers || config.server?.cors || config.server?.proxy) {
    const { headers: _headers, cors: _cors, proxy: _proxy, ...serverRest } = config.server;
    return {
      ...config,
      server: serverRest,
    };
  }
  return config;
}

function applyWatchDebounceDefaults(config: UserConfig): UserConfig {
  const existingWatch = config.server?.watch ?? {};
  const existingAwaitWriteFinish = existingWatch.awaitWriteFinish;
  const hasAwaitWriteFinishObject =
    !!existingAwaitWriteFinish &&
    typeof existingAwaitWriteFinish === "object" &&
    !Array.isArray(existingAwaitWriteFinish);

  return mergeConfig(config, {
    server: {
      watch: {
        ...existingWatch,
        awaitWriteFinish: {
          ...(hasAwaitWriteFinishObject ? existingAwaitWriteFinish : {}),
          stabilityThreshold: 1000,
          pollInterval: 100,
        },
      },
    },
  });
}

function readJsonBody(
  req: NodeJS.ReadableStream & { on: (event: string, cb: (...args: any[]) => void) => void },
) {
  return new Promise<unknown>((resolve) => {
    let received = 0;
    const chunks: Buffer[] = [];
    let aborted = false;

    req.on("data", (chunk: Buffer) => {
      if (aborted) return;
      received += chunk.length;
      if (received > MAX_BODY_BYTES) {
        aborted = true;
        resolve(null);
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (aborted) return;
      if (chunks.length === 0) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        resolve(null);
      }
    });

    req.on("error", () => resolve(null));
  });
}

function hmrGatePlugin() {
  const pending = new Map<string, Set<string>>();
  let originalEmit: ((event: string, ...args: unknown[]) => boolean) | null = null;
  let server: {
    watcher: {
      emit: (event: string, ...args: unknown[]) => boolean;
    };
    moduleGraph: {
      onFileChange: (file: string) => void;
    };
    ws: {
      send: (payload: unknown) => void;
    };
    middlewares: {
      use: (
        cb: (
          req: { method?: string; url?: string },
          res: {
            writeHead: (code: number, headers?: Record<string, string>) => void;
            end: (body?: string) => void;
          },
          next: () => void,
        ) => void,
      ) => void;
    };
  } | null = null;

  const isPassthrough = (filePath: unknown) =>
    typeof filePath !== "string" || filePath.includes("node_modules/.vite");

  return {
    name: "hmr-gate",
    apply: "serve" as const,
    configureServer(srv: NonNullable<typeof server>) {
      server = srv;
      const emit = srv.watcher.emit.bind(srv.watcher);
      originalEmit = emit;

      srv.watcher.emit = (event, ...args) => {
        if (event === "change" && !isPassthrough(args[0])) {
          const filePath = String(args[0]);
          const events = pending.get(filePath) ?? new Set<string>();
          events.add(event);
          pending.set(filePath, events);
          return false;
        }
        return emit(event, ...args);
      };

      srv.middlewares.use((req, res, next) => {
        if (req.method !== "POST" || req.url !== "/__hmr_flush") return next();

        const entries = Array.from(pending.entries());
        pending.clear();

        for (const [file] of entries) {
          srv.moduleGraph.onFileChange(file);
        }

        if (entries.length > 0) {
          srv.ws.send({ type: "full-reload" });
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            flushed: entries.map(([file]) => file),
            count: entries.length,
            mode: "full-reload",
          }),
        );
      });

      srv.middlewares.use((req, res, next) => {
        if (req.method !== "GET" || req.url !== "/__hmr_gate") return next();

        const serialized: Record<string, string[]> = {};
        for (const [file, events] of pending) {
          serialized[file] = Array.from(events);
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            enabled: true,
            pending: serialized,
            count: pending.size,
            mode: "full-reload",
          }),
        );
      });
    },
    closeWatcher() {
      if (server && originalEmit) {
        server.watcher.emit = originalEmit;
      }
      pending.clear();
      server = null;
      originalEmit = null;
    },
  };
}

function devServerBridgePlugin() {
  return {
    name: "dev-server-bridge",
    apply: "serve" as const,
    configureServer(srv: {
      ws: { send: (payload: unknown) => void };
      middlewares: {
        use: (
          cb: (
            req: NodeJS.ReadableStream & {
              method?: string;
              url?: string;
              on: (event: string, cb: (...args: any[]) => void) => void;
            },
            res: { writeHead: (code: number) => void; end: () => void },
            next: () => void,
          ) => void,
        ) => void;
      };
    }) {
      srv.middlewares.use((req, res, next) => {
        if (req.method !== "POST") return next();

        const path = (req.url ?? "").split("?", 1)[0];
        if (path !== RESTART_ANNOUNCE_PATH) return next();

        void readJsonBody(req).then((parsed) => {
          const reason =
            parsed &&
            typeof parsed === "object" &&
            "reason" in parsed &&
            typeof parsed.reason === "string"
              ? parsed.reason
              : undefined;

          srv.ws.send({
            type: "custom",
            event: RESTART_EVENT,
            data: reason ? { reason } : {},
          });
          res.writeHead(204);
          res.end();
        });
      });
    },
  };
}

function devServerFnErrorLogger() {
  return {
    name: "dev-server-fn-error-logger",
    apply: "serve" as const,
    enforce: "pre" as const,
    configureServer(server: { ws: { send: (payload: unknown) => void } }) {
      (
        globalThis as typeof globalThis & {
          [HMR_SEND_KEY]?: (data: unknown) => void;
        }
      )[HMR_SEND_KEY] = (data) => {
        server.ws.send({
          type: "custom",
          event: "server-fn-error",
          data,
        });
      };
    },
    transform(code: string, id: string) {
      const normalizedId = id.replace(/\\/g, "/");
      const isTargetModule =
        normalizedId.includes("/@tanstack/start-server-core/src/server-functions-handler.ts") ||
        normalizedId.includes("/@tanstack/start-server-core/dist/esm/server-functions-handler.js");

      if (!isTargetModule) return null;

      const needle = "const unwrapped = res.result || res.error";
      if (!code.includes(needle)) return null;

      return code.replace(
        needle,
        `${needle}

      if (res?.error) {
        const err = res.error
        const payload = {
          source: 'tanstack',
          type: 'server-fn-error',
          method: request.method,
          url: request.url,
          name: err?.name ?? 'Error',
          message: err?.message ?? String(err),
          stack: typeof err?.stack === 'string' ? err.stack : undefined,
        }
        globalThis.${HMR_SEND_KEY}?.(payload)
      }`,
      );
    },
  };
}

export default defineConfig(async ({ command, mode }) => {
  const isSandbox = isSandboxEnvironment();
  const loadedEnv = loadEnv(mode, process.cwd(), "VITE_");
  const envDefine: Record<string, string> = {};

  for (const [key, value] of Object.entries(loadedEnv)) {
    envDefine[`import.meta.env.${key}`] = JSON.stringify(value);
  }

  let config = mergeConfig(
    {
      define: envDefine,
      resolve: {
        alias: {
          "@": `${process.cwd()}/src`,
        },
        dedupe: [
          "react",
          "react-dom",
          "react/jsx-runtime",
          "react/jsx-dev-runtime",
          "@tanstack/react-query",
          "@tanstack/query-core",
        ],
        tsconfigPaths: true,
      },
      plugins: [
        tailwindcss(),
        devServerFnErrorLogger(),
        tanstackStart({
          importProtection: {
            behavior: "error",
            client: {
              files: ["**/server/**"],
              specifiers: ["server-only"],
            },
          },
          server: { entry: "server" },
        }),
        react(),
        ...(command === "serve" && isSandbox ? [hmrGatePlugin()] : []),
        ...(command === "serve" && isSandbox ? [devServerBridgePlugin()] : []),
      ],
    },
    {
      server: isSandbox
        ? {
            host: "::",
            port: 8080,
            strictPort: true,
            headers: {
              "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
              Pragma: "no-cache",
              Expires: "0",
            },
          }
        : {
            host: "::",
            port: 8080,
            headers: {
              "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
              Pragma: "no-cache",
              Expires: "0",
            },
          },
    } satisfies UserConfig,
  );

  if (isSandbox) {
    validateConfig(config);
    config = cleanServerConfig(config);
    return config;
  }

  return applyWatchDebounceDefaults(config);
});
