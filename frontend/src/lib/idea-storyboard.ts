import { useState, useEffect, useRef, useEffectEvent } from "react";
import { apiPost, apiPut, ApiError } from "./api";
import { cachePut, cacheDelete, cachedKind } from "./writing-cache";
import type { Scope } from "./idea-canvas";

type Named = { id: string; name: string };
export type Chapter = Named & { collapsed: boolean; document_id: string | null; cards: string[] };
export type Card = {
  id: string;
  body: string;
  long: boolean;
  revision: number;
  mark_revision: number;
  pinned: boolean;
  documents: string[];
};
type Story = {
  user_id: string;
  id: string;
  revision: number;
  columns: Chapter[];
  items: Card[];
  documents: Named[];
  projects: Named[];
  boards: Named[];
};
type Mark = { idea_id: string; pinned: boolean; documents: string[] };
type Write = Scope & { revision: number; mutation_id: string } & ({ columns: Chapter[] } | Mark);
const kind = "storyboard-pending";
const url = "/workspace/ideas/storyboard";
export function chapter(name: string): Chapter {
  return { id: crypto.randomUUID(), name, collapsed: false, document_id: null, cards: [] };
}
function normalize(data: Story, es: boolean): Story {
  const known = new Set(data.items.map((i) => i.id));
  const columns = data.columns.length
    ? data.columns.map((c) => ({ ...c, cards: c.cards.filter((id) => known.delete(id)) }))
    : (es
        ? ["Sin organizar", "Inicio", "Desarrollo", "Final"]
        : ["Unorganized", "Beginning", "Middle", "Ending"]
      ).map(chapter);
  // Reserve the board ID for its unassigned column, regardless of display order.
  // Linking that column to a manuscript converts it into an ordinary chapter.
  if (!data.columns.length) columns[0].id = data.id;
  if (known.size) {
    let inbox = columns.find((c) => c.id === data.id && !c.document_id);
    if (!inbox) {
      inbox = { ...chapter(es ? "Sin organizar" : "Unorganized"), id: data.id };
      columns.unshift(inbox);
    }
    inbox.cards.push(...known);
  }
  return { ...data, columns };
}
// A drop reorders references only. Use the same operation for pointer and keyboard controls.
export function moveCards(columns: Chapter[], ids: string[], target: string, before?: string) {
  if (before && ids.includes(before)) return columns;
  const selected = new Set(ids);
  const ordered = columns.flatMap((c) => c.cards.filter((id) => selected.has(id)));
  return columns.map((c) => {
    const cards = c.cards.filter((id) => !selected.has(id));
    if (c.id === target) cards.splice(before ? cards.indexOf(before) : cards.length, 0, ...ordered);
    return { ...c, cards };
  });
}
function optimistic(data: Story, write: Write) {
  if ("columns" in write) return { ...data, columns: write.columns, revision: write.revision + 1 };
  return {
    ...data,
    items: data.items.map((i) =>
      i.id === write.idea_id
        ? { ...i, pinned: write.pinned, documents: write.documents, mark_revision: write.revision + 1 }
        : i,
    ),
  };
}
type Status = "loading" | "ready" | "saving" | "failed" | "conflict" | "unavailable";
export function useStoryboard(scope: Scope, es: boolean) {
  const owner = scope.expected_user_id;
  const [data, setData] = useState<Story>(),
    [status, setStatus] = useState<Status>("loading");
  const pending = useRef<Write | null>(null),
    busy = useRef(false),
    sequence = useRef(0);
  const [volatile, setVolatile] = useState(false);
  async function load() {
    if (pending.current || busy.current) return;
    const op = ++sequence.current;
    try {
      const remote = await apiPost<Story>(url, scope);
      if (remote.user_id !== owner || remote.id !== scope.board_id) throw Error();
      const stored = await cachedKind<Write>(owner, kind).catch(() => {
        setVolatile(true);
        return [];
      });
      if (sequence.current !== op) return;
      const saved = stored.find(
        (w) =>
          w.board_id === scope.board_id && w.expected_user_id === owner && w.project_id === scope.project_id,
      );
      const board = normalize(remote, es);
      setData(board);
      if (saved) {
        pending.current = saved;
        const base =
          "columns" in saved
            ? board.revision
            : board.items.find((i) => i.id === saved.idea_id)?.mark_revision;
        if (base === saved.revision) setData(normalize(optimistic(board, saved), es));
        await send(saved);
      } else setStatus("ready");
    } catch {
      if (op === sequence.current) setStatus("unavailable");
    }
  }
  async function send(w: Write) {
    if (busy.current) return;
    busy.current = true;
    sequence.current++;
    pending.current = w;
    setStatus("saving");
    await cachePut(owner, kind, w.mutation_id, w).catch(() => setVolatile(true));
    try {
      if (!navigator.onLine) throw Error("offline");
      const body =
        "columns" in w
          ? w
          : {
              expected_user_id: owner,
              idea_id: w.idea_id,
              revision: w.revision,
              mutation_id: w.mutation_id,
              pinned: w.pinned,
              documents: w.documents,
            };
      const ack = await apiPut<{ user_id: string; revision: number; mutation_id: string }>(
        url + ("columns" in w ? "/save" : "/mark"),
        body,
      );
      if (ack.user_id !== owner || ack.revision !== w.revision + 1 || ack.mutation_id !== w.mutation_id)
        throw Error();
      await cacheDelete(owner, kind, w.mutation_id).catch(() => setVolatile(true));
      pending.current = null;
      setStatus("ready");
      try {
        localStorage.setItem("uno-story-sync", owner + ":" + w.mutation_id);
      } catch {
        /* refetch on focus */
      }
    } catch (e) {
      setStatus(e instanceof ApiError && [404, 409, 422].includes(e.status) ? "conflict" : "failed");
    } finally {
      busy.current = false;
    }
  }
  function save(change: Chapter[] | Mark) {
    if (!data || pending.current || status !== "ready") return;
    if (Array.isArray(change))
      change = change.map((c) =>
        c.id === scope.board_id && c.document_id ? { ...c, id: crypto.randomUUID() } : c,
      );
    const write: Write = {
      ...scope,
      mutation_id: crypto.randomUUID(),
      ...(Array.isArray(change)
        ? { revision: data.revision, columns: change }
        : { revision: data.items.find((i) => i.id === change.idea_id)!.mark_revision, ...change }),
    };
    setData(optimistic(data, write));
    void send(write);
  }
  async function discard() {
    if (pending.current)
      await cacheDelete(owner, kind, pending.current.mutation_id).catch(() => setVolatile(true));
    pending.current = null;
    setStatus("loading");
    void load();
  }
  function retry() {
    if (pending.current) void send(pending.current);
    else void load();
  }
  const refresh = useEffectEvent(() => {
    if (!document.querySelector(".storyboard dialog[open]")) void load();
  });
  const online = useEffectEvent(() => {
    if (pending.current) void send(pending.current);
    else refresh();
  });
  useEffect(() => {
    const invalidate = () => {
      sequence.current += 1;
    };
    const thoughts = (e: Event) => {
      if ((e as CustomEvent).detail === owner) refresh();
    };
    window.addEventListener("uno-ideas-refresh", thoughts);
    const storage = (e: StorageEvent) => {
      if (
        (e.key === "uno-story-sync" || e.key === "uno-ideas-refresh") &&
        e.newValue?.startsWith(owner + ":")
      )
        refresh();
    };
    refresh();
    window.addEventListener("online", online);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", storage);
    return () => {
      invalidate();
      window.removeEventListener("uno-ideas-refresh", thoughts);
      window.removeEventListener("online", online);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", storage);
    };
  }, [owner, scope.board_id, scope.project_id]);
  return { data, status, save, discard, retry, volatile, load };
}
