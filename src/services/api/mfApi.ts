import type { FundDetails, FundSearchResult, Holding, NavPoint } from "@/types";
import { useApiMonitorStore } from "@/store/apiMonitor";

// Public mfapi.in for search + NAV history
const BASE = "https://api.mfapi.in/mf";
// New mfdata.in for deep insights and real holdings
const MFDATA_BASE = "https://mfdata.in/api/v1";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Global queue to strictly serialize all API requests to prevent 429 Rate Limits
let globalRequestQueue = Promise.resolve();

async function fetchApi(url: string, retries = 3, backoffMs = 500): Promise<any> {
  return new Promise((resolve, reject) => {
    globalRequestQueue = globalRequestQueue.then(async () => {
      const start = performance.now();
      try {
        const res = await fetch(url);
        const end = Math.round(performance.now() - start);
        
        useApiMonitorStore.getState().addCall({
          source: "api",
          url,
          method: "GET",
          status: res.status,
          responseTimeMs: end,
          rateLimitLimit: res.headers.get("X-RateLimit-Limit") || res.headers.get("x-ratelimit-limit"),
          rateLimitRemaining: res.headers.get("X-RateLimit-Remaining") || res.headers.get("x-ratelimit-remaining"),
          timestamp: Date.now(),
        });

        if (!res.ok) {
          if (res.status === 429 && retries > 0) {
            console.warn(`[mfApi] Rate limited on ${url}. Retrying in ${backoffMs}ms...`);
            await sleep(backoffMs);
            return resolve(fetchApi(url, retries - 1, backoffMs * 2));
          }
          throw new Error(`API call failed: ${res.status}`);
        }
        
        const data = await res.json();
        await sleep(250); // Enforce a mandatory 250ms delay after successful calls to respect public API rate limits
        resolve(data);
      } catch (error) {
        const end = Math.round(performance.now() - start);
        useApiMonitorStore.getState().addCall({
          source: "api",
          url,
          method: "GET",
          status: 0,
          responseTimeMs: end,
          rateLimitLimit: null,
          rateLimitRemaining: null,
          timestamp: Date.now(),
        });
        
        // Handle NetworkErrors (often thrown by browsers when CORS blocks a 429 response)
        if (retries > 0) {
          console.warn(`[mfApi] Network/CORS error on ${url}. Retrying in ${backoffMs}ms...`, error);
          await sleep(backoffMs);
          return resolve(fetchApi(url, retries - 1, backoffMs * 2));
        }
        
        reject(error);
      }
    });
  });
}

export async function searchFunds(query: string): Promise<FundSearchResult[]> {
  if (!query || query.trim().length < 2) return [];
  const data = (await fetchApi(`${BASE}/search?q=${encodeURIComponent(query)}`)) as Array<{ schemeCode: number; schemeName: string }>;
  return data.slice(0, 25).map((d) => ({
    schemeCode: String(d.schemeCode),
    schemeName: d.schemeName,
  }));
}

interface RawFundResponse {
  meta: {
    fund_house: string;
    scheme_type: string;
    scheme_category: string;
    scheme_code: number;
    scheme_name: string;
  };
  data: Array<{ date: string; nav: string }>;
}

export async function getFundDetails(amfiCode: string): Promise<FundDetails & { familyId?: number }> {
  const json = (await fetchApi(`${BASE}/${amfiCode}`)) as RawFundResponse;
  
  // Also try to get family_id from mfdata.in for real holdings
  let familyId: number | undefined;
  try {
    const mfdata = await fetchApi(`${MFDATA_BASE}/schemes/${amfiCode}`);
    if (mfdata?.data?.family_id) {
      familyId = mfdata.data.family_id;
    }
  } catch (e) {
    // ignore if scheme not found in mfdata
  }
  const navHistory: NavPoint[] = json.data
    .map((d) => ({ date: d.date, nav: parseFloat(d.nav) }))
    .filter((p) => !isNaN(p.nav))
    .reverse();
  const latest = navHistory[navHistory.length - 1];
  return {
    amfiCode,
    schemeName: json.meta.scheme_name,
    fundHouse: json.meta.fund_house,
    schemeCategory: json.meta.scheme_category,
    schemeType: json.meta.scheme_type,
    latestNav: latest?.nav ?? 0,
    latestNavDate: latest?.date ?? "",
    navHistory,
    familyId,
  };
}

// Deterministic synthetic holdings derived from fund category + amfiCode.
// In production these would come from MFData / AMC factsheets.
const SECTOR_POOLS: Record<string, Array<{ stock: string; sector: string }>> = {
  default: [
    { stock: "HDFC Bank", sector: "Financials" },
    { stock: "ICICI Bank", sector: "Financials" },
    { stock: "Reliance Industries", sector: "Energy" },
    { stock: "Infosys", sector: "Technology" },
    { stock: "TCS", sector: "Technology" },
    { stock: "Larsen & Toubro", sector: "Industrials" },
    { stock: "Bharti Airtel", sector: "Communication" },
    { stock: "ITC", sector: "Consumer" },
    { stock: "Hindustan Unilever", sector: "Consumer" },
    { stock: "Axis Bank", sector: "Financials" },
    { stock: "Sun Pharma", sector: "Healthcare" },
    { stock: "Maruti Suzuki", sector: "Auto" },
    { stock: "Asian Paints", sector: "Materials" },
    { stock: "Tata Steel", sector: "Materials" },
    { stock: "Bajaj Finance", sector: "Financials" },
    { stock: "Kotak Mahindra Bank", sector: "Financials" },
    { stock: "Wipro", sector: "Technology" },
    { stock: "HCL Technologies", sector: "Technology" },
    { stock: "Power Grid", sector: "Utilities" },
    { stock: "NTPC", sector: "Utilities" },
  ],
};

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export async function getFundHoldings(amfiCode: string, category = "", familyId?: number): Promise<Holding[]> {
  if (familyId) {
    try {
      const res = await fetchApi(`${MFDATA_BASE}/families/${familyId}/holdings`);
      if (res?.data?.equity) {
        return res.data.equity.map((e: any) => ({
          stock: e.name,
          sector: e.sector,
          weight: e.weight_pct,
        }));
      }
    } catch (e) {
      console.error("Failed to fetch real holdings, falling back to synthetic", e);
    }
  }

  // Fallback to synthetic if mfdata fails or no familyId
  const pool = SECTOR_POOLS.default;
  const seed = hash(amfiCode + category);
  const picked: Array<{ stock: string; sector: string }> = [];
  const used = new Set<number>();
  let s = seed;
  while (picked.length < 12) {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    const idx = s % pool.length;
    if (!used.has(idx)) {
      used.add(idx);
      picked.push(pool[idx]);
    }
  }
  const raw = picked.map((_, i) => Math.max(1, 12 - i + ((seed >> i) % 4)));
  const total = raw.reduce((a, b) => a + b, 0);
  return picked.map((p, i) => ({
    ...p,
    weight: +((raw[i] / total) * 100).toFixed(2),
  }));
}
