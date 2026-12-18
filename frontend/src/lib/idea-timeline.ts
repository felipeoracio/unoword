import { useEffect, useEffectEvent, useRef, useState } from "react";
import { apiPost, apiPut, ApiError } from "./api";
import { cachePut, cacheDelete, cachedKind } from "./writing-cache";
import type { Scope } from "./idea-canvas";

export type Timing = {
  starts_on: string | null;
  ends_on: string | null;
  approximate: boolean;
  theme: string;
};
export type Moment = Timing & { id: string; body: string; long: boolean; event_revision: number };
type Choice = { id: string; name: string };
type TimelineData = { user_id: string; id: string; projects: Choice[]; boards: Choice[]; items: Moment[] };
type Change = Timing & { expected_user_id: string; idea_id: string; revision: number; mutation_id: string };
export type Zoom = "decade" | "year" | "month";
const endpoint = "/workspace/ideas/timeline",
  kind = "timeline-event";

export function validDate(value: string) {
  if (!/^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$/.test(value)) return false;
  const [year, month = 1, day = 1] = value.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return (
    year > 0 &&
    day >= 1 &&
    month >= 1 &&
    month <= 12 &&
    day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
  );
}
// Compare only to the precision shared by the endpoints. A month within a
// year overlaps that year, even when the exact end day is unknown.
export function reversed(a: string, b: string) {
  const n = Math.min(a.length, b.length);
  return a.slice(0, n) > b.slice(0, n);
}
const formats = new Map<string, Intl.DateTimeFormat>();
export function displayDate(value: string, es: boolean) {
  if (value.length === 4) return value;
  const locale = es ? "es-ES" : "en-US";
  const key = locale + value.length;
  let fmt = formats.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      year: "numeric",
      month: "long",
      day: value.length === 10 ? "numeric" : undefined,
    });
    formats.set(key, fmt);
  }
  return fmt.format(new Date(value + (value.length === 7 ? "-01" : "") + "T00:00:00Z"));
}
export function dateLabel(item: Timing, es: boolean) {
  if (!item.starts_on) return es ? "Sin fecha" : "Undated";
  const prefix = item.approximate ? (es ? "Aprox. " : "Approx. ") : "";
  return (
    prefix + displayDate(item.starts_on, es) + (item.ends_on ? " – " + displayDate(item.ends_on, es) : "")
  );
}
export function period(item: Moment, zoom: Zoom, es: boolean) {
  if (!item.starts_on) return es ? "Sin fecha" : "Undated";
  const y = item.starts_on.slice(0, 4);
  if (zoom === "decade") return es ? "Década de " + y.slice(0, 3) + "0" : y.slice(0, 3) + "0s";
  return zoom === "year" ? y : displayDate(item.starts_on.slice(0, 7), es);
}
type Status = "loading" | "unavailable" | "ready" | "saving" | "failed" | "conflict";
type Ack = { user_id: string; idea_id: string; revision: number; mutation_id: string };
function updated(data: TimelineData, w: Change, revision: number) {
  const { starts_on, ends_on, approximate, theme } = w;
  const items = data.items.map((i) =>
    i.id === w.idea_id ? { ...i, starts_on, ends_on, approximate, theme, event_revision: revision } : i,
  );
  return {
    ...data,
    items: items.sort((a, b) => {
      const first = a.starts_on ?? "~",
        second = b.starts_on ?? "~";
      return first === second ? 0 : first < second ? -1 : 1;
    }),
  };
}

export function useTimeline(scope: Scope) {
  const owner = scope.expected_user_id;
  const [data, setData] = useState<TimelineData>(),
    [status, setStatus] = useState<Status>("loading");
  const [pending, setPending] = useState<Change>(),
    [volatile, setVolatile] = useState(false);
  const sending = useRef(false),
    current = useRef<Change | undefined>(undefined),
    version = useRef(0);
  const [latest, setLatest] = useState<Moment>();
  async function read() {
    const result = await apiPost<TimelineData>(endpoint, scope);
    if (result.user_id !== owner || result.id !== scope.board_id || !Array.isArray(result.items))
      throw Error();
    return result;
  }
  async function load() {
    if (current.current || sending.current) return;
    const request = ++version.current;
    try {
      const remote = await read();
      const rows = await cachedKind<Change>(owner, kind).catch(() => {
        setVolatile(true);
        return [];
      });
      if (request !== version.current) return;
      const ids = new Set(remote.items.map((i) => i.id));
      const unsent = rows.find((row) => row.expected_user_id === owner && ids.has(row.idea_id));
      setData(remote);
      if (unsent) void send(unsent);
      else setStatus("ready");
    } catch {
      if (request === version.current) setStatus("unavailable");
    }
  }
  async function send(w: Change) {
    if (sending.current) return;
    sending.current = true;
    version.current++;
    current.current = w;
    setPending(w);
    setStatus("saving");
    await cachePut(owner, kind, w.mutation_id, w).catch(() => setVolatile(true));
    try {
      if (!navigator.onLine) throw Error();
      const ack = await apiPut<Ack>(endpoint + "/save", w);
      if (
        ack.user_id !== owner ||
        ack.idea_id !== w.idea_id ||
        ack.mutation_id !== w.mutation_id ||
        ack.revision !== w.revision + 1
      )
        throw Error();
      await cacheDelete(owner, kind, w.mutation_id).catch(() => setVolatile(true));
      setData((d) => d && updated(d, w, ack.revision));
      current.current = undefined;
      setPending(undefined);
      setLatest(undefined);
      setStatus("ready");
      try {
        localStorage.setItem("uno-timeline-sync", owner + ":" + w.mutation_id);
      } catch {
        /* refresh on focus */
      }
    } catch (e) {
      if (e instanceof ApiError && [404, 409, 422].includes(e.status)) {
        const remote = await read().catch(() => undefined);
        setLatest(remote?.items.find((i) => i.id === w.idea_id));
        setStatus("conflict");
      } else setStatus("failed");
    } finally {
      sending.current = false;
    }
  }
  function save(card: Moment, details: Timing) {
    if (current.current || status !== "ready") return;
    void send({
      ...details,
      expected_user_id: owner,
      idea_id: card.id,
      revision: card.event_revision,
      mutation_id: crypto.randomUUID(),
    });
  }
  async function discard() {
    if (sending.current || !pending) return;
    await cacheDelete(owner, kind, pending.mutation_id).catch(() => setVolatile(true));
    current.current = undefined;
    setPending(undefined);
    setLatest(undefined);
    setStatus("loading");
    void load();
  }
  function retry() {
    if (current.current) void send(current.current);
    else void load();
  }
  const refresh = useEffectEvent(() => {
    if (!document.querySelector(".idea-timeline dialog[open]")) void load();
  });
  const reconnect = useEffectEvent(() => {
    if (status === "failed") retry();
    else refresh();
  });
  useEffect(() => {
    const invalidate = () => {
      version.current += 1;
    };
    const edits = (e: Event) => {
      if ((e as CustomEvent).detail === owner) refresh();
    };
    const receive = (e: StorageEvent) => {
      if (
        (e.key === "uno-ideas-refresh" || e.key === "uno-timeline-sync") &&
        e.newValue?.startsWith(owner + ":")
      )
        refresh();
    };
    refresh();
    window.addEventListener("online", reconnect);
    window.addEventListener("storage", receive);
    window.addEventListener("focus", refresh);
    window.addEventListener("uno-ideas-refresh", edits);
    return () => {
      invalidate();
      window.removeEventListener("online", reconnect);
      window.removeEventListener("storage", receive);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("uno-ideas-refresh", edits);
    };
  }, [owner, scope.board_id, scope.project_id]);
  return { data, status, save, load, retry, discard, latest, pending, volatile };
}
