import { z } from "zod";

const ChartBlockSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("pie"),
    title: z.string().optional(),
    description: z.string().optional(),
    nameKey: z.string().default("name"),
    valueKey: z.string().default("value"),
    format: z.enum(["currency", "percent", "number"]).optional(),
    data: z.array(z.record(z.union([z.string(), z.number(), z.null()]))).min(1).max(12),
  }),
  z.object({
    type: z.literal("line"),
    title: z.string().optional(),
    description: z.string().optional(),
    xKey: z.string().default("date"),
    yKey: z.string().default("value"),
    format: z.enum(["currency", "percent", "number"]).optional(),
    data: z.array(z.record(z.union([z.string(), z.number(), z.null()]))).min(2).max(36),
  }),
]);

export type AssistantChartBlock = z.infer<typeof ChartBlockSchema>;

export type MessageSegment =
  | { kind: "text"; text: string }
  | { kind: "chart"; chart: AssistantChartBlock };

const CHART_FENCE_RE = /```(?:mutualiq-chart|chart)\s*([\s\S]*?)```/gi;

export function splitMessageSegments(input: string): MessageSegment[] {
  if (!input) return [];

  const segments: MessageSegment[] = [];
  let lastIndex = 0;

  for (const match of input.matchAll(CHART_FENCE_RE)) {
    const full = match[0];
    const body = match[1];
    const start = match.index ?? 0;

    if (start > lastIndex) {
      segments.push({ kind: "text", text: input.slice(lastIndex, start) });
    }

    try {
      const parsed = ChartBlockSchema.parse(JSON.parse(body.trim()));
      segments.push({ kind: "chart", chart: parsed });
    } catch {
      segments.push({ kind: "text", text: full });
    }

    lastIndex = start + full.length;
  }

  if (lastIndex < input.length) {
    segments.push({ kind: "text", text: input.slice(lastIndex) });
  }

  return segments.filter((segment) => segment.kind === "chart" || segment.text.trim().length > 0);
}
