import { apiPost, apiPut, ApiError } from "./api";
import { cachePut, cachedKind, cacheDeleteIfMutation } from "./writing-cache";

export const colors = ["cream", "blue", "sage", "lavender", "rose", "amber", "gray"] as const;
export type Point = { x: number; y: number };
export type View = Point & { zoom: number; snap: boolean; dots: boolean };
export type Group = Point & { id: string; name: string; w: number; h: number };
export type Connection = { source: string; target: string; label: string };
type LinkChange = Connection & { removed?: boolean };
export type Place = Point & {
  central?: boolean;
  width: number;
  color: (typeof colors)[number];
  group_id: string | null;
  expanded: boolean;
};
export type Layout = { links?: Connection[]; places: Record<string, Place>; groups: Group[] };
type Option = { id: string; name: string };
export type Item = { id: string; body: string; long: boolean; revision: number; place: Place | null };
type Remote = {
  links?: Connection[];
  id: string;
  user_id: string;
  name: string;
  items: Item[];
  projects: Option[];
  boards: Option[];
  groups: Group[];
  revision: number;
  mutation_id: string | null;
};
export type Scope = { expected_user_id: string; board_id: string; project_id: string | null };
type Change = { id: string } & (Place | { removed: true });
type Write = Scope & {
  edges?: LinkChange[];
  mutation_id: string;
  name: string;
  revision: number;
  groups: Group[];
  changes: Change[];
};
type Status = "loading" | "ready" | "saving" | "offline" | "failed" | "conflict" | "unavailable";
export type Snapshot = {
  remote?: Remote;
  layout: Layout;
  status: Status;
  undo: boolean;
  redo: boolean;
  volatile: boolean;
};
export const height = (p: Place) => (p.expanded ? 318 : 168);
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export const coordinate = (v: number) => clamp(Math.round(v), -1000000, 1000000);
export function defaultPlace(index: number): Place {
  // Add rings of 4 × 4 tiles as the collection grows. Existing indices
  // keep their positions rather than reflowing at every size threshold.
  const tile = Math.floor(index / 16),
    ring = Math.floor(Math.sqrt(tile)),
    offset = tile - ring * ring;
  const col = offset <= ring ? ring : 2 * ring - offset;
  const row = offset <= ring ? offset : ring;
  return {
    x: 42 + (4 * col + (index % 4)) * 280,
    y: 42 + (4 * row + Math.floor((index % 16) / 4)) * 196,
    width: 252,
    expanded: false,
    color: "cream",
    group_id: null,
  };
}
export function bounds(l: Layout, ids = Object.keys(l.places), groups: Group[] = []) {
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  function add(p: Point, w: number, h: number) {
    x = Math.min(x, p.x);
    y = Math.min(y, p.y);
    right = Math.max(right, p.x + w);
    bottom = Math.max(bottom, p.y + h);
  }
  ids.forEach((id) => {
    const p = l.places[id];
    if (p) add(p, p.width, height(p));
  });
  groups.forEach((g) => add(g, g.w, g.h));
  return isFinite(x) ? { x, y, w: right - x, h: bottom - y } : null;
}
export function move(l: Layout, ids: string[], dx: number, dy: number, group?: string): Layout {
  const places = { ...l.places };
  for (const id of ids) {
    const p = places[id];
    if (!p) continue;
    const x = coordinate(p.x + dx),
      y = coordinate(p.y + dy);
    const match =
      group ||
      l.groups.findLast(
        (g) =>
          x + p.width / 2 >= g.x &&
          x + p.width / 2 <= g.x + g.w &&
          y + height(p) / 2 >= g.y &&
          y + height(p) / 2 <= g.y + g.h,
      )?.id ||
      null;
    places[id] = { ...p, x, y, group_id: match };
  }
  return {
    ...l,
    places,
    groups: group
      ? l.groups.map((g) => (g.id === group ? { ...g, x: coordinate(g.x + dx), y: coordinate(g.y + dy) } : g))
      : l.groups,
  };
}
export function patch(l: Layout, ids: string[], data: Partial<Place>) {
  const places = { ...l.places };
  for (const id of ids) if (places[id]) places[id] = { ...places[id], ...data };
  return { ...l, places };
}
function materialize(remote: Remote, scope: Scope): Layout {
  const places: Record<string, Place> = {};
  const all = scope.board_id === (scope.project_id || scope.expected_user_id);
  const groups = remote.groups;
  remote.items.forEach((item) => {
    if (item.place) {
      const p = item.place;
      places[item.id] = p.group_id && !groups.some((g) => g.id === p.group_id) ? { ...p, group_id: null } : p;
    }
  });
  // Skip occupied slots for unplaced thoughts, even after hand-arranging a group.
  if (all || remote.links) {
    const occupied = [...Object.values(places).map((p) => ({ ...p, w: p.width, h: height(p) })), ...groups];
    let index = 0;
    for (const item of remote.items) {
      if (item.place) continue;
      const slot = (index: number) => {
        const p = defaultPlace(index);
        return remote.links
          ? {
              ...p,
              x: 64 + Math.round((p.x - 42) * 1.42),
              y: 54 + Math.round((p.y - 42) * 1.43),
              central: false,
            }
          : p;
      };
      let p = slot(index++);
      while (
        occupied.some(
          (a) =>
            p.x < a.x + a.w + 10 &&
            p.x + p.width + 10 > a.x &&
            p.y < a.y + a.h + 10 &&
            p.y + height(p) + 10 > a.y,
        )
      )
        p = slot(index++);
      places[item.id] = p;
    }
  }
  return { places, groups, links: remote.links };
}
const pair = (c: Connection) => c.source + ":" + c.target;
function linkChanges(from: Connection[], to: Connection[]): LinkChange[] {
  const before = new Map(from.map((c) => [pair(c), c]));
  const delta: LinkChange[] = [];
  for (const c of to) {
    if (before.get(pair(c))?.label !== c.label) delta.push(c);
    before.delete(pair(c));
  }
  for (const c of before.values()) delta.push({ ...c, removed: true });
  return delta;
}
function changes(from: Layout, to: Layout): Change[] {
  const result: Change[] = [];
  for (const id of new Set([...Object.keys(from.places), ...Object.keys(to.places)])) {
    const a = from.places[id],
      b = to.places[id];
    if (a !== b && JSON.stringify(a) !== JSON.stringify(b))
      result.push(b ? { id, ...b } : { id, removed: true });
  }
  return result;
}
function apply(l: Layout, w: Write) {
  const places = { ...l.places };
  for (const { id, ...p } of w.changes) {
    if ("removed" in p) delete places[id];
    else places[id] = p;
  }
  const links = new Map(l.links?.map((c) => [pair(c), c]));
  for (const c of w.edges || []) {
    if (c.removed) links.delete(pair(c));
    else links.set(pair(c), c);
  }
  return { places, groups: w.groups, links: w.edges ? [...links.values()] : undefined };
}
export async function writeBoard(w: Write) {
  const result = await apiPut<Pick<Remote, "id" | "user_id" | "revision" | "mutation_id">>(
    w.edges ? "/workspace/ideas/map/save" : "/workspace/ideas/canvas/save",
    w.edges
      ? {
          expected_user_id: w.expected_user_id,
          board_id: w.board_id,
          project_id: w.project_id,
          revision: w.revision,
          mutation_id: w.mutation_id,
          links: w.edges,
          nodes: w.changes.flatMap((n) =>
            "removed" in n
              ? []
              : [{ id: n.id, x: n.x, y: n.y, width: n.width, expanded: n.expanded, central: !!n.central }],
          ),
        }
      : w,
  );
  if (
    result.user_id !== w.expected_user_id ||
    result.id !== w.board_id ||
    result.mutation_id !== w.mutation_id ||
    result.revision !== w.revision + 1
  )
    throw Error("unexpected_board_ack");
  return result;
}

type Local = { key: string; mutation_id: string; writes: Write[] };
// Each operation is a sparse, idempotent patch. A drag doesn't enter this
// queue until release. Keep per-tab recovery streams separate on disk.
export class BoardSession {
  scope: Scope;
  key = crypto.randomUUID() as string;
  state: Snapshot = {
    layout: { places: {}, groups: [] },
    status: "loading",
    undo: false,
    redo: false,
    volatile: false,
  };
  listeners = new Set<() => void>();
  past: Layout[] = [];
  future: Layout[] = [];
  queue: Write[] = [];
  unplaced = new Set<string>();
  busy = false;
  loading = false;
  again = false;
  readonly map: boolean;
  readonly syncKey: string;
  readonly kind: string;
  constructor(scope: Scope, map = false) {
    this.map = map;
    this.syncKey = map ? "uno-map-sync" : "uno-canvas-sync";
    this.kind = map ? "map-pending" : "canvas-pending";
    this.scope = scope;
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  snapshot = () => this.state;
  set(data: Partial<Snapshot>) {
    this.state = { ...this.state, ...data, undo: !!this.past.length, redo: !!this.future.length };
    this.listeners.forEach((fn) => fn());
  }
  connect = () => {
    const thought = (e: Event) => {
      if ((e as CustomEvent).detail === this.scope.expected_user_id) void this.refresh();
    };
    const external = (e: StorageEvent) => {
      if (
        ((e.key === this.syncKey || (this.map && e.key === "uno-canvas-sync")) &&
          e.newValue?.startsWith(this.scope.expected_user_id + ":" + this.scope.board_id + ":")) ||
        (e.key === "uno-ideas-refresh" && e.newValue?.startsWith(this.scope.expected_user_id + ":"))
      )
        void this.refresh();
    };
    let wake: ReturnType<typeof setTimeout> | undefined;
    const focus = () => {
      clearTimeout(wake);
      wake = setTimeout(() => {
        if (
          !document.hidden &&
          navigator.onLine &&
          !this.loading &&
          !this.queue.length &&
          !document.querySelector(".ic-stage[data-drag]")
        )
          void this.refresh();
      }, 180);
    };
    const online = () => {
      if (this.queue.length) void this.flush();
      else void this.refresh();
    };
    window.addEventListener("uno-ideas-refresh", thought);
    window.addEventListener("storage", external);
    window.addEventListener("online", online);
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    void this.refresh();
    return () => {
      window.removeEventListener("uno-ideas-refresh", thought);
      window.removeEventListener("storage", external);
      window.removeEventListener("online", online);
      clearTimeout(wake);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  };
  async refresh() {
    if (this.loading || this.queue.length) {
      this.again = true;
      return;
    }
    this.loading = true;
    try {
      const scope = this.scope;
      const remote = await apiPost<Remote>(
        this.map ? "/workspace/ideas/map" : "/workspace/ideas/canvas",
        scope,
      );
      if (
        remote.user_id !== scope.expected_user_id ||
        remote.id !== scope.board_id ||
        !Array.isArray(remote.items) ||
        (this.map && !Array.isArray(remote.links))
      )
        throw Error("account_changed");
      if (this.queue.length || remote.revision < (this.state.remote?.revision ?? 0)) {
        this.again = true;
        return;
      }
      const first = !this.state.remote;
      if (!first && remote.revision !== this.state.remote?.revision) {
        this.past = [];
        this.future = [];
      }
      let layout = materialize(remote, scope);
      // Undo affects layout only. Keep newly captured cards and exclude archived or reassigned cards.
      if (!first && (this.past.length || this.future.length)) {
        const ids = Object.keys(layout.places);
        const previous = this.state.layout.places;
        if (ids.length !== Object.keys(previous).length || ids.some((id) => !previous[id])) {
          const reconcile = (snapshot: Layout): Layout => ({
            ...snapshot,
            // A newly restored thought brings its saved connections back with it.
            links: snapshot.links
              ?.filter((c) => layout.places[c.source] && layout.places[c.target])
              .concat(layout.links?.filter((c) => !previous[c.source] || !previous[c.target]) || []),
            places: Object.fromEntries(ids.map((id) => [id, snapshot.places[id] ?? layout.places[id]])),
          });
          this.past = this.past.map(reconcile);
          this.future = this.future.map(reconcile);
        }
      }
      if (first) {
        const rows = await cachedKind<Local>(scope.expected_user_id, this.kind).catch(() => {
          this.set({ volatile: true });
          return [];
        });
        const stream = rows.find(
          (s) =>
            s.writes[0]?.board_id === scope.board_id &&
            s.writes[0].expected_user_id === scope.expected_user_id,
        );
        if (stream) {
          this.key = stream.key;
          // The last committed mutation may have lost its HTTP acknowledgement.
          const confirmed = stream.writes.findIndex((w) => w.mutation_id === remote.mutation_id);
          this.queue = stream.writes.slice(confirmed + 1);
          if (!this.queue.length)
            void cacheDeleteIfMutation(scope.expected_user_id, this.kind, this.key, stream.mutation_id).catch(
              () => {},
            );
          for (const w of this.queue) layout = apply(layout, w);
        }
      }
      this.unplaced = new Set(
        remote.items.filter((item) => !item.place && layout.places[item.id]).map((item) => item.id),
      );
      this.set({ remote, layout, status: this.queue.length ? "saving" : "ready" });
      if (this.queue.length) void this.flush();
    } catch {
      if (!this.queue.length) this.set({ status: "unavailable" });
    } finally {
      this.loading = false;
      if (this.again && !this.queue.length) {
        this.again = false;
        void this.refresh();
      }
    }
  }
  commit(layout: Layout, history: "new" | "undo" | "redo" = "new") {
    const { remote, layout: previous, status } = this.state;
    if (!remote || status === "conflict") return;
    const delta = changes(previous, layout);
    const edges = this.map ? linkChanges(previous.links || [], layout.links || []) : undefined;
    if (!edges?.length && !delta.length && JSON.stringify(previous.groups) === JSON.stringify(layout.groups))
      return;
    // Freeze initial positions on the first layout gesture, never on a read.
    const included = new Set(delta.map((row) => row.id));
    for (const id of this.unplaced)
      if (!included.has(id) && layout.places[id]) delta.push({ id, ...layout.places[id] });
    this.unplaced.clear();
    if (history === "new") {
      this.future = [];
      this.past = [...this.past.slice(-49), previous];
    }
    const w: Write = {
      ...this.scope,
      revision: remote.revision + this.queue.length,
      mutation_id: crypto.randomUUID(),
      name: remote.name,
      groups: layout.groups,
      changes: delta,
      edges,
    };
    this.queue.push(w);
    this.set({ layout, status: "saving" });
    this.persist();
    void this.flush();
  }
  undo = () => {
    const last = this.past.pop();
    if (last) {
      this.future.push(this.state.layout);
      this.commit(last, "undo");
    }
  };
  redo = () => {
    const next = this.future.pop();
    if (next) {
      this.past.push(this.state.layout);
      this.commit(next, "redo");
    }
  };
  persist() {
    const writes = [...this.queue];
    if (!writes.length) return;
    const data: Local = { key: this.key, mutation_id: writes.at(-1)!.mutation_id, writes };
    void cachePut(this.scope.expected_user_id, this.kind, this.key, data).catch(() =>
      this.set({ volatile: true }),
    );
  }
  async flush() {
    if (this.busy || this.state.status === "conflict") return;
    this.busy = true;
    try {
      while (this.queue.length) {
        if (!navigator.onLine) {
          this.set({ status: "offline" });
          return;
        }
        const w = this.queue[0];
        this.set({ status: "saving" });
        const ack = await writeBoard(w);
        this.queue.shift();
        this.set({
          remote: { ...this.state.remote!, ...ack },
          status: this.queue.length ? "saving" : "ready",
        });
        if (this.queue.length) this.persist();
        else
          void cacheDeleteIfMutation(w.expected_user_id, this.kind, this.key, w.mutation_id).catch(() =>
            this.set({ volatile: true }),
          );
        try {
          localStorage.setItem(this.syncKey, w.expected_user_id + ":" + w.board_id + ":" + w.mutation_id);
        } catch {
          /* focus refresh */
        }
      }
      if (this.again) {
        this.again = false;
        void this.refresh();
      }
    } catch (e) {
      this.set({
        status: e instanceof ApiError && [409, 422, 404].includes(e.status) ? "conflict" : "failed",
      });
    } finally {
      this.busy = false;
    }
  }
  async useServer() {
    if (this.busy) return;
    const w = this.queue.at(-1);
    if (w) await cacheDeleteIfMutation(w.expected_user_id, this.kind, this.key, w.mutation_id);
    this.queue = [];
    this.past = [];
    this.future = [];
    this.set({ status: "loading", remote: undefined });
    await this.refresh();
  }
}
