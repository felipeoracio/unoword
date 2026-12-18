import {
  useCallback,
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
  type PointerEvent as ReactPointer,
} from "react";
import {
  bounds,
  clamp,
  move,
  patch,
  type BoardSession,
  type Layout,
  type View,
  type Point,
} from "./idea-canvas";
const initial: View = { x: 0, y: 0, zoom: 1, snap: false, dots: true };
type Drag = {
  kind: "pan" | "pinch" | "cards" | "resize" | "group" | "resizeGroup";
  start: Point;
  view: View;
  layout: Layout;
  ids: string[];
  group?: string;
  distance?: number;
};
function zoomAt(v: View, z: number, anchor: Point, target = anchor) {
  const zoom = clamp(z, 0.025, 2.5);
  return {
    ...v,
    zoom,
    x: target.x - ((anchor.x - v.x) * zoom) / v.zoom,
    y: target.y - ((anchor.y - v.y) * zoom) / v.zoom,
  };
}
export function useCanvasGestures(session: BoardSession, layout: Layout) {
  const field = useRef<HTMLDivElement>(null);
  const key =
    (session.map ? "uno-map-view:" : "uno-idea-view:") +
    session.scope.expected_user_id +
    ":" +
    session.scope.board_id;
  const [view, setView] = useState<View>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(key) || "null");
      if (v && Number.isFinite(v.x) && Number.isFinite(v.y) && v.zoom >= 0.025 && v.zoom <= 2.5) return v;
    } catch {
      /* optional viewport preference */
    }
    return initial;
  });
  const [size, setSize] = useState({ w: 1000, h: 700 });
  const [preview, setPreview] = useState<Layout>();
  const [selection, select] = useState<string[]>([]);
  const [activeGroup, setGroup] = useState<string>();
  const [multi, setMulti] = useState(false);
  const [dragging, setDragging] = useState<Drag["kind"]>();
  const frame = useRef(0),
    positions = useRef(new Map<number, Point>()),
    gesture = useRef<Drag | null>(null);
  const stage = useRef<DOMRect | null>(null);
  const latest = useRef(view);
  latest.current = view;
  const center = { x: size.w / 2, y: size.h / 2 };
  useLayoutEffect(() => {
    const node = field.current!;
    const observer = new ResizeObserver(() => {
      stage.current = null;
      setSize({ w: node.clientWidth, h: node.clientHeight });
    });
    observer.observe(node);
    const wheel = (e: WheelEvent) => {
      const inner = (e.target as HTMLElement).closest(".ic-body");
      if (inner && inner.scrollHeight > inner.clientHeight && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (gesture.current) return;
      const r = node.getBoundingClientRect();
      const p = { x: e.clientX - r.left, y: e.clientY - r.top };
      setView((v) =>
        e.ctrlKey || e.metaKey
          ? zoomAt(v, v.zoom * Math.exp(-e.deltaY * 0.006), p)
          : { ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) },
      );
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      node.removeEventListener("wheel", wheel);
      cancelAnimationFrame(frame.current);
      try {
        localStorage.setItem(key, JSON.stringify(latest.current));
      } catch {
        /* optional */
      }
    };
  }, [key]);
  useEffect(() => {
    const handle = setTimeout(() => {
      try {
        localStorage.setItem(key, JSON.stringify(view));
      } catch {
        /* optional */
      }
    }, 180);
    return () => clearTimeout(handle);
  }, [view, key]);
  function zoom(factor: number) {
    setView((v) => zoomAt(v, v.zoom * factor, center));
  }
  function fit(ids = Object.keys(layout.places), includeGroups = true) {
    // A just-accepted group may have moved since the last React render.
    const current = session.state.layout;
    const b = bounds(current, ids, includeGroups ? current.groups : []);
    if (!b) return setView((v) => ({ ...v, x: 0, y: 0, zoom: 1 }));
    const z = clamp(Math.min((size.w - 68) / b.w, (size.h - 128) / b.h), 0.025, 1);
    setView((v) => ({
      ...v,
      zoom: z,
      x: Math.round(center.x - (b.x + b.w / 2) * z),
      y: Math.round(center.y - 24 - (b.y + b.h / 2) * z),
    }));
  }
  const choose = useCallback((id: string, add = false) => {
    setGroup(undefined);
    select((s) => (add ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : [id]));
  }, []);
  function groupMembers(id: string) {
    return Object.keys(layout.places).filter((k) => layout.places[k].group_id === id);
  }
  function chooseGroup(id: string) {
    setGroup(id);
    select(groupMembers(id));
  }
  function pinch() {
    const [a, b] = Array.from(positions.current.values());
    return {
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }
  // The stage is fixed during a gesture. Avoid a forced layout read for every
  // pointer sample. A resize or scroll refreshes the cached stage bounds.

  useLayoutEffect(() => {
    const invalidate = () => {
      stage.current = null;
    };
    window.addEventListener("scroll", invalidate, true);
    window.addEventListener("resize", invalidate);
    return () => {
      window.removeEventListener("scroll", invalidate, true);
      window.removeEventListener("resize", invalidate);
    };
  }, []);
  function point(e: ReactPointer) {
    if (!positions.current.size) stage.current = null;
    const rect = (stage.current ??= field.current!.getBoundingClientRect());
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  function down(e: ReactPointer<HTMLDivElement>) {
    const target = e.target as HTMLElement;
    if (
      (e.button !== 0 && e.button !== 1) ||
      positions.current.size >= 2 ||
      target.closest("button:not([data-resize]),input,select,summary,.ic-body.scrollable")
    )
      return;
    const p = point(e);
    positions.current.set(e.pointerId, p);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (positions.current.size === 2) {
      const { mid, distance } = pinch();
      gesture.current = { kind: "pinch", start: mid, distance, view, layout, ids: [] };
      setPreview(undefined);
      setDragging("pinch");
      return;
    }
    const id = target.closest<HTMLElement>("[data-card]")?.dataset.card;
    const group = target.closest<HTMLElement>("[data-group]")?.dataset.group;
    const resize = !!target.closest("[data-resize]");
    const add = e.shiftKey || e.metaKey || e.ctrlKey || multi;
    let ids: string[] = [],
      kind: Drag["kind"] = "pan";
    if (e.button === 0 && id) {
      kind = resize ? "resize" : "cards";
      ids = selection.includes(id) && !resize ? selection : [...(add ? selection : []), id];
      if (add && !selection.includes(id) && !resize) choose(id, true);
      else if (!selection.includes(id) || resize) choose(id);
      else setGroup(undefined);
    } else if (e.button === 0 && group) {
      ids = groupMembers(group);
      chooseGroup(group);
      kind = resize ? "resizeGroup" : "group";
    } else if (e.button === 0) {
      select([]);
      setGroup(undefined);
    }
    gesture.current = { kind, start: p, view, layout, ids, group: kind === "pan" ? undefined : group };
    if (e.pointerType === "mouse") e.preventDefault();
    field.current?.focus({ preventScroll: true });
  }
  function draw(): Layout | undefined {
    const g = gesture.current;
    if (!g || !positions.current.size) return;
    const { view: v, layout: l, kind, start, ids, group } = g;
    if (kind === "pinch") {
      if (positions.current.size === 2) {
        const { mid, distance } = pinch();
        const next = zoomAt(v, (v.zoom * distance) / g.distance!, start, mid);
        latest.current = next;
        setView(next);
      }
      return;
    }
    const p = positions.current.values().next().value!;
    if (Math.hypot(p.x - start.x, p.y - start.y) < 3) return;
    setDragging(kind);
    if (kind === "pan") {
      setView({ ...v, x: v.x + p.x - start.x, y: v.y + p.y - start.y });
      return;
    }
    const dx = (p.x - start.x) / v.zoom,
      dy = (p.y - start.y) / v.zoom;
    const origin = group ? l.groups.find((x) => x.id === group)! : l.places[ids[0]];
    if (!origin) return;
    const snap = (a: number) => (v.snap ? Math.round(a / 20) * 20 : Math.round(a));
    if (kind === "resize")
      return patch(l, ids, { width: clamp(snap(l.places[ids[0]].width + dx), 200, 560) });
    if (kind === "resizeGroup")
      return {
        ...l,
        groups: l.groups.map((a) =>
          a.id === group
            ? { ...a, w: clamp(snap(a.w + dx), 260, 1000000), h: clamp(snap(a.h + dy), 200, 1000000) }
            : a,
        ),
      };
    return move(l, ids, snap(origin.x + dx) - origin.x, snap(origin.y + dy) - origin.y, group);
  }
  function motion(e: ReactPointer<HTMLDivElement>) {
    if (!positions.current.has(e.pointerId)) return;
    positions.current.set(e.pointerId, point(e));
    if (!frame.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        setPreview(draw());
      });
  }
  function end(e: ReactPointer<HTMLDivElement>) {
    if (!positions.current.has(e.pointerId)) return;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (e.type === "pointerup") {
      positions.current.set(e.pointerId, point(e));
      const result = draw();
      if (gesture.current?.kind === "pinch" && positions.current.size === 2) {
        // One finger can continue panning without selecting or moving a card.
        positions.current.delete(e.pointerId);
        gesture.current = {
          kind: "pan",
          start: positions.current.values().next().value!,
          view: latest.current,
          layout,
          ids: [],
        };
        setDragging("pan");
        return;
      }
      if (result && gesture.current?.layout === session.state.layout) session.commit(result);
    }
    positions.current.clear();
    gesture.current = null;
    setPreview(undefined);
    setDragging(undefined);
  }
  const displayed = preview || layout;
  const visible = (p: Point, w: number, h: number) =>
    (p.x + w) * view.zoom + view.x > -120 &&
    p.x * view.zoom + view.x < size.w + 120 &&
    (p.y + h) * view.zoom + view.y > -120 &&
    p.y * view.zoom + view.y < size.h + 120;
  return {
    field,
    view,
    setView,
    size,
    zoom,
    fit,
    visible,
    displayed,
    dragging,
    multi,
    setMulti,
    activeGroup,
    setGroup,
    chooseGroup,
    groupMembers,
    choose,
    selection,
    select,
    handlers: {
      onPointerDown: down,
      onPointerMove: motion,
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: end,
    },
  };
}
