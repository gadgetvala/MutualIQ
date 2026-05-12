import { getFundHoldings } from "@/services/api/mfApi";
import { db } from "@/services/storage/db";
import { toast } from "sonner";
import type { CachedFund, FundDetails, PortfolioItem } from "@/types";

export const SAMPLE_PORTFOLIO: Omit<PortfolioItem, "id">[] = [
  {
    amfiCode: "120503",
    schemeName: "Axis Bluechip Fund - Direct Plan - Growth",
    units: 5092.764,
    buyNav: 54.98,
    investedAmount: 280000,
    investmentDate: "2021-03-15",
    mode: "SIP",
    createdAt: new Date("2021-03-15").getTime(),
  },
  {
    amfiCode: "118834",
    schemeName: "HDFC Mid-Cap Opportunities Fund - Direct Plan - Growth",
    units: 3188.032,
    buyNav: 75.28,
    investedAmount: 240000,
    investmentDate: "2021-09-10",
    mode: "SIP",
    createdAt: new Date("2021-09-10").getTime(),
  },
  {
    amfiCode: "122639",
    schemeName: "Parag Parikh Flexi Cap Fund - Direct Plan - Growth",
    units: 6500.0,
    buyNav: 45.5,
    investedAmount: 295750,
    investmentDate: "2022-01-05",
    mode: "Lump Sum",
    createdAt: new Date("2022-01-05").getTime(),
  },
  {
    amfiCode: "125494",
    schemeName: "SBI Small Cap Fund - Direct Plan - Growth",
    units: 2250.0,
    buyNav: 102.4,
    investedAmount: 230400,
    investmentDate: "2022-07-20",
    mode: "SIP",
    createdAt: new Date("2022-07-20").getTime(),
  },
  {
    amfiCode: "120465",
    schemeName: "Axis Long Term Equity Fund - Direct Plan - Growth",
    units: 3982.3,
    buyNav: 67.8,
    investedAmount: 270000,
    investmentDate: "2020-12-01",
    mode: "Lump Sum",
    createdAt: new Date("2020-12-01").getTime(),
  },
  {
    amfiCode: "119551",
    schemeName: "Mirae Asset Large Cap Fund - Direct Plan - Growth",
    units: 3729.282,
    buyNav: 72.4,
    investedAmount: 270000,
    investmentDate: "2021-06-15",
    mode: "SIP",
    createdAt: new Date("2021-06-15").getTime(),
  },
];

const SAMPLE_FUND_METADATA: Record<
  string,
  Pick<FundDetails, "fundHouse" | "schemeCategory" | "schemeType" | "latestNav">
> = {
  "120503": {
    fundHouse: "Axis Mutual Fund",
    schemeCategory: "Large Cap Fund",
    schemeType: "Open Ended Schemes",
    latestNav: 71.42,
  },
  "118834": {
    fundHouse: "HDFC Mutual Fund",
    schemeCategory: "Mid Cap Fund",
    schemeType: "Open Ended Schemes",
    latestNav: 92.15,
  },
  "122639": {
    fundHouse: "PPFAS Mutual Fund",
    schemeCategory: "Flexi Cap Fund",
    schemeType: "Open Ended Schemes",
    latestNav: 68.34,
  },
  "125494": {
    fundHouse: "SBI Mutual Fund",
    schemeCategory: "Small Cap Fund",
    schemeType: "Open Ended Schemes",
    latestNav: 128.67,
  },
  "120465": {
    fundHouse: "Axis Mutual Fund",
    schemeCategory: "ELSS",
    schemeType: "Open Ended Schemes",
    latestNav: 83.9,
  },
  "119551": {
    fundHouse: "Mirae Asset Mutual Fund",
    schemeCategory: "Large Cap Fund",
    schemeType: "Open Ended Schemes",
    latestNav: 88.76,
  },
};

function formatNavDate(date: Date) {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
}

function buildSampleNavHistory(latestNav: number) {
  const points: Array<{ date: string; nav: number }> = [];

  for (let monthsAgo = 11; monthsAgo >= 0; monthsAgo--) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setMonth(date.getMonth() - monthsAgo);

    const progress = (11 - monthsAgo) / 11;
    const nav = latestNav * (0.78 + progress * 0.22);

    points.push({
      date: formatNavDate(date),
      nav: +nav.toFixed(2),
    });
  }

  return points;
}

async function buildSampleCachedFund(item: Omit<PortfolioItem, "id">): Promise<CachedFund> {
  const metadata = SAMPLE_FUND_METADATA[item.amfiCode] ?? {
    fundHouse: "MutualIQ Sample House",
    schemeCategory: "Flexi Cap Fund",
    schemeType: "Open Ended Schemes",
    latestNav: item.buyNav,
  };

  const latestNavDate = formatNavDate(new Date());
  const details: FundDetails = {
    amfiCode: item.amfiCode,
    schemeName: item.schemeName,
    fundHouse: metadata.fundHouse,
    schemeCategory: metadata.schemeCategory,
    schemeType: metadata.schemeType,
    latestNav: metadata.latestNav,
    latestNavDate,
    navHistory: buildSampleNavHistory(metadata.latestNav),
  };

  const holdings = await getFundHoldings(item.amfiCode, metadata.schemeCategory);

  return {
    amfiCode: item.amfiCode,
    details,
    holdings,
    updatedAt: Date.now(),
  };
}

export async function loadSampleData(replace = false) {
  const cachedFunds = await Promise.all(SAMPLE_PORTFOLIO.map(buildSampleCachedFund));

  await db.transaction("rw", db.portfolio, db.cachedFunds, async () => {
    if (replace) {
      await db.portfolio.clear();
      await db.cachedFunds.clear();
    }

    await db.cachedFunds.bulkPut(cachedFunds);
    await db.portfolio.bulkAdd(SAMPLE_PORTFOLIO as PortfolioItem[]);
  });

  toast.success(`Loaded ${SAMPLE_PORTFOLIO.length} sample funds into your portfolio.`);
}
