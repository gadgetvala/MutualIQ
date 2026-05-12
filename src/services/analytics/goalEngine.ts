import type { CachedFund, PortfolioItem } from "@/types";

export interface GoalPlanInput {
  targetAmount: number;
  years: number;
  annualReturnPct?: number;
}

export interface GoalPlanResult {
  targetAmount: number;
  years: number;
  months: number;
  assumedAnnualReturnPct: number;
  currentPortfolioValue: number;
  projectedExistingPortfolioValue: number;
  goalGapAtTargetDate: number;
  requiredMonthlySip: number;
  suggestedMonthlyAllocation: Array<{
    amfiCode: string;
    schemeName: string;
    monthlySip: number;
    allocationPct: number;
  }>;
}

function roundCurrency(value: number) {
  return Math.round(value);
}

function getCurrentValue(
  item: PortfolioItem,
  fund: CachedFund | undefined,
) {
  const nav = fund?.details.latestNav ?? item.buyNav;
  return item.units * nav;
}

function inferAnnualReturnPct(
  portfolio: PortfolioItem[],
  funds: Record<string, CachedFund | undefined>,
): number {
  const weightedReturns: Array<{ value: number; annualizedPct: number }> = [];

  for (const item of portfolio) {
    const fund = funds[item.amfiCode];
    const history = fund?.details.navHistory ?? [];
    if (history.length < 30) continue;

    const latest = history[history.length - 1];
    const oneYearBack = history[Math.max(0, history.length - 252)] ?? history[0];
    if (!latest?.nav || !oneYearBack?.nav || oneYearBack.nav <= 0) continue;

    const ratio = latest.nav / oneYearBack.nav;
    const annualizedPct = (ratio - 1) * 100;
    const value = getCurrentValue(item, fund);
    if (Number.isFinite(annualizedPct) && value > 0) {
      weightedReturns.push({ value, annualizedPct });
    }
  }

  if (weightedReturns.length === 0) return 12;

  const totalValue = weightedReturns.reduce((sum, entry) => sum + entry.value, 0);
  if (totalValue <= 0) return 12;

  const weighted = weightedReturns.reduce(
    (sum, entry) => sum + (entry.value / totalValue) * entry.annualizedPct,
    0,
  );

  // Keep the planning assumption within a conservative long-term range.
  return Number(Math.min(15, Math.max(8, weighted)).toFixed(2));
}

export function buildGoalPlan(
  portfolio: PortfolioItem[],
  funds: Record<string, CachedFund | undefined>,
  input: GoalPlanInput,
): GoalPlanResult {
  const months = Math.max(1, Math.round(input.years * 12));
  const assumedAnnualReturnPct = Number(
    (input.annualReturnPct && input.annualReturnPct > 0
      ? input.annualReturnPct
      : inferAnnualReturnPct(portfolio, funds)
    ).toFixed(2),
  );
  const monthlyRate = Math.pow(1 + assumedAnnualReturnPct / 100, 1 / 12) - 1;

  const currentPortfolioValue = roundCurrency(
    portfolio.reduce((sum, item) => sum + getCurrentValue(item, funds[item.amfiCode]), 0),
  );
  const projectedExistingPortfolioValue = roundCurrency(
    currentPortfolioValue * Math.pow(1 + monthlyRate, months),
  );
  const goalGapAtTargetDate = Math.max(input.targetAmount - projectedExistingPortfolioValue, 0);

  const requiredMonthlySip = roundCurrency(
    monthlyRate > 0
      ? goalGapAtTargetDate / (((Math.pow(1 + monthlyRate, months) - 1) / monthlyRate) * (1 + monthlyRate))
      : goalGapAtTargetDate / months,
  );

  const baseAllocation = portfolio
    .map((item) => ({
      amfiCode: item.amfiCode,
      schemeName: item.schemeName,
      value: getCurrentValue(item, funds[item.amfiCode]),
    }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);

  const totalValue = baseAllocation.reduce((sum, item) => sum + item.value, 0);
  const suggestedMonthlyAllocation = (totalValue > 0 ? baseAllocation : [])
    .slice(0, 5)
    .map((item, index, arr) => {
      const rawPct = item.value / totalValue;
      const allocationPct = index === arr.length - 1
        ? Number(
            (100 - arr.slice(0, -1).reduce((sum, prev) => sum + Number(((prev.value / totalValue) * 100).toFixed(2)), 0)).toFixed(2),
          )
        : Number((rawPct * 100).toFixed(2));
      return {
        amfiCode: item.amfiCode,
        schemeName: item.schemeName,
        allocationPct,
        monthlySip: roundCurrency((requiredMonthlySip * allocationPct) / 100),
      };
    });

  return {
    targetAmount: roundCurrency(input.targetAmount),
    years: input.years,
    months,
    assumedAnnualReturnPct,
    currentPortfolioValue,
    projectedExistingPortfolioValue,
    goalGapAtTargetDate: roundCurrency(goalGapAtTargetDate),
    requiredMonthlySip,
    suggestedMonthlyAllocation,
  };
}
