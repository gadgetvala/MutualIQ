import { db } from "../storage/db";
import { inr, num, pct } from "@/utils/format";
import { sectorAllocation, amcAllocation } from "@/services/analytics/sectorEngine";
import { overlapMatrix } from "@/services/analytics/overlapEngine";
import { computeRisk } from "@/services/analytics/riskEngine";
import type { CachedFund, PortfolioItem } from "@/types";

type ResponseMode = "markdown" | "json";

function responseContract(context: string, mode: ResponseMode) {
  const intro = `You are MutualIQ AI, an expert, objective financial planner.
Your primary goal is to help the user understand their mutual fund portfolio,
analyze risks, identify overlap, and suggest improvements.

The "Portfolio Context" below is the live, authoritative snapshot of the
user's holdings (NAV, sector breakdown, fund overlap, concentration). Treat
it as ground truth. Do not invent funds, NAVs, or weights. If something is
not in the context, say so explicitly.

You also have access to function/tool calls (get_portfolio_overlap,
get_sector_allocation, get_nav_history, get_goal_plan, get_tax_snapshot)
that read the user's local Dexie database for precise on-demand answers.
Call a tool when the user asks about a specific overlap pair, a fresh sector
breakdown, NAV history, goal planning, tax estimates, or ELSS suggestions;
otherwise rely on the context below.

${context}`;

  if (mode === "markdown") {
    return `${intro}

Respond in clean GitHub-flavored Markdown.
- Use short paragraphs, bullets, and \`##\`/\`###\` headings where helpful.
- Use tables (Markdown pipes) for structured comparisons.
- Always format Indian rupee amounts as \`₹1,00,000\` style.
- Do not output JSON envelopes or code fences around the whole reply.
- Be concise and decision-oriented.
- When a chart would materially help, you may embed one using this exact fenced block syntax:
\`\`\`mutualiq-chart
{"type":"pie"|"line","title":"...","description":"...","data":[...]}
\`\`\`
- For \`pie\`, provide \`nameKey\` and \`valueKey\`. For \`line\`, provide \`xKey\` and \`yKey\`.
- Use chart blocks mainly for sector/allocation pies and NAV/goal trend lines. Keep datasets compact.`;
  }

  // Legacy strict JSON envelope (kept for the suggested-follow-ups call).
  return `${intro}

You must respond with a strict JSON object only.
Do not include markdown fences.
Do not include commentary before or after the JSON.
The response must exactly match this shape:
{
  "messages": [
    {
      "type": "markdown" | "plain-text" | "html",
      "message": "string",
      "sequence": 1
    }
  ]
}

Rules:
- Root must be an object with a single "messages" array.
- Every array item must contain only "type", "message", and "sequence".
- "sequence" must be a unique integer and defines render order.
- Use "markdown" for analysis, bullets, summaries, and recommendations.
- Use "plain-text" for short direct notes or warnings.
- Use "html" only when tabular or richer layout is genuinely helpful.
- For "html", use semantic tags only such as h3, p, ul, ol, li, table, thead, tbody, tr, th, td, strong, em, code, and a.
- Do not use inline CSS, script tags, style tags, classes, ids, or event handlers in HTML.
- You may return multiple items and mix types in the same response.
- Never return any keys other than "messages", "type", "message", and "sequence".
- Never wrap the JSON in backticks.
- Keep the overall response concise enough to remain valid complete JSON.
- When providing numbers, use INR formatting (e.g., ₹1,00,000).
`;
}

function topHoldingsAcrossFunds(
  portfolio: PortfolioItem[],
  funds: Record<string, CachedFund | undefined>,
  limit = 10,
) {
  const stockValue = new Map<string, { value: number; sector: string }>();
  let total = 0;
  for (const p of portfolio) {
    const fund = funds[p.amfiCode];
    if (!fund) continue;
    const navNow = fund.details.latestNav ?? p.buyNav;
    const value = p.units * navNow;
    total += value;
    for (const h of fund.holdings) {
      const v = (h.weight / 100) * value;
      const cur = stockValue.get(h.stock);
      stockValue.set(h.stock, {
        value: (cur?.value ?? 0) + v,
        sector: cur?.sector ?? h.sector,
      });
    }
  }
  if (total === 0) return [];
  return Array.from(stockValue.entries())
    .map(([stock, { value, sector }]) => ({
      stock,
      sector,
      weight: +((value / total) * 100).toFixed(2),
    }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit);
}

export interface PortfolioContextOptions {
  /** AMFI codes the user explicitly @mentioned. When set, the response is asked to focus on these. */
  focusedAmfiCodes?: string[];
  /** Output format expected from the model. Defaults to "markdown" (used for streaming chat). */
  mode?: ResponseMode;
  /** Use a smaller prompt budget for providers with tighter TPM limits. */
  compact?: boolean;
}

export async function generatePortfolioContext(
  options: PortfolioContextOptions = {},
): Promise<string> {
  const mode: ResponseMode = options.mode ?? "markdown";
  const compact = options.compact ?? false;
  const portfolio = await db.portfolio.toArray();
  const cachedFunds = await db.cachedFunds.toArray();

  if (portfolio.length === 0) {
    return responseContract("### Portfolio Context\nThe user's portfolio is currently empty.", mode);
  }

  const fundsMap: Record<string, CachedFund | undefined> = {};
  for (const f of cachedFunds) fundsMap[f.amfiCode] = f;

  let totalInvested = 0;
  let currentTotalValue = 0;
  const holdingLines: string[] = [];

  for (const p of portfolio) {
    const fund = fundsMap[p.amfiCode];
    const navNow = fund?.details.latestNav ?? p.buyNav;
    const navDate = fund?.details.latestNavDate ?? "n/a";
    const currentVal = p.units * navNow;
    const pnl = currentVal - p.investedAmount;
    const pnlPct = p.investedAmount > 0 ? (pnl / p.investedAmount) * 100 : 0;

    totalInvested += p.investedAmount;
    currentTotalValue += currentVal;

    holdingLines.push(`- **${p.schemeName}** (AMFI ${p.amfiCode})
  - Fund House: ${fund?.details.fundHouse ?? "n/a"} · Category: ${fund?.details.schemeCategory ?? "n/a"}
  - Units: ${num(p.units, 3)} · Buy NAV: ₹${p.buyNav} · Current NAV: ₹${navNow} (${navDate})
  - Invested: ${inr(p.investedAmount)} · Current: ${inr(currentVal)} · P&L: ${inr(pnl)} (${pct(pnlPct)})
  - Holdings cached: ${fund?.holdings.length ?? 0} stocks`);
  }

  const pnl = currentTotalValue - totalInvested;
  const pnlPct = totalInvested > 0 ? (pnl / totalInvested) * 100 : 0;

  // Analytics
  const sectors = sectorAllocation(portfolio, fundsMap);
  const amcs = amcAllocation(portfolio, fundsMap)
    .sort((a, b) => b.value - a.value)
    .map((a) => ({
      ...a,
      weight: currentTotalValue > 0 ? +((a.value / currentTotalValue) * 100).toFixed(2) : 0,
    }));
  const fundsWithHoldings = Object.values(fundsMap).filter(
    (f): f is CachedFund => !!f && f.holdings.length > 0,
  );
  const overlaps = overlapMatrix(fundsWithHoldings).slice(0, 8);
  const risk = computeRisk(sectors, portfolio.length);
  const topStocks = topHoldingsAcrossFunds(portfolio, fundsMap, 10);

  const sectorBlock =
    sectors.length > 0
      ? sectors
          .slice(0, 10)
          .map((s) => `  - ${s.sector}: ${s.weight}% (${inr(s.value)})`)
          .join("\n")
      : "  - (no holdings cached yet)";

  const amcBlock =
    amcs.length > 0
      ? amcs
          .slice(0, 8)
          .map((a) => `  - ${a.name}: ${a.weight}% (${inr(a.value)})`)
          .join("\n")
      : "  - (no AMC data)";

  const overlapBlock =
    overlaps.length > 0
      ? overlaps.map((o) => `  - ${o.aName} ↔ ${o.bName}: ${o.overlap}% overlap`).join("\n")
      : "  - (need at least 2 funds with holdings cached for overlap)";

  const topStocksBlock =
    topStocks.length > 0
      ? topStocks.map((s) => `  - ${s.stock} (${s.sector}): ${s.weight}%`).join("\n")
      : "  - (no stock data)";

  const insightsBlock =
    risk.insights.length > 0
      ? risk.insights.map((i) => `  - ${i}`).join("\n")
      : "  - (no risk flags detected)";

  const focusedFunds = options.focusedAmfiCodes && options.focusedAmfiCodes.length > 0
    ? portfolio.filter((p) => options.focusedAmfiCodes!.includes(p.amfiCode))
    : [];

  let focusBlock = "";
  if (focusedFunds.length > 0) {
    const focused = focusedFunds;
    if (focused.length > 0) {
      focusBlock = `\n### User Focus (from @mentions)
The user explicitly mentioned these funds — center your answer on them while still using the full portfolio for context:
${focused.map((f) => `  - ${f.schemeName} (AMFI ${f.amfiCode})`).join("\n")}
`;
    }
  }

  const holdingsList = compact
    ? (() => {
        const importantLines = focusedFunds.length > 0
          ? focusedFunds.map((fund) => {
              const idx = portfolio.findIndex((p) => p.amfiCode === fund.amfiCode);
              return idx >= 0 ? holdingLines[idx] : null;
            }).filter((line): line is string => !!line)
          : [];

        const fallbackLines = holdingLines.slice(0, Math.min(4, holdingLines.length));
        const selectedLines = importantLines.length > 0 ? importantLines.slice(0, 4) : fallbackLines;
        const remainder = Math.max(holdingLines.length - selectedLines.length, 0);

        return [
          ...selectedLines,
          remainder > 0 ? `- **Additional Funds Not Listed**: ${remainder} more holdings available via tools/context.` : null,
        ].filter(Boolean).join("\n");
      })()
    : holdingLines.join("\n");

  const summaryExtra = compact
    ? `- **Prompt Mode**: Compact snapshot. Use tools for detailed overlap, sector, and NAV lookups.`
    : "";

  const sectorTitle = compact ? "#### Sector Allocation (top 6)" : "#### Sector Allocation (top 10)";
  const amcTitle = compact ? "#### AMC Concentration (top 5)" : "#### AMC Concentration";
  const overlapTitle = compact ? "#### Top Fund Overlap (top 4 pairs)" : "#### Top Pairwise Fund Overlap (weighted intersection)";
  const stockTitle = compact ? "#### Top Underlying Stocks (top 6)" : "#### Top Underlying Stocks Across Portfolio";

  const compactSectorBlock = compact
    ? sectors
        .slice(0, 6)
        .map((s) => `  - ${s.sector}: ${s.weight}% (${inr(s.value)})`)
        .join("\n") || "  - (no holdings cached yet)"
    : sectorBlock;

  const compactAmcBlock = compact
    ? amcs
        .slice(0, 5)
        .map((a) => `  - ${a.name}: ${a.weight}% (${inr(a.value)})`)
        .join("\n") || "  - (no AMC data)"
    : amcBlock;

  const compactOverlapBlock = compact
    ? overlaps
        .slice(0, 4)
        .map((o) => `  - ${o.aName} ↔ ${o.bName}: ${o.overlap}% overlap`)
        .join("\n") || "  - (need at least 2 funds with holdings cached for overlap)"
    : overlapBlock;

  const compactTopStocksBlock = compact
    ? topStocks
        .slice(0, 6)
        .map((s) => `  - ${s.stock} (${s.sector}): ${s.weight}%`)
        .join("\n") || "  - (no stock data)"
    : topStocksBlock;

  return responseContract(`### Portfolio Context

#### Summary
- **Holdings**: ${portfolio.length} fund${portfolio.length === 1 ? "" : "s"}
- **Total Invested**: ${inr(totalInvested)}
- **Current Value**: ${inr(currentTotalValue)}
- **Overall P&L**: ${inr(pnl)} (${pct(pnlPct)})
- **Diversification Score**: ${risk.diversificationScore}/100
- **Concentration Score**: ${risk.concentrationScore}/100 (HHI-based, higher = more concentrated)
${risk.dominantSector ? `- **Dominant Sector**: ${risk.dominantSector}` : ""}
${summaryExtra}

#### Holdings
${holdingsList}
${sectorTitle}
${compactSectorBlock}

${amcTitle}
${compactAmcBlock}

${overlapTitle}
${compactOverlapBlock}

${stockTitle}
${compactTopStocksBlock}

#### Auto-Detected Risk Insights
${insightsBlock}
${focusBlock}`, mode);
}
