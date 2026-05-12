/**
 * Tool definitions exposed to the LLM.
 * The LLM only sees the *schema*; arguments are executed locally on the client
 * against Dexie (browser IndexedDB). The model can request precise overlap,
 * sector breakdown, or NAV history on demand instead of relying solely on the
 * snapshot in the system prompt.
 */
import { db } from "@/services/storage/db";
import { pairwiseOverlap } from "@/services/analytics/overlapEngine";
import { sectorAllocation, amcAllocation } from "@/services/analytics/sectorEngine";
import { buildGoalPlan } from "@/services/analytics/goalEngine";
import { estimateTaxSnapshot } from "@/services/analytics/taxEngine";

export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export const PORTFOLIO_TOOLS: ToolDef[] = [
  {
    name: "get_portfolio_overlap",
    description:
      "Compute weighted holding overlap between two funds in the user's portfolio. Returns overlap percent and the list of common stocks with weights.",
    parameters: {
      type: "object",
      properties: {
        amfiCodeA: { type: "string", description: "AMFI scheme code of the first fund" },
        amfiCodeB: { type: "string", description: "AMFI scheme code of the second fund" },
      },
      required: ["amfiCodeA", "amfiCodeB"],
      additionalProperties: false,
    },
  },
  {
    name: "get_sector_allocation",
    description:
      "Return the user's portfolio sector allocation (top sectors with %) and AMC concentration.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "get_nav_history",
    description:
      "Return recent NAV history for a fund the user holds. Use to compute returns or trend.",
    parameters: {
      type: "object",
      properties: {
        amfiCode: { type: "string", description: "AMFI scheme code of the fund" },
        days: { type: "number", description: "Number of days of history (default 90, max 365)" },
      },
      required: ["amfiCode"],
      additionalProperties: false,
    },
  },
  {
    name: "get_goal_plan",
    description:
      "Build a goal-based SIP plan using the user's current portfolio, target corpus, and time horizon.",
    parameters: {
      type: "object",
      properties: {
        targetAmount: {
          type: "number",
          description: "Desired corpus in INR, e.g. 10000000 for ₹1 crore",
        },
        years: {
          type: "number",
          description: "Years remaining to reach the goal",
        },
        annualReturnPct: {
          type: "number",
          description: "Optional annual return assumption. If omitted, infer from the current portfolio and clamp conservatively.",
        },
      },
      required: ["targetAmount", "years"],
      additionalProperties: false,
    },
  },
  {
    name: "get_tax_snapshot",
    description:
      "Estimate current unrealized STCG/LTCG exposure across the user's portfolio and identify ELSS funds already held.",
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
];

export type ToolResult =
  | { ok: true; data: unknown }
  | { ok: false; error: string };

export async function executeTool(name: string, rawArgs: string): Promise<ToolResult> {
  let args: any = {};
  try {
    args = rawArgs ? JSON.parse(rawArgs) : {};
  } catch {
    return { ok: false, error: "Invalid JSON arguments" };
  }

  try {
    const portfolio = await db.portfolio.toArray();
    const cached = await db.cachedFunds.toArray();
    const map: Record<string, any> = {};
    for (const fund of cached) map[fund.amfiCode] = fund;

    if (name === "get_portfolio_overlap") {
      const a = await db.cachedFunds.get(String(args.amfiCodeA));
      const b = await db.cachedFunds.get(String(args.amfiCodeB));
      if (!a || !b) return { ok: false, error: "One or both funds are not in the cache." };
      return { ok: true, data: pairwiseOverlap(a, b) };
    }

    if (name === "get_sector_allocation") {
      return {
        ok: true,
        data: {
          sectors: sectorAllocation(portfolio, map).slice(0, 12),
          amcs: amcAllocation(portfolio, map),
        },
      };
    }

    if (name === "get_nav_history") {
      const fund = await db.cachedFunds.get(String(args.amfiCode));
      if (!fund) return { ok: false, error: "Fund not in cache." };
      const days = Math.min(365, Math.max(1, Number(args.days) || 90));
      const history = (fund.details.navHistory ?? []).slice(0, days);
      return {
        ok: true,
        data: {
          schemeName: fund.details.schemeName,
          latestNav: fund.details.latestNav,
          latestNavDate: fund.details.latestNavDate,
          history,
        },
      };
    }

    if (name === "get_goal_plan") {
      const targetAmount = Number(args.targetAmount);
      const years = Number(args.years);
      if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
        return { ok: false, error: "targetAmount must be a positive number." };
      }
      if (!Number.isFinite(years) || years <= 0) {
        return { ok: false, error: "years must be a positive number." };
      }

      return {
        ok: true,
        data: buildGoalPlan(portfolio, map, {
          targetAmount,
          years,
          annualReturnPct:
            args.annualReturnPct != null ? Number(args.annualReturnPct) : undefined,
        }),
      };
    }

    if (name === "get_tax_snapshot") {
      return {
        ok: true,
        data: estimateTaxSnapshot(portfolio, map),
      };
    }

    return { ok: false, error: `Unknown tool: ${name}` };
  } catch (err: any) {
    return { ok: false, error: err?.message ?? "Tool execution failed" };
  }
}
