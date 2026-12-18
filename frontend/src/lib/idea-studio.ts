import { useEffect, useSyncExternalStore } from "react";
import { useQuery, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type { Resource } from "./use-project-workspace";
import { apiGet, apiPost, apiPut, ApiError } from "./api";
import { cachedKind, cacheDeleteIfMutation, cachePut } from "./writing-cache";

export type ProjectChoice = { id: string; name: string; status: string };
export type Filters = Partial<
  Record<"board" | "category" | "tag" | "document" | "kind" | "date" | "color", string>
> & { pinned?: boolean };
export type BoardChoice = { id: string; name: string };
export type Thought = {
  title?: string;
  tags?: string;
  category?: string;
  attachments?: number;
  id: string;
  user_id: string;
  body: string;
  revision: number;
  mutation_id: string;
  project_ids: string[];
  archived_at: string | null;
  updated_at: string;
};
type Page = { boards?: BoardChoice[]; user_id: string; projects: ProjectChoice[] | null; items: Thought[] };
type Cursor = { before: string; before_id: string } | null;
type Pending = Thought & { key: string };
type Status = "pending" | "saving" | "offline" | "failed" | "conflict" | "storage";
type Entry = { item: Pending; status: Status };
const kind = "idea-change";
const endpoint = "/workspace/ideas";
const changed = "uno-ideas-refresh";
export const notify = (owner: string) => {
  window.dispatchEvent(new CustomEvent(changed, { detail: owner }));
  try {
    localStorage.setItem(changed, owner + ":" + crypto.randomUUID());
  } catch {
    /* focus refresh still works */
  }
};

// One writer per local edit stream. Tabs use different keys and optimistic
// revisions. A lost response replays the same mutation, never a new card.
class Outbox {
  owner: string;
  entries: Entry[] = [];
  listeners = new Set<() => void>();
  timers = new Map<string, number>();
  busy = new Set<string>();
  // Only actively edited cards need a revision carried into the next keystroke.
  revisions = new Map<string, number>();
  volatile = new Set<string>();
  storageError = false;
  ready?: Promise<void>;
  constructor(owner: string) {
    this.owner = owner;
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  snapshot = () => this.entries;
  publish(item: Pending, status?: Status) {
    this.entries = this.entries.filter((e) => e.item.key !== item.key);
    if (status) this.entries.push({ item, status });
    this.listeners.forEach((fn) => fn());
  }
  current(key: string) {
    return this.entries.find((e) => e.item.key === key);
  }
  open() {
    return (this.ready ??= cachedKind<Pending>(this.owner, kind)
      .then((rows) => {
        for (const row of rows) {
          if (row.user_id !== this.owner || this.current(row.key)) continue;
          this.publish(row, "pending");
          void this.flush(row.key);
        }
      })
      .catch(() => {
        this.storageError = true;
        this.entries = [...this.entries];
        this.listeners.forEach((fn) => fn());
      }));
  }
  persist(item: Pending) {
    return cachePut(this.owner, kind, item.key, item)
      .then(() => {
        if (this.current(item.key)?.item === item) this.volatile.delete(item.key);
      })
      .catch(() => {
        if (this.current(item.key)?.item !== item) return;
        this.volatile.add(item.key);
        this.publish(item, "storage");
      });
  }
  queue(thought: Thought, key: string = crypto.randomUUID(), delay = 0) {
    if (thought.user_id !== this.owner || !thought.body.trim()) return;
    if (delay && !this.revisions.has(key)) this.revisions.set(key, thought.revision);
    const item = {
      ...thought,
      key,
      mutation_id: crypto.randomUUID(),
      revision: Math.max(thought.revision, this.revisions.get(key) ?? 0),
    };
    this.publish(item, "pending");
    window.clearTimeout(this.timers.get(key));
    void this.persist(item);
    this.timers.set(
      key,
      window.setTimeout(() => void this.flush(key), delay),
    );
    return item;
  }
  async flush(key: string) {
    const entry = this.current(key);
    window.clearTimeout(this.timers.get(key));
    this.timers.delete(key);
    if (!entry || this.busy.has(key) || entry.status === "conflict") return;
    const { item } = entry;
    if (!navigator.onLine) {
      if (!this.volatile.has(key)) this.publish(item, "offline");
      return;
    }
    this.busy.add(key);
    this.publish(item, "saving");
    try {
      const saved = await apiPut<Thought>(endpoint + "/" + item.id, {
        expected_user_id: this.owner,
        mutation_id: item.mutation_id,
        revision: item.revision,
        body: item.body,
        archived: !!item.archived_at,
        project_ids: item.project_ids,
      });
      if (
        saved.user_id !== this.owner ||
        saved.id !== item.id ||
        saved.mutation_id !== item.mutation_id ||
        saved.revision !== item.revision + 1
      )
        throw Error("invalid_ack");
      if (this.revisions.has(key)) this.revisions.set(key, saved.revision);
      const next = this.current(key)?.item;
      if (next === item) {
        this.volatile.delete(key);
        this.publish(item);
        await cacheDeleteIfMutation(this.owner, kind, key, item.mutation_id).catch(() => {});
      } else if (next) {
        // Edits made in flight belong to our own next revision.
        const rebased = { ...next, revision: saved.revision };
        this.publish(rebased, "pending");
        await this.persist(rebased);
      }
      notify(this.owner);
    } catch (error) {
      const latest = this.current(key);
      if (latest) {
        const conflict = error instanceof ApiError && error.status === 409;
        this.publish(latest.item, conflict ? "conflict" : this.volatile.has(key) ? "storage" : "failed");
        if (conflict) notify(this.owner);
      }
    } finally {
      this.busy.delete(key);
      if (this.current(key)?.status === "pending" && !this.timers.has(key)) void this.flush(key);
    }
  }
  finish(key: string) {
    this.revisions.delete(key);
    void this.flush(key);
  }
  async discard(item: Pending) {
    if (this.busy.has(item.key) || this.current(item.key)?.item !== item) return;
    try {
      await cacheDeleteIfMutation(this.owner, kind, item.key, item.mutation_id);
      if (this.current(item.key)?.item === item) this.publish(item);
    } catch {
      this.publish(item, "storage");
    }
  }
  retry = () => {
    for (const { item, status } of this.entries)
      if (status === "offline" || status === "failed") void this.flush(item.key);
  };
}
const queues = new Map<string, Outbox>();
// Keep reconnection available when the editor drawer closes. No polling or
// manuscript subscriptions. A new browser session restores the queue on open.
export function useThoughtReconnect(owner: string) {
  useEffect(() => {
    const retry = () => queues.get(owner)?.retry();
    window.addEventListener("online", retry);
    if (navigator.onLine) retry();
    return () => window.removeEventListener("online", retry);
  }, [owner]);
}
export function useThoughtQueue(owner: string) {
  let outbox = queues.get(owner);
  if (!outbox) {
    outbox = new Outbox(owner);
    queues.set(owner, outbox);
  }
  const box = outbox;
  const pending = useSyncExternalStore(box.subscribe, box.snapshot);
  useEffect(() => {
    if (box.ready && navigator.onLine) box.retry();
    void box.open();
  }, [box]);
  return { box, pending };
}
export function useCatalog(owner: string, enabled: boolean) {
  return useQuery({
    queryKey: ["idea-catalog", owner],
    enabled,
    gcTime: 0,
    retry: false,
    queryFn: () => apiGet<Resource[]>("/workspace/projects/resources?expected_user_id=" + owner),
  });
}

export function useThoughts(owner: string, filter: string, search: string, filters?: Filters) {
  const { box, pending } = useThoughtQueue(owner);
  const client = useQueryClient();
  const project = ["all", "inbox", "archive"].includes(filter) ? null : filter;
  const query = useInfiniteQuery({
    queryKey: ["thoughts", owner, filter, search, filters],
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    initialPageParam: null as Cursor,
    queryFn: async ({ pageParam }) => {
      const page = await apiPost<Page>(endpoint + "/search", {
        expected_user_id: owner,
        project_id: project,
        inbox: filter === "inbox",
        archived: filter === "archive",
        search,
        filters,
        ...pageParam,
      });
      if (
        page.user_id !== owner ||
        !Array.isArray(page.items) ||
        page.items.some((row) => row.user_id !== owner)
      )
        throw Error("account_changed");
      return page;
    },
    getNextPageParam: (page) =>
      page.items.length > 30
        ? { before: page.items[29].updated_at, before_id: page.items[29].id }
        : undefined,
  });
  useEffect(() => {
    const refresh = () => void client.invalidateQueries({ queryKey: ["thoughts", owner] });
    const local = (event: Event) => {
      if ((event as CustomEvent).detail === owner) refresh();
    };
    const external = (event: StorageEvent) => {
      if (event.key === changed && event.newValue?.startsWith(owner + ":")) refresh();
    };
    // The extension popup can save without changing the tab's visibility.
    // Coalesce focus events and let an in-flight visibility refresh finish.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const focus = () => {
      const since = Date.now();
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.hidden || !navigator.onLine) return;
        void client.refetchQueries(
          {
            type: "active",
            predicate: (q) =>
              ["thoughts", "idea-extras"].includes(String(q.queryKey[0])) &&
              q.queryKey[1] === owner &&
              q.state.fetchStatus === "idle" &&
              q.state.dataUpdatedAt < since,
          },
          { cancelRefetch: false },
        );
      }, 180);
    };
    window.addEventListener("focus", focus);
    window.addEventListener(changed, local);
    window.addEventListener("storage", external);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", focus);
      window.removeEventListener(changed, local);
      window.removeEventListener("storage", external);
    };
  }, [box, owner, client]);
  return { query, box, pending };
}

export function openIdeaDrawer() {
  window.dispatchEvent(new Event("uno-capture-thought"));
}
