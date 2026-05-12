export interface PortfolioItem {
  id?: number;
  amfiCode: string;
  schemeName: string;
  units: number;
  buyNav: number;
  investedAmount: number;
  investmentDate?: string;
  mode?: "SIP" | "Lump Sum";
  createdAt: number;
}

export interface FundSearchResult {
  schemeCode: string;
  schemeName: string;
  amc?: string;
  category?: string;
}

export interface NavPoint {
  date: string; // dd-mm-yyyy
  nav: number;
}

export interface FundDetails {
  amfiCode: string;
  schemeName: string;
  fundHouse: string;
  schemeCategory: string;
  schemeType: string;
  latestNav: number;
  latestNavDate: string;
  navHistory: NavPoint[];
}

export interface Holding {
  stock: string;
  sector: string;
  weight: number; // percent
}

export interface CachedFund {
  amfiCode: string;
  details: FundDetails;
  holdings: Holding[];
  updatedAt: number;
}
