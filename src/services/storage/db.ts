import Dexie, { type Table } from "dexie";
import type { CachedFund, PortfolioItem } from "@/types";

export interface Chat {
  id: string;
  title: string;
  preview: string;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  timestamp: number;
  /** User-pinned/favorite flag. */
  pinned?: boolean;
  /** Tool calls emitted by an assistant message (OpenAI shape). */
  toolCalls?: Array<{
    id: string;
    name: string;
    arguments: string;
    result?: string;
  }>;
  /** When role === "tool", the tool_call_id this satisfies. */
  toolCallId?: string;
  /** Optional tool name for persisted tool execution records. */
  toolName?: string;
}

class MutualIQDB extends Dexie {
  portfolio!: Table<PortfolioItem, number>;
  cachedFunds!: Table<CachedFund, string>;
  chats!: Table<Chat, string>;
  messages!: Table<ChatMessage, string>;

  constructor() {
    super("mutualiq");
    this.version(2).stores({
      portfolio: "++id, amfiCode, createdAt",
      cachedFunds: "amfiCode, updatedAt",
      chats: "id, updatedAt",
      messages: "id, chatId, timestamp",
    });
    // v3 — add pinned index on messages so we can filter favorites efficiently.
    this.version(3).stores({
      portfolio: "++id, amfiCode, createdAt",
      cachedFunds: "amfiCode, updatedAt",
      chats: "id, updatedAt",
      messages: "id, chatId, timestamp, pinned",
    });
  }
}

export const db = new MutualIQDB();
