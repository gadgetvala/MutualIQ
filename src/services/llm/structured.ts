import { z } from "zod";

const ALLOWED_TYPES = ["markdown", "plain-text", "html"] as const;

export type StructuredMessageType = (typeof ALLOWED_TYPES)[number];

export interface StructuredMessageItem {
  type: StructuredMessageType;
  message: string;
  sequence: number;
}

export interface StructuredMessagePayload {
  messages: StructuredMessageItem[];
}

const StructuredMessageItemSchema = z.object({
  type: z.enum(ALLOWED_TYPES),
  message: z.string(),
  sequence: z.number(),
});

const StructuredMessagePayloadSchema = z.object({
  messages: z.array(StructuredMessageItemSchema),
});

function salvageStructuredPayload(input: string): StructuredMessagePayload | null {
  const keyIndex = input.indexOf('"messages"');
  if (keyIndex === -1) return null;

  const arrayStart = input.indexOf("[", keyIndex);
  if (arrayStart === -1) return null;

  const objectSnippets: string[] = [];
  let braceDepth = 0;
  let objectStart = -1;
  let inString = false;
  let escapeNext = false;

  for (let index = arrayStart + 1; index < input.length; index += 1) {
    const char = input[index];

    if (escapeNext) {
      escapeNext = false;
      continue;
    }

    if (char === "\\") {
      escapeNext = true;
      continue;
    }

    if (char === '"') {
      inString = !inString;
      continue;
    }

    if (inString) continue;

    if (char === "{") {
      if (braceDepth === 0) objectStart = index;
      braceDepth += 1;
      continue;
    }

    if (char === "}") {
      braceDepth -= 1;
      if (braceDepth === 0 && objectStart !== -1) {
        objectSnippets.push(input.slice(objectStart, index + 1));
        objectStart = -1;
      }
      continue;
    }

    if (char === "]" && braceDepth === 0) {
      break;
    }
  }

  const messages = objectSnippets.flatMap((snippet) => {
    try {
      return [StructuredMessageItemSchema.parse(JSON.parse(snippet))];
    } catch {
      return [];
    }
  });

  if (messages.length === 0) return null;
  return normalizeStructuredPayload({ messages });
}

function normalizeType(input: string): StructuredMessageType | null {
  const value = input.trim().toLowerCase();
  if (value === "markdown") return "markdown";
  if (value === "html") return "html";
  if (["plain-text", "plain text", "plain_text", "plaintext", "text"].includes(value)) {
    return "plain-text";
  }
  return null;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function sanitizeUrl(value: string): string {
  const trimmed = value.trim();
  if (/^(https?:|mailto:|tel:)/i.test(trimmed)) return trimmed;
  return "#";
}

function sanitizeHtml(value: string): string {
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return escapeHtml(value).replace(/\n/g, "<br />");
  }

  const allowedTags = new Set([
    "a",
    "b",
    "blockquote",
    "br",
    "code",
    "div",
    "em",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "i",
    "li",
    "ol",
    "p",
    "pre",
    "span",
    "strong",
    "table",
    "tbody",
    "td",
    "th",
    "thead",
    "tr",
    "u",
    "ul",
  ]);

  const parser = new DOMParser();
  const doc = parser.parseFromString(value, "text/html");

  const cleanNode = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) return;

    if (node.nodeType !== Node.ELEMENT_NODE) {
      node.parentNode?.removeChild(node);
      return;
    }

    const element = node as HTMLElement;
    const tagName = element.tagName.toLowerCase();

    if (!allowedTags.has(tagName)) {
      const parent = element.parentNode;
      if (!parent) return;
      while (element.firstChild) parent.insertBefore(element.firstChild, element);
      parent.removeChild(element);
      return;
    }

    for (const attr of Array.from(element.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "style") {
        element.removeAttribute(attr.name);
      }
    }

    if (tagName === "a") {
      const href = element.getAttribute("href") ?? "#";
      element.setAttribute("href", sanitizeUrl(href));
      element.setAttribute("target", "_blank");
      element.setAttribute("rel", "noreferrer noopener");
    } else {
      element.removeAttribute("href");
      element.removeAttribute("target");
      element.removeAttribute("rel");
    }

    Array.from(element.childNodes).forEach(cleanNode);
  };

  Array.from(doc.body.childNodes).forEach(cleanNode);
  return doc.body.innerHTML;
}

function applyInlineMarkdown(value: string): string {
  return value
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label: string, href: string) => {
      return `<a href="${escapeHtml(sanitizeUrl(href))}">${label}</a>`;
    });
}

function splitTableCells(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isTableSeparatorRow(row: string): boolean {
  const cells = splitTableCells(row);
  if (cells.length === 0) return false;
  return cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

export function markdownToHtml(markdown: string): string {
  const escaped = escapeHtml(markdown).replace(/\r\n/g, "\n");
  const codeBlocks: string[] = [];

  const withPlaceholders = escaped.replace(/```([\s\S]*?)```/g, (_match, block: string) => {
    const html = `<pre><code>${block.trim()}</code></pre>`;
    codeBlocks.push(html);
    return `__CODE_BLOCK_${codeBlocks.length - 1}__`;
  });

  const lines = withPlaceholders.split("\n");
  const chunks: string[] = [];
  let listBuffer: string[] = [];

  const flushList = () => {
    if (listBuffer.length === 0) return;
    chunks.push(`<ul>${listBuffer.join("")}</ul>`);
    listBuffer = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index];
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      flushList();
      continue;
    }

    const nextLine = lines[index + 1]?.trim() ?? "";
    if (
      trimmed.startsWith("|") &&
      trimmed.endsWith("|") &&
      nextLine.startsWith("|") &&
      nextLine.endsWith("|") &&
      isTableSeparatorRow(nextLine)
    ) {
      flushList();

      const headerCells = splitTableCells(trimmed);
      const bodyRows: string[] = [];
      index += 2;

      while (index < lines.length) {
        const tableLine = lines[index].trim();
        if (!tableLine.startsWith("|") || !tableLine.endsWith("|")) {
          index -= 1;
          break;
        }

        const cells = splitTableCells(tableLine);
        bodyRows.push(
          `<tr>${cells.map((cell) => `<td>${applyInlineMarkdown(cell)}</td>`).join("")}</tr>`,
        );
        index += 1;
      }

      chunks.push(
        `<table><thead><tr>${headerCells
          .map((cell) => `<th>${applyInlineMarkdown(cell)}</th>`)
          .join("")}</tr></thead><tbody>${bodyRows.join("")}</tbody></table>`,
      );
      continue;
    }

    const listMatch = trimmed.match(/^[-*]\s+(.*)$/);
    if (listMatch) {
      listBuffer.push(`<li>${applyInlineMarkdown(listMatch[1])}</li>`);
      continue;
    }

    flushList();

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      chunks.push(`<h${level}>${applyInlineMarkdown(headingMatch[2])}</h${level}>`);
      continue;
    }

    const blockquoteMatch = trimmed.match(/^>\s?(.*)$/);
    if (blockquoteMatch) {
      chunks.push(`<blockquote><p>${applyInlineMarkdown(blockquoteMatch[1])}</p></blockquote>`);
      continue;
    }

    if (trimmed === "---") {
      chunks.push("<hr />");
      continue;
    }

    chunks.push(`<p>${applyInlineMarkdown(trimmed)}</p>`);
  }

  flushList();

  let html = chunks.join("");
  codeBlocks.forEach((block, index) => {
    html = html.replace(`__CODE_BLOCK_${index}__`, block);
  });

  return sanitizeHtml(html);
}

export function normalizeStructuredPayload(payload: StructuredMessagePayload): StructuredMessagePayload {
  return {
    messages: payload.messages
      .map((item) => ({
        type: normalizeType(item.type) ?? "plain-text",
        message: item.message,
        sequence: item.sequence,
      }))
      .sort((a, b) => a.sequence - b.sequence),
  };
}

export function parseStructuredPayload(input: string): StructuredMessagePayload | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const candidates = [trimmed];
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    candidates.push(fencedMatch[1].trim());
  }

  const objectMatch = trimmed.match(/\{[\s\S]*\}/);
  if (objectMatch?.[0]) {
    candidates.push(objectMatch[0]);
  }

  for (const candidate of candidates) {
    try {
      const parsed = StructuredMessagePayloadSchema.parse(JSON.parse(candidate));
      return normalizeStructuredPayload(parsed);
    } catch {
      // Try next candidate
    }
  }

  return salvageStructuredPayload(trimmed);
}

export function toStructuredPayload(input: string): StructuredMessagePayload {
  return (
    parseStructuredPayload(input) ?? {
      messages: [
        {
          // Streaming chat now stores raw Markdown — fall back to "markdown"
          // (not "plain-text") so headings, lists, tables render correctly.
          type: "markdown",
          message: input,
          sequence: 1,
        },
      ],
    }
  );
}

export function normalizeAssistantResponse(input: string): string {
  return JSON.stringify(toStructuredPayload(input));
}

export function renderableMessageItems(input: string): StructuredMessageItem[] {
  return toStructuredPayload(input).messages;
}

export function renderHtmlForItem(item: StructuredMessageItem): string {
  if (item.type === "html") return sanitizeHtml(item.message);
  if (item.type === "markdown") return markdownToHtml(item.message);
  return "";
}

export function summarizeStructuredContent(input: string, maxLength = 120): string {
  const items = renderableMessageItems(input);
  const text = items
    .map((item) =>
      item.type === "html"
        ? item.message.replace(/<[^>]+>/g, " ")
        : item.message,
    )
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return "";
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text;
}
