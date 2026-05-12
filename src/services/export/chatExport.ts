/**
 * Export an active chat to Markdown (download) or trigger a print-to-PDF
 * preview window. Pure browser, no extra deps.
 */
import type { Chat, ChatMessage } from "@/services/storage/db";
import { renderableMessageItems, renderHtmlForItem } from "@/services/llm/structured";

function fmtTs(ts: number) {
  return new Date(ts).toLocaleString();
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function chatToMarkdown(chat: Chat, messages: ChatMessage[]): string {
  const lines: string[] = [];
  lines.push(`# ${chat.title || "MutualIQ chat"}`);
  lines.push("");
  lines.push(`_Exported ${fmtTs(Date.now())} · ${messages.length} messages_`);
  lines.push("");
  for (const m of messages) {
    if (m.role === "system" || m.role === "tool") continue;
    const who = m.role === "user" ? "**You**" : "**MutualIQ AI**";
    lines.push(`---`);
    lines.push("");
    lines.push(`${who} · _${fmtTs(m.timestamp)}_${m.pinned ? " · ⭐ pinned" : ""}`);
    lines.push("");
    // Try structured content first
    const items = renderableMessageItems(m.content);
    for (const it of items) {
      if (it.type === "markdown" || it.type === "plain-text") {
        lines.push(it.message.trim());
      } else {
        // html — strip tags into text fallback
        lines.push(it.message.replace(/<[^>]+>/g, "").trim());
      }
      lines.push("");
    }
  }
  return lines.join("\n");
}

export function downloadMarkdown(chat: Chat, messages: ChatMessage[]) {
  const md = chatToMarkdown(chat, messages);
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(chat.title || "mutualiq-chat").replace(/[^a-z0-9-_]+/gi, "_")}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Open a printable HTML window. The user can pick "Save as PDF" in the
 * browser print dialog. No third-party dep needed.
 */
export function exportChatToPdf(chat: Chat, messages: ChatMessage[]) {
  const win = window.open("", "_blank", "width=900,height=1100");
  if (!win) return;

  const bodyHtml = messages
    .filter((m) => m.role !== "system" && m.role !== "tool")
    .map((m) => {
      const items = renderableMessageItems(m.content);
      const inner = items
        .map((it) => {
          if (it.type === "plain-text") {
            return `<p>${escapeHtml(it.message).replace(/\n/g, "<br/>")}</p>`;
          }
          return `<div>${renderHtmlForItem(it)}</div>`;
        })
        .join("");
      const who = m.role === "user" ? "You" : "MutualIQ AI";
      const star = m.pinned ? " ★" : "";
      return `<section class="msg ${m.role}">
        <header><strong>${who}</strong>${star} <span class="ts">${fmtTs(m.timestamp)}</span></header>
        <div class="body">${inner}</div>
      </section>`;
    })
    .join("");

  const doc = `<!doctype html>
<html><head><meta charset="utf-8"/>
<title>${escapeHtml(chat.title || "MutualIQ chat")}</title>
<style>
  :root { --ink:#0f1b3d; --muted:#5a6378; --line:#e5e9f2; --accent:#3b82f6; }
  * { box-sizing: border-box; }
  body { font: 14px/1.55 -apple-system, "Inter", "Manrope", system-ui, sans-serif; color: var(--ink); margin: 0; padding: 32px 40px; max-width: 820px; }
  h1 { font-family: "Sora", "Inter", sans-serif; font-size: 24px; margin: 0 0 4px; }
  .meta { color: var(--muted); font-size: 12px; margin-bottom: 24px; }
  .msg { border-top: 1px solid var(--line); padding: 16px 0; page-break-inside: avoid; }
  .msg header { font-size: 12px; color: var(--muted); margin-bottom: 6px; }
  .msg.user header strong { color: var(--accent); }
  .msg .body p { margin: 6px 0; }
  .msg .body table { border-collapse: collapse; width: 100%; margin: 8px 0; font-size: 13px; }
  .msg .body th, .msg .body td { border: 1px solid var(--line); padding: 4px 8px; text-align: left; }
  .msg .body code { background: #f3f5fa; padding: 1px 5px; border-radius: 4px; font-size: 12px; }
  .ts { float: right; }
  @media print { body { padding: 16px; } button { display: none; } }
</style>
</head><body>
<h1>${escapeHtml(chat.title || "MutualIQ chat")}</h1>
<div class="meta">Exported ${fmtTs(Date.now())} · ${messages.length} messages</div>
<button onclick="window.print()" style="margin-bottom:16px;padding:6px 14px;border-radius:6px;border:1px solid #d0d6e2;background:#fff;cursor:pointer;font:inherit;">Save as PDF / Print</button>
${bodyHtml}
<script>setTimeout(() => window.print(), 400);</script>
</body></html>`;

  win.document.open();
  win.document.write(doc);
  win.document.close();
}
