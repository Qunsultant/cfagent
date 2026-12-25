/**
 * Issue #8480 — permanent Worker WebSocket chat client.
 *
 * Replaces Agents SDK useAgent/useAgentChat (per-login Durable
 * Object) with the Worker chat terminus: history loads from
 * GET /api/chat/history (D1 transcript, sessionKey = login) and
 * live turns run over WS /api/chat/ws. Protocol (server:
 * workerChatContext.acceptWebSocket):
 *   server -> {type:"history", messages}
 *   client -> {type:"chat", text, sourceTab, id}
 *   server -> {type:"status", status:"submitted"|"ready"}
 *   server -> {type:"message", message, route?, fallback?}
 *   server -> {type:"error", error}
 * The user message is appended optimistically with the id sent
 * to the server, so the D1 transcript row and the rendered row
 * are the same message (upsert-by-id server-side).
 */
import { useCallback, useEffect, useRef, useState } from "react";

export interface WorkerChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  parts: Array<{ type: string; text?: string; [key: string]: unknown }>;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export type WorkerChatStatus = "ready" | "streaming" | "submitted" | "error";

export interface WorkerChatSendInput {
  role?: "user";
  text: string;
  metadata?: { sourceTab?: string; userLogin?: string };
}

function chatWsUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/api/chat/ws`;
}

export function useWorkerChat(userLogin: string): {
  messages: WorkerChatMessage[];
  sendMessage: (input: WorkerChatSendInput) => void;
  status: WorkerChatStatus;
  error: Error | null;
  connectionError: Error | null;
  reconnect: () => void;
  readyState: number;
} {
  const [messages, setMessages] = useState<WorkerChatMessage[]>([]);
  const [status, setStatus] = useState<WorkerChatStatus>("ready");
  const [error, setError] = useState<Error | null>(null);
  const [connectionError, setConnectionError] = useState<Error | null>(null);
  const [readyState, setReadyState] = useState(0);
  const socketRef = useRef<WebSocket | null>(null);
  const queueRef = useRef<string[]>([]);

  const upsert = useCallback((message: WorkerChatMessage) => {
    setMessages((prev) => {
      const idx = prev.findIndex((m) => m.id === message.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = message;
        return next;
      }
      return [...prev, message];
    });
  }, []);

  const connect = useCallback(() => {
    if (typeof window === "undefined") return;
    const existing = socketRef.current;
    if (existing && (existing.readyState === 0 || existing.readyState === 1)) return;
    const socket = new WebSocket(chatWsUrl());
    socketRef.current = socket;
    setReadyState(socket.readyState);
    socket.addEventListener("open", () => {
      setReadyState(socket.readyState);
      setConnectionError(null);
      for (const payload of queueRef.current.splice(0)) socket.send(payload);
    });
    socket.addEventListener("message", (event) => {
      let body: {
        type?: string;
        messages?: WorkerChatMessage[];
        message?: WorkerChatMessage;
        status?: WorkerChatStatus;
        error?: string;
      };
      try {
        body = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (body.type === "history" && Array.isArray(body.messages)) {
        setMessages(body.messages);
      } else if (body.type === "message" && body.message) {
        upsert(body.message);
      } else if (body.type === "status" && body.status) {
        setStatus(body.status);
        if (body.status === "ready") setError(null);
      } else if (body.type === "error") {
        setError(new Error(body.error || "Chat connection error"));
        setStatus("error");
      }
    });
    socket.addEventListener("error", () => {
      setConnectionError(new Error("Chat WebSocket connection failed"));
    });
    socket.addEventListener("close", () => {
      setReadyState(socket.readyState);
      if (socketRef.current === socket) socketRef.current = null;
    });
  }, [upsert]);

  useEffect(() => {
    let cancelled = false;
    // History GET is the mount read; the WS history frame carries
    // the same D1 transcript and wins if it lands later.
    fetch("/api/chat/history", { headers: { Accept: "application/json" } })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json()) as { messages?: WorkerChatMessage[] };
        if (!cancelled && Array.isArray(body.messages)) setMessages(body.messages);
      })
      .catch(() => {
        // WS history frame is the fallback read.
      });
    connect();
    return () => {
      cancelled = true;
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [connect, userLogin]);

  const sendMessage = useCallback(
    (input: WorkerChatSendInput) => {
      const text = input.text.trim();
      if (!text) return;
      const id = crypto.randomUUID();
      upsert({
        id,
        role: "user",
        parts: [{ type: "text", text }],
        metadata: { ...(input.metadata ?? {}) },
      });
      setStatus("submitted");
      setError(null);
      const payload = JSON.stringify({
        type: "chat",
        text,
        id,
        sourceTab: input.metadata?.sourceTab,
      });
      const socket = socketRef.current;
      if (socket && socket.readyState === 1) {
        socket.send(payload);
      } else {
        queueRef.current.push(payload);
        connect();
      }
    },
    [connect, upsert],
  );

  return {
    messages,
    sendMessage,
    status,
    error,
    connectionError,
    reconnect: connect,
    readyState,
  };
}
