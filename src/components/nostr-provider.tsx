"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  finalizeEvent,
  generateSecretKey,
  getPublicKey,
  type Event as NostrEvent,
  type UnsignedEvent,
} from "nostr-tools/pure";
import * as nip19 from "nostr-tools/nip19";
import { nip73Kind } from "@/lib/nip73";

const DEFAULT_RELAYS = ["wss://relay.commonshub.brussels"];
const STORAGE_NSEC = "nostr_nsec";
const STORAGE_OUTBOX = "nostr_outbox";
const STORAGE_SENT = "nostr_sent";
const SENT_CAP = 500;
const KIND_ANNOTATION = 1111;

export type OutboxItem = {
  event: NostrEvent;
  uri: string;
  attempts: number;
  lastError?: string;
};

export type Annotation = {
  uri: string;
  pubkey: string;
  createdAt: number;
  eventId: string;
  content: string;
  tagMap: Record<string, string>;
  /** Free labels: one `t` tag each, as txinfo does. */
  labels: string[];
  origin: "outbox" | "sent" | "relay";
};

type NostrContextValue = {
  npub: string;
  pubkey: string;
  ready: boolean;
  outboxCount: number;
  /** Pending outbox events, deduped to the latest event per `i` URI. */
  outbox: OutboxItem[];
  publish: (
    uri: string,
    payload: { content?: string; tags?: Record<string, string | null | undefined>; labels?: string[] }
  ) => Promise<void>;
  watch: (uri: string) => void;
  getAnnotation: (uri: string | null | undefined) => Annotation | undefined;
  sync: () => void;
  removeFromOutbox: (eventIds: string[]) => void;
  /** Drop events everywhere this browser keeps them (after a deletion). */
  forget: (eventIds: string[]) => void;
  /**
   * Sign any event template with this browser's key and send it to the
   * given relays right away (no outbox). Resolves with the signed event and
   * which relays accepted it; rejects only if none did.
   */
  signAndPublish: (
    template: { kind: number; created_at: number; tags: string[][]; content: string },
    relays: string[]
  ) => Promise<{ event: NostrEvent; accepted: string[]; rejected: Array<{ relay: string; reason: string }> }>;
};

const NostrContext = createContext<NostrContextValue | null>(null);

/** This device's own key: made once, kept in this browser (local storage), never sent anywhere. */
export function loadKeys(): Uint8Array {
  if (typeof window === "undefined") return new Uint8Array();
  const stored = window.localStorage.getItem(STORAGE_NSEC);
  if (stored) {
    try {
      const decoded = nip19.decode(stored);
      if (decoded.type === "nsec") return decoded.data as Uint8Array;
    } catch {
      // fall through and regenerate
    }
  }
  const sk = generateSecretKey();
  window.localStorage.setItem(STORAGE_NSEC, nip19.nsecEncode(sk));
  return sk;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn("[nostr] failed to persist", key, err);
  }
}

function tagMapFromEvent(event: NostrEvent): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of event.tags) {
    if (t[0] === "t") continue; // labels: see labelsFromEvent
    if (t.length >= 2 && typeof t[0] === "string" && typeof t[1] === "string") {
      // single-value last-write-wins; tag-types like `t` collapse to the last one
      out[t[0]] = t[1];
    }
  }
  return out;
}

function labelsFromEvent(event: NostrEvent): string[] {
  return [...new Set(event.tags.filter((t) => t[0] === "t" && typeof t[1] === "string" && t[1] && !t[1].startsWith("app:")).map((t) => t[1]))];
}

function eventUri(event: NostrEvent): string | null {
  for (const t of event.tags) {
    if (t[0] === "i" && typeof t[1] === "string") return t[1];
  }
  return null;
}

function mergeAnnotations(
  outbox: OutboxItem[],
  sent: NostrEvent[],
  relay: NostrEvent[]
): Map<string, Annotation> {
  const out = new Map<string, Annotation>();
  const accept = (uri: string, event: NostrEvent, origin: Annotation["origin"]) => {
    const existing = out.get(uri);
    if (existing && existing.createdAt >= event.created_at) return;
    out.set(uri, {
      uri,
      pubkey: event.pubkey,
      createdAt: event.created_at,
      eventId: event.id,
      content: event.content,
      tagMap: tagMapFromEvent(event),
      labels: labelsFromEvent(event),
      origin,
    });
  };
  for (const evt of relay) {
    // Comments (NIP-22) share kind 1111 but carry an uppercase `I`; they are
    // not annotation snapshots and must not override an item's tags.
    if (evt.tags.some((t) => t[0] === "I")) continue;
    const uri = eventUri(evt);
    if (uri) accept(uri, evt, "relay");
  }
  for (const evt of sent) {
    const uri = eventUri(evt);
    if (uri) accept(uri, evt, "sent");
  }
  for (const item of outbox) {
    accept(item.uri, item.event, "outbox");
  }
  return out;
}

export function NostrProvider({ children }: { children: React.ReactNode }) {
  const [secretKey, setSecretKey] = useState<Uint8Array | null>(null);
  const [pubkey, setPubkey] = useState("");
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [sent, setSent] = useState<NostrEvent[]>([]);
  const [relayEvents, setRelayEvents] = useState<NostrEvent[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const subIdRef = useRef<string>(
    "annot-" + Math.random().toString(36).slice(2, 10)
  );
  const watchedRef = useRef<Set<string>>(new Set());
  const okWaitersRef = useRef<Map<string, (ok: boolean, msg: string) => void>>(
    new Map()
  );
  const outboxRef = useRef<OutboxItem[]>([]);
  const sentRef = useRef<NostrEvent[]>([]);
  const subPendingRef = useRef(false);

  // ---- init keys + persisted state ----
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sk = loadKeys();
    setSecretKey(sk);
    setPubkey(getPublicKey(sk));
    const persistedOutbox = readJson<OutboxItem[]>(STORAGE_OUTBOX, []);
    const persistedSent = readJson<NostrEvent[]>(STORAGE_SENT, []);
    setOutbox(persistedOutbox);
    setSent(persistedSent);
    outboxRef.current = persistedOutbox;
    sentRef.current = persistedSent;
  }, []);

  useEffect(() => {
    outboxRef.current = outbox;
    writeJson(STORAGE_OUTBOX, outbox);
  }, [outbox]);
  useEffect(() => {
    sentRef.current = sent;
    writeJson(STORAGE_SENT, sent);
  }, [sent]);

  // ---- relay connection ----
  const updateSubscription = useCallback(() => {
    if (subPendingRef.current) return;
    subPendingRef.current = true;
    queueMicrotask(() => {
      subPendingRef.current = false;
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const uris = Array.from(watchedRef.current);
      if (uris.length === 0) return;
      const filter = { kinds: [KIND_ANNOTATION], "#i": uris };
      ws.send(JSON.stringify(["REQ", subIdRef.current, filter]));
    });
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!pubkey) return;

    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    const url = DEFAULT_RELAYS[0];

    const connect = () => {
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        updateSubscription();
        // Outbox is only flushed when the user clicks "Sync now" in the
        // outbox modal — don't auto-publish on reconnect.
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (!Array.isArray(msg)) return;
          if (msg[0] === "EVENT" && msg[2]) {
            const ev = msg[2] as NostrEvent;
            setRelayEvents((prev) => {
              if (prev.some((e) => e.id === ev.id)) return prev;
              return [...prev, ev];
            });
          } else if (msg[0] === "OK") {
            const [, eventId, ok, reason] = msg;
            const waiter = okWaitersRef.current.get(eventId);
            if (waiter) {
              waiter(Boolean(ok), String(reason ?? ""));
              okWaitersRef.current.delete(eventId);
            }
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (closed) return;
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connect, 3000);
      };
      ws.onerror = () => {
        ws.close();
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pubkey]);

  // ---- publishing ----
  const sendEvent = useCallback(
    (event: NostrEvent): Promise<{ ok: boolean; reason: string }> => {
      return new Promise((resolve) => {
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          resolve({ ok: false, reason: "relay-offline" });
          return;
        }
        const timeout = setTimeout(() => {
          okWaitersRef.current.delete(event.id);
          resolve({ ok: false, reason: "timeout" });
        }, 8000);
        okWaitersRef.current.set(event.id, (ok, reason) => {
          clearTimeout(timeout);
          resolve({ ok, reason });
        });
        ws.send(JSON.stringify(["EVENT", event]));
      });
    },
    []
  );

  const flushOutbox = useCallback(async () => {
    const items = outboxRef.current;
    if (items.length === 0) return;
    for (const item of items) {
      const res = await sendEvent(item.event);
      if (res.ok) {
        setOutbox((prev) => prev.filter((i) => i.event.id !== item.event.id));
        setSent((prev) => {
          const next = [...prev, item.event];
          return next.length > SENT_CAP ? next.slice(-SENT_CAP) : next;
        });
      } else {
        setOutbox((prev) =>
          prev.map((i) =>
            i.event.id === item.event.id
              ? { ...i, attempts: i.attempts + 1, lastError: res.reason }
              : i
          )
        );
      }
    }
  }, [sendEvent]);

  const annotationsRef = useRef<Map<string, Annotation>>(new Map());

  const publish = useCallback<NostrContextValue["publish"]>(
    async (uri, payload) => {
      if (!secretKey) return;
      // Each kind:1111 event is a full snapshot of the annotation. Start from
      // whatever we already know for this URI so a partial update doesn't erase
      // tags we set in a previous event.
      const existing = annotationsRef.current.get(uri);
      const mergedTagMap: Record<string, string> = { ...(existing?.tagMap ?? {}) };
      if (payload.tags) {
        for (const [k, v] of Object.entries(payload.tags)) {
          if (v === null || v === undefined || v === "") {
            delete mergedTagMap[k];
          } else {
            mergedTagMap[k] = v;
          }
        }
      }
      const mergedContent =
        payload.content !== undefined ? payload.content : existing?.content ?? "";

      // Reserved tags first, then everything else (except i/k which we set).
      const tags: string[][] = [["i", uri], ["k", nip73Kind(uri)]];
      for (const [k, v] of Object.entries(mergedTagMap)) {
        if (k === "i" || k === "k" || k === "t") continue;
        tags.push([k, v]);
      }
      const labels = payload.labels ?? existing?.labels ?? [];
      for (const label of [...new Set(labels.map((l) => l.trim()).filter(Boolean))]) tags.push(["t", label]);

      const unsigned: UnsignedEvent = {
        kind: KIND_ANNOTATION,
        created_at: Math.floor(Date.now() / 1000),
        tags,
        content: mergedContent,
        pubkey: getPublicKey(secretKey),
      };
      const event = finalizeEvent(unsigned, secretKey);
      const item: OutboxItem = { event, uri, attempts: 0 };
      // Replace any pending event for the same URI: the new event is a full
      // snapshot that already merges in the previous tags, so sending the
      // earlier one is just wasted bandwidth.
      outboxRef.current = [
        ...outboxRef.current.filter((i) => i.uri !== uri),
        item,
      ];
      setOutbox(outboxRef.current);
      // No auto-flush — events stay in the outbox until the user
      // explicitly clicks "Sync now".
    },
    [secretKey]
  );

  const watch = useCallback(
    (uri: string) => {
      if (!uri) return;
      if (watchedRef.current.has(uri)) return;
      watchedRef.current.add(uri);
      updateSubscription();
    },
    [updateSubscription]
  );

  const annotations = useMemo(
    () => mergeAnnotations(outbox, sent, relayEvents),
    [outbox, sent, relayEvents]
  );
  useEffect(() => {
    annotationsRef.current = annotations;
  }, [annotations]);

  const getAnnotation = useCallback(
    (uri: string | null | undefined) => (uri ? annotations.get(uri) : undefined),
    [annotations]
  );

  const sync = useCallback(() => {
    flushOutbox();
  }, [flushOutbox]);

  const signAndPublish = useCallback<NostrContextValue["signAndPublish"]>(
    async (template, relays) => {
      if (!secretKey) throw new Error("No key yet");
      const event = finalizeEvent(template, secretKey);
      const results = await Promise.all(
        relays.map(
          (url) =>
            new Promise<{ relay: string; ok: boolean; reason: string }>((resolve) => {
              let settled = false;
              const done = (ok: boolean, reason: string) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                try {
                  ws.close();
                } catch {
                  /* already closed */
                }
                resolve({ relay: url, ok, reason });
              };
              const timer = setTimeout(() => done(false, "timeout"), 8000);
              const ws = new WebSocket(url);
              ws.onopen = () => ws.send(JSON.stringify(["EVENT", event]));
              ws.onmessage = (m) => {
                try {
                  const msg = JSON.parse(m.data);
                  if (msg[0] === "OK" && msg[1] === event.id) done(Boolean(msg[2]), String(msg[3] ?? ""));
                } catch {
                  /* ignore */
                }
              };
              ws.onerror = () => done(false, "connection failed");
              ws.onclose = () => done(false, "closed before answering");
            })
        )
      );
      const accepted = results.filter((r) => r.ok).map((r) => r.relay);
      const rejected = results.filter((r) => !r.ok).map((r) => ({ relay: r.relay, reason: r.reason }));
      if (accepted.length === 0) {
        throw new Error(`No relay accepted the event: ${rejected.map((r) => `${r.relay.replace("wss://", "")}: ${r.reason}`).join("; ")}`);
      }
      return { event, accepted, rejected };
    },
    [secretKey]
  );

  const removeFromOutbox = useCallback((eventIds: string[]) => {
    const ids = new Set(eventIds);
    setOutbox((prev) => prev.filter((i) => !ids.has(i.event.id)));
  }, []);

  const forget = useCallback((eventIds: string[]) => {
    const ids = new Set(eventIds);
    setOutbox((prev) => prev.filter((i) => !ids.has(i.event.id)));
    setSent((prev) => prev.filter((e) => !ids.has(e.id)));
    setRelayEvents((prev) => prev.filter((e) => !ids.has(e.id)));
  }, []);

  // ---- expose globals for console inspection ----
  useEffect(() => {
    if (typeof window === "undefined" || !secretKey) return;
    const nsec = nip19.nsecEncode(secretKey);
    const npub = nip19.npubEncode(pubkey);
    (window as any).nostr = {
      npub,
      nsec,
      get outbox() {
        return outboxRef.current;
      },
      get sent() {
        return sentRef.current;
      },
      relays: DEFAULT_RELAYS,
      publish,
      sync,
    };
  }, [secretKey, pubkey, publish, sync]);

  const value = useMemo<NostrContextValue>(
    () => ({
      npub: pubkey ? nip19.npubEncode(pubkey) : "",
      pubkey,
      ready: Boolean(secretKey),
      outboxCount: outbox.length,
      outbox,
      publish,
      watch,
      getAnnotation,
      sync,
      removeFromOutbox,
      forget,
      signAndPublish,
    }),
    [
      pubkey,
      secretKey,
      outbox,
      publish,
      watch,
      getAnnotation,
      sync,
      removeFromOutbox,
      forget,
      signAndPublish,
    ]
  );

  return <NostrContext.Provider value={value}>{children}</NostrContext.Provider>;
}

export function useNostr(): NostrContextValue {
  const ctx = useContext(NostrContext);
  if (!ctx) {
    // Provider may not be mounted on every page; return inert defaults so
    // calling components don't have to special-case it.
    return {
      npub: "",
      pubkey: "",
      ready: false,
      outboxCount: 0,
      outbox: [],
      publish: async () => {},
      watch: () => {},
      getAnnotation: () => undefined,
      sync: () => {},
      removeFromOutbox: () => {},
      forget: () => {},
      signAndPublish: async () => {
        throw new Error("Nostr is not available on this page");
      },
    };
  }
  return ctx;
}

export function useAnnotation(
  uri: string | null | undefined
): Annotation | undefined {
  const ctx = useContext(NostrContext);
  useEffect(() => {
    if (uri && ctx) ctx.watch(uri);
  }, [uri, ctx]);
  return ctx?.getAnnotation(uri) ?? undefined;
}
