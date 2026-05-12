import type { CachedFund, PortfolioItem } from "@/types";

const EQUITY_LTCG_RATE_PCT = 12.5;
const EQUITY_STCG_RATE_PCT = 20;
const EQUITY_LTCG_EXEMPTION = 125_000;

function parseHoldingDate(item: PortfolioItem): Date {
  if (item.investmentDate) {
    const fromInvestmentDate = new Date(item.investmentDate);
    if (!Number.isNaN(fromInvestmentDate.getTime())) return fromInvestmentDate;
  }
  return new Date(item.createdAt);
}

function classifyFund(schemeName: string, category?: string) {
  const text = `${schemeName} ${category ?? ""}`.toLowerCase();
  const isElss = /elss|tax\s*saver/.test(text);
  const isEquity = /equity|large|mid|small|flexi|multi|elss|index|nifty|focused|value|contra|next 50/.test(text);
  return { isElss, isEquity };
}

function currentValue(item: PortfolioItem, fund: CachedFund | undefined) {
  const nav = fund?.details.latestNav ?? item.buyNav;
  return item.units * nav;
}

export interface TaxEstimateResult {
  asOfDate: string;
  assumptions: {
    equityStcgRatePct: number;
    equityLtcgRatePct: number;
    equityLtcgExemption: number;
    method: string;
  };
  totals: {
    currentValue: number;
    unrealizedGain: number;
    stcgGain: number;
    ltcgGain: number;
    estimatedStcgTax: number;
    estimatedLtcgTax: number;
    estimatedTotalTax: number;
  };
  holdings: Array<{
    amfiCode: string;
    schemeName: string;
    currentValue: number;
    gain: number;
    holdingDays: number;
    taxBucket: "stcg" | "ltcg" | "other";
    isElss: boolean;
    isEquityFund: boolean;
  }>;
  elssFunds: Array<{
    amfiCode: string;
    schemeName: string;
    currentValue: number;
    gain: number;
    holdingDays: number;
  }>;
  notes: string[];
}

export function estimateTaxSnapshot(
  portfolio: PortfolioItem[],
  funds: Record<string, CachedFund | undefined>,
): TaxEstimateResult {
  const asOf = new Date();
  let totalCurrentValue = 0;
  let totalUnrealizedGain = 0;
  let stcgGain = 0;
  let ltcgGain = 0;

  const holdings = portfolio.map((item) => {
    const fund = funds[item.amfiCode];
    const { isElss, isEquity } = classifyFund(item.schemeName, fund?.details.schemeCategory);
    const value = currentValue(item, fund);
    const gain = value - item.investedAmount;
    const holdingDays = Math.max(
      0,
      Math.floor((asOf.getTime() - parseHoldingDate(item).getTime()) / (1000 * 60 * 60 * 24)),
    );
    const taxBucket: "stcg" | "ltcg" | "other" =
      isEquity
        ? holdingDays > 365 ? "ltcg" : "stcg"
        : "other";

    totalCurrentValue += value;
    totalUnrealizedGain += gain;
    if (gain > 0 && taxBucket === "stcg") stcgGain += gain;
    if (gain > 0 && taxBucket === "ltcg") ltcgGain += gain;

    return {
      amfiCode: item.amfiCode,
      schemeName: item.schemeName,
      currentValue: Math.round(value),
      gain: Math.round(gain),
      holdingDays,
      taxBucket,
      isElss,
      isEquityFund: isEquity,
    };
  });

  const taxableLtcg = Math.max(ltcgGain - EQUITY_LTCG_EXEMPTION, 0);
  const estimatedLtcgTax = Math.round((taxableLtcg * EQUITY_LTCG_RATE_PCT) / 100);
  const estimatedStcgTax = Math.round((stcgGain * EQUITY_STCG_RATE_PCT) / 100);

  const elssFunds = holdings
    .filter((holding) => holding.isElss)
    .map((holding) => ({
      amfiCode: holding.amfiCode,
      schemeName: holding.schemeName,
      currentValue: holding.currentValue,
      gain: holding.gain,
      holdingDays: holding.holdingDays,
    }));

  const notes: string[] = [
    "Estimates assume an immediate sale of currently held units.",
    "Equity-oriented fund gains are bucketed as STCG up to 12 months and LTCG after 12 months.",
    "LTCG exemption of ₹1,25,000 is applied once across equity-oriented long-term gains.",
  ];

  if (holdings.some((holding) => holding.taxBucket === "other")) {
    notes.push(
      "Non-equity or hard-to-classify funds are tagged as 'other' and excluded from the tax estimate because slab-based treatment can vary.",
    );
  }

  if (portfolio.some((item) => item.mode === "SIP")) {
    notes.push(
      "SIP holdings are estimated using the stored investment date for the position, not per-installment FIFO lots.",
    );
  }

  return {
    asOfDate: asOf.toISOString().slice(0, 10),
    assumptions: {
      equityStcgRatePct: EQUITY_STCG_RATE_PCT,
      equityLtcgRatePct: EQUITY_LTCG_RATE_PCT,
      equityLtcgExemption: EQUITY_LTCG_EXEMPTION,
      method: "India equity mutual fund estimate based on holding period and unrealized gain.",
    },
    totals: {
      currentValue: Math.round(totalCurrentValue),
      unrealizedGain: Math.round(totalUnrealizedGain),
      stcgGain: Math.round(stcgGain),
      ltcgGain: Math.round(ltcgGain),
      estimatedStcgTax,
      estimatedLtcgTax,
      estimatedTotalTax: estimatedStcgTax + estimatedLtcgTax,
    },
    holdings,
    elssFunds,
    notes,
  };
}
