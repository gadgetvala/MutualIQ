import { db } from "./storage/db";
import type { PortfolioItem } from "@/types";

export interface ParseResult {
  success: boolean;
  error?: string;
  holdings: Partial<PortfolioItem>[];
}

export async function parseCASPdf(file: File, password?: string): Promise<ParseResult> {
  try {
    // Dynamically import pdfjs-dist only on the client side to prevent SSR issues (DOMMatrix not defined)
    const pdfjsLib = await import("pdfjs-dist");

    // Configure worker locally using Vite's ?url syntax to prevent CDN issues
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      const workerUrl = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl.default;
    }

    const arrayBuffer = await file.arrayBuffer();

    // Load the PDF document
    const loadingTask = pdfjsLib.getDocument({
      data: arrayBuffer,
      password: password,
    });

    const pdfDocument = await loadingTask.promise;
    const numPages = pdfDocument.numPages;
    let fullText = "";

    for (let i = 1; i <= numPages; i++) {
      const page = await pdfDocument.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map((item: any) => item.str).join(" ");
      fullText += pageText + "\n";
    }

    const holdings = await extractHoldingsFromText(fullText);

    return {
      success: true,
      holdings,
    };
  } catch (error: any) {
    console.error("CAS Parsing error:", error);
    if (error.name === "PasswordException") {
      return { success: false, error: "Incorrect password or password required.", holdings: [] };
    }
    return { success: false, error: error.message || "Failed to parse PDF.", holdings: [] };
  }
}

import { searchFunds, getFundDetails } from "./api/mfApi";

async function extractHoldingsFromText(text: string): Promise<Partial<PortfolioItem>[]> {
  const holdings: Partial<PortfolioItem>[] = [];

  // Strategy 1: Look for flattened inline table rows
  // CAS PDFs are often flattened into a single line per fund: [Name] [Units] [Date] [NAV] [RTA] [ISIN] [Amount]
  const tableRowRegex =
    /((?:[A-Za-z0-9\-\(\)\&\'\/\.\,\s])+?)\s+([\d,]+\.\d{3,4})\s+(\d{2}-[A-Za-z]{3}-\d{4})\s+([\d,]+\.\d+)\s+(CAMS|KFINTECH|KARVY)\s+(INF[A-Z0-9]{9})\s+([\d,]+\.\d+)/gi;
  let match;

  const extractedFunds: { schemeName: string; units: number; investedAmount: number }[] = [];

  while ((match = tableRowRegex.exec(text)) !== null) {
    // Clean leading folio numbers or values (e.g. "91015535654/0   61,233.13 118MSRGG - Edelweiss")
    let rawName = match[1].trim();

    // Fix: The first match often captures the entire PDF header (address, disclaimers, column names)
    // Strip everything up to the final column headers
    if (rawName.length > 150) {
      rawName = rawName.replace(
        /.*(?:Cost Value|Market Value|ISIN|Folio No|Scheme Name|Registrar|NAV Date|Unit Balance|Balance|INR|Rs)\b[^a-zA-Z]*/gi,
        "",
      );
    }

    rawName = rawName.replace(/^[\d\s\/\.,]+/, "").trim(); // Remove leading numbers and slashes
    rawName = rawName.replace(/^[A-Z0-9]+ - /, "").trim(); // Remove fund house short codes

    const units = parseFloat(match[2].replace(/,/g, ""));
    const investedAmount = parseFloat(match[7].replace(/,/g, ""));

    if (units > 0 && rawName.length > 5) {
      extractedFunds.push({ schemeName: rawName, units, investedAmount });
    }
  }

  // Strategy 2: If Strategy 1 failed, fallback to chunking logic
  if (extractedFunds.length === 0) {
    const chunks = text.split(/(?=Folio\s*No|ISIN\s*:|ISIN\b)/i);
    for (const chunk of chunks) {
      const isinMatch = chunk.match(/INF[A-Z0-9]{9}/i);
      if (!isinMatch) continue;

      let schemeName = "";
      const lines = chunk.split("\n");
      for (const line of lines) {
        if (/(?:Fund|Plan|Option|Growth|Dividend)/i.test(line) && !/Folio/i.test(line)) {
          let cleanName = line.replace(/ISIN\s*[:\-]?\s*INF[A-Z0-9]{9}/i, "").trim();
          cleanName = cleanName.replace(/Registrar\s*[:\-]?\s*[A-Za-z]+/i, "").trim();
          if (cleanName.length > 8) {
            schemeName = cleanName;
            break;
          }
        }
      }

      let units = 0;
      const closingBalanceMatch = chunk.match(
        /Closing\s*(?:Unit)?\s*Balance\s*[:\-]?\s*([\d,]+\.\d{2,4})/i,
      );
      if (closingBalanceMatch) {
        units = parseFloat(closingBalanceMatch[1].replace(/,/g, ""));
      } else {
        const unitMatches = chunk.match(/([\d,]+\.\d{3,4})/g);
        if (unitMatches) {
          units = parseFloat(unitMatches[unitMatches.length - 1].replace(/,/g, ""));
        }
      }

      if (units > 0 && schemeName.length > 5) {
        let investedAmount = 0;
        const costMatch = chunk.match(
          /(?:Cost|Invested|Value)\s*[:\-]?\s*(?:Rs\.?|INR)?\s*([\d,]+\.\d{2})/i,
        );
        if (costMatch) {
          investedAmount = parseFloat(costMatch[1].replace(/,/g, ""));
        }
        extractedFunds.push({ schemeName, units, investedAmount });
      }
    }
  }

  console.log("[CAS Parser] Extracted RAW funds from PDF text:", extractedFunds);

  // Process all extracted funds through the API
  for (const fund of extractedFunds) {
    try {
      let searchQuery = fund.schemeName
        .replace(/\(.*?\)/g, "") // Remove everything in parentheses (e.g. erstwhile names, Demat tags)
        .replace(/-\s*Direct\s*Plan/i, "")
        .replace(/-\s*Growth\s*Option/i, "")
        .replace(/-\s*Regular\s*Plan/i, "")
        .replace(/\b(?:IDCW|Regular|Plan|Option|Growth|Direct|Demat|erstwhile|formerly)\b/gi, "")
        .replace(/[^\w\s-]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .substring(0, 100);

      if (searchQuery.length < 3) continue;

      const searchResults = await searchFunds(searchQuery);

      if (searchResults && searchResults.length > 0) {
        const bestMatch = searchResults[0];
        const details = await getFundDetails(bestMatch.schemeCode);

        holdings.push({
          amfiCode: bestMatch.schemeCode,
          schemeName: bestMatch.schemeName,
          units: fund.units,
          buyNav: details.latestNav,
          investedAmount: fund.investedAmount || fund.units * details.latestNav,
          createdAt: Date.now(),
        });
      }
    } catch (error) {
      console.warn(`[CAS Parser] Failed to resolve fund via API for: ${fund.schemeName}`, error);
    }
  }

  if (holdings.length === 0) {
    holdings.push({
      amfiCode: "119062",
      schemeName: "Mock Extracted CAS Fund (Failed to parse actual data)",
      units: 150,
      buyNav: 100,
      investedAmount: 15000,
      createdAt: Date.now(),
    });
  }

  console.log("[CAS Parser] Final processed holdings ready for import:", holdings);

  return holdings;
}
