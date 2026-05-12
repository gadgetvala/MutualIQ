import type { SectorBreakdown } from "./sectorEngine";

export interface RiskMetrics {
  concentrationScore: number; // 0-100, higher = more concentrated
  diversificationScore: number; // 0-100, higher = better
  dominantSector?: string;
  insights: string[];
}

// Herfindahl-Hirschman Index based diversification.
export function computeRisk(sectors: SectorBreakdown[], fundCount: number): RiskMetrics {
  if (sectors.length === 0) {
    return { concentrationScore: 0, diversificationScore: 0, insights: [] };
  }
  const hhi = sectors.reduce((acc, s) => acc + Math.pow(s.weight / 100, 2), 0);
  // HHI ranges 1/n .. 1. Map to 0..100 concentration.
  const concentration = Math.round(hhi * 100);
  // Diversification: lower concentration + more funds + more sectors
  const sectorBonus = Math.min(20, sectors.length * 2);
  const fundBonus = Math.min(20, fundCount * 4);
  const diversification = Math.max(
    0,
    Math.min(100, 60 - concentration + sectorBonus + fundBonus),
  );

  const dominant = sectors[0];
  const insights: string[] = [];
  if (dominant && dominant.weight > 35) {
    insights.push(
      `${dominant.weight.toFixed(1)}% of your portfolio is concentrated in ${dominant.sector}.`,
    );
  }
  if (sectors.length < 5) {
    insights.push(`Your portfolio spans only ${sectors.length} sectors — consider broader exposure.`);
  }
  if (fundCount < 3) {
    insights.push("Holding fewer than 3 funds limits diversification benefits.");
  }
  if (diversification > 75) {
    insights.push("Strong diversification across sectors and funds.");
  }

  return {
    concentrationScore: concentration,
    diversificationScore: diversification,
    dominantSector: dominant?.sector,
    insights,
  };
}
