import {
  lazy,
  memo,
  useCallback,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type KeyboardEvent,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { apiPost } from "@/lib/api";
import IdeaStudio from "./IdeaStudio";
import {
  Network,
  Sparkles,
  CalendarRange,
  Columns3,
  PenLine,
  ArrowLeft,
  Check,
  Expand,
  Feather,
  FolderPlus,
  Group as GroupIcon,
  List,
  Maximize2,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  Search,
  Settings2,
  Undo2,
  X,
} from "lucide-react";
import {
  BoardSession,
  bounds,
  clamp,
  colors,
  coordinate,
  defaultPlace,
  height,
  move,
  patch,
  writeBoard,
  type Group,
  type Place,
  type Item,
  type Layout,
  type Scope,
} from "@/lib/idea-canvas";
import { useThoughtQueue, type Thought } from "@/lib/idea-studio";
import { useCanvasGestures } from "@/lib/use-canvas-gestures";
import ThoughtField from "./ThoughtField";
import "@/styles/idea-canvas.css";

type Props = {
  owner: string;
  language: string;
  initialProject?: string;
  close: () => void;
  list?: (project: string | null) => void;
};
type Modal = "edit" | "capture" | "group" | "rename" | "board" | "browse" | "arrange" | "view" | "copy";
export function EditCard({
  id,
  owner,
  language,
  close,
}: {
  id: string;
  owner: string;
  language: string;
  close: () => void;
}) {
  const query = useQuery({
    queryKey: ["thought", owner, id],
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const item = await apiPost<Thought>("/workspace/ideas/read/" + id, { expected_user_id: owner });
      if (item.id !== id || item.user_id !== owner || !Array.isArray(item.project_ids))
        throw Error("account_changed");
      return item;
    },
  });
  if (!query.data)
    return (
      <p role="status">
        {query.isError || query.isPaused
          ? language === "es"
            ? "No se pudo abrir."
            : "Couldn’t open this thought."
          : "…"}
      </p>
    );
  return <IdeaStudio owner={owner} language={language} editItem={query.data} finish={close} />;
}
export function Popup({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    const node = dialog.current
      ?.querySelector(".uw-thought-field")
      ?.shadowRoot?.querySelector<HTMLElement>("textarea,input");
    node?.focus();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      className="ic-popup"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X size={18} />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
const ClarityAssistant = lazy(() => import("./ClarityAssistant"));
const MindMap = lazy(() => import("./MindMap"));
const Timeline = lazy(() => import("./Timeline"));
const Storyboard = lazy(() => import("./Storyboard"));
export default function IdeaCanvas(props: Props) {
  const [project, setProject] = useState(props.initialProject || null);
  const [board, setBoard] = useState(project || props.owner);
  const [view, setView] = useState<"story" | "timeline" | "map">();
  const View = view === "map" ? MindMap : view === "timeline" ? Timeline : Storyboard;
  if (view)
    return (
      <Suspense fallback={<p role="status">Idea Studio…</p>}>
        <View
          key={project + ":" + board}
          scope={{ expected_user_id: props.owner, board_id: board, project_id: project }}
          language={props.language}
          back={() => setView(undefined)}
          change={(id, p) => {
            setProject(p);
            setBoard(id);
          }}
        />
      </Suspense>
    );
  return (
    <Canvas
      switchView={setView}
      key={project + ":" + board}
      {...props}
      scope={{ expected_user_id: props.owner, board_id: board, project_id: project }}
      switchBoard={(id, p = project) => {
        setProject(p);
        setBoard(id);
      }}
    />
  );
}
// Dragging changes only the moved place objects. Keep the other visible
// cards and their controls out of React's per-frame rendering path.
const CanvasNote = memo(function CanvasNote({
  item,
  p,
  groupName,
  selected,
  tiny,
  language,
  choose,
  edit,
  expand,
}: {
  item: Item;
  p: Place;
  groupName?: string;
  selected: boolean;
  tiny: boolean;
  language: string;
  choose: (id: string, add: boolean) => void;
  edit: (id: string) => void;
  expand: (id: string) => void;
}) {
  const id = item.id;
  const t = (en: string, es: string) => (language === "es" ? es : en);
  if (tiny)
    return (
      <div
        className="ic-note ic-tiny"
        data-card={id}
        data-selected={selected}
        data-color={p.color}
        style={{
          width: p.width,
          height: height(p),
          transform: "translate(" + p.x + "px," + p.y + "px)",
        }}
      >
        {item.body.slice(0, 44)}
      </div>
    );
  return (
    <article
      data-card={id}
      data-color={p.color}
      data-selected={selected}
      data-group-id={p.group_id || ""}
      className="ic-note"
      style={{
        width: p.width,
        height: height(p),
        transform: "translate(" + p.x + "px," + p.y + "px)",
      }}
    >
      <div className="ic-note-tools">
        <button
          aria-label={t("Select ", "Seleccionar ") + item.body.slice(0, 56)}
          aria-pressed={selected}
          onClick={() => choose(id, true)}
        >
          {selected ? <Check /> : <span />}
        </button>
        <span>{groupName}</span>
        <button aria-label={t("Edit thought", "Editar pensamiento")} onClick={() => edit(id)}>
          <PenLine />
        </button>
        <button
          aria-label={
            p.expanded
              ? t("Collapse thought", "Contraer pensamiento")
              : t("Expand thought", "Ampliar pensamiento")
          }
          onClick={() => expand(id)}
        >
          <Expand />
        </button>
      </div>
      <p tabIndex={p.expanded ? 0 : undefined} className={"ic-body" + (p.expanded ? " scrollable" : "")}>
        {item.body}
        {item.long ? "…" : ""}
      </p>
      <span data-resize="" className="ic-resize" />
    </article>
  );
});
function Canvas({
  owner,
  language,
  scope,
  close,
  list,
  switchView,
  switchBoard,
}: Props & {
  switchView: (view: "story" | "timeline" | "map") => void;
  scope: Scope;
  switchBoard: (id: string, project?: string | null) => void;
}) {
  const t = (en: string, es: string) => (language === "es" ? es : en);
  const board = scope.board_id,
    project = scope.project_id,
    primary = project || owner;
  const [session] = useState(() => new BoardSession(scope));
  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  useEffect(() => session.connect(), [session]);
  const { layout, remote, status } = state;
  const g = useCanvasGestures(session, layout),
    { view, displayed, select, selection, activeGroup } = g;
  const { box, pending } = useThoughtQueue(owner);
  const [modal, show] = useState<Modal>(),
    [name, setName] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [clarity, setClarity] = useState(false);
  const [editId, setEditId] = useState("");
  const [draft, setDraft] = useState(""),
    [term, setTerm] = useState("");
  const captured = useRef(new Set<string>());
  const group = layout.groups.find((a) => a.id === activeGroup);
  const items = useMemo(() => new Map(remote?.items.map((i) => [i.id, i])), [remote?.items]);
  const ids = selection.filter((id) => layout.places[id] && items.has(id));
  const keys = useMemo(
    () => Object.keys(layout.places).filter((id) => items.has(id)),
    [layout.places, items],
  );
  const groupNames = useMemo(() => new Map(displayed.groups.map((a) => [a.id, a.name])), [displayed.groups]);
  const editNote = useCallback((id: string) => {
    setEditId(id);
    setTerm("");
    setName("");
    setError("");
    show("edit");
  }, []);
  const disabled = status === "conflict" || status === "unavailable" || status === "loading";
  const expandNote = useCallback(
    (id: string) => {
      const current = session.state.layout;
      const p = current.places[id];
      if (p && !disabled) session.commit(patch(current, [id], { expanded: !p.expanded }));
    },
    [session, disabled],
  );
  const selected = new Set(ids);

  const title = {
    edit: t("Thought details", "Detalles"),
    capture: t("What’s on your mind?", "¿En qué estás pensando?"),
    group: t("New group", "Nuevo grupo"),
    rename: t("Rename group", "Renombrar grupo"),
    board: t("New board", "Nuevo tablero"),
    browse: t("Find a thought", "Buscar un pensamiento"),
    arrange: t("Arrange", "Organizar"),
    view: t("Canvas settings", "Ajustes del lienzo"),
    copy: t("Keep as new board", "Conservar en otro tablero"),
  };
  function open(which: Modal) {
    setTerm("");
    setName(which === "rename" ? group?.name || "" : "");
    setError("");
    show(which);
  }
  function dismiss() {
    show(undefined);
    g.field.current?.focus({ preventScroll: true });
  }
  function clear() {
    select([]);
    g.setGroup(undefined);
  }
  function change(l: Layout) {
    if (!disabled) session.commit(l);
  }
  function center() {
    return {
      x: coordinate((g.size.w / 2 - view.x) / view.zoom - 126),
      y: coordinate((g.size.h / 2 - view.y - 10) / view.zoom - 84),
    };
  }
  function locate(id: string) {
    const p = layout.places[id];
    g.choose(id);
    if (p) g.fit([id], false);
    else {
      const position = center();
      change({ ...layout, places: { ...layout.places, [id]: { ...defaultPlace(0), ...position } } });
    }
  }
  useEffect(() => {
    if (!remote || disabled) return;
    const found = remote.items.filter((item) => captured.current.has(item.id));
    if (!found.length) return;
    const places = { ...layout.places };
    const ids = found.map((i) => i.id);
    const c = center();
    const used = Object.values(layout.places);
    let y = c.y;
    for (const item of found) {
      captured.current.delete(item.id);
      while (used.some((p) => Math.abs(p.x - c.x) < 252 && Math.abs(p.y - y) < 168)) y += 192;
      places[item.id] = { ...defaultPlace(0), x: c.x, y: coordinate(y) };
      y += 192;
    }
    session.commit({ ...layout, places });
    select(ids);
    g.setGroup(undefined);
    g.setView((v) => ({ ...v, y: g.size.h / 2 - (places[ids.at(-1)!].y + 84) * v.zoom }));
  });
  function capture() {
    if (!draft.trim()) return;
    const id = crypto.randomUUID();
    captured.current.add(id);
    box.queue({
      id,
      user_id: owner,
      body: draft,
      revision: 0,
      project_ids: project ? [project] : [],
      archived_at: null,
      updated_at: "",
      mutation_id: "",
    });
    setDraft("");
    dismiss();
  }
  function wrap() {
    const b = bounds(layout, ids);
    const c = center(),
      id = crypto.randomUUID();
    const a: Group = {
      id,
      name: name.trim(),
      x: coordinate((b?.x ?? c.x) - 22),
      y: coordinate((b?.y ?? c.y) - 58),
      w: Math.max(320, (b?.w ?? 320) + 44),
      h: Math.max(256, (b?.h ?? 206) + 80),
    };
    change({ ...patch(layout, ids, { group_id: id }), groups: [...layout.groups, a] });
    g.setGroup(id);
    dismiss();
  }
  async function newBoard(copy: boolean) {
    if (busy) return;
    setBusy(true);
    const id = crypto.randomUUID();
    const members = copy ? Object.keys(layout.places) : ids;
    try {
      await writeBoard({
        ...scope,
        board_id: id,
        revision: 0,
        mutation_id: crypto.randomUUID(),
        name: name.trim(),
        groups: copy ? layout.groups : [],
        changes: members
          .filter((key) => items.has(key))
          .map((key) => ({
            ...layout.places[key],
            id: key,
            group_id: copy ? layout.places[key].group_id : null,
          })),
      });
      if (copy) await session.useServer();
      switchBoard(id);
    } catch {
      setError(
        t(
          "Couldn’t confirm this board. Check your connection.",
          "No se pudo confirmar el tablero. Revisa la conexión.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  function submit() {
    if (!name.trim()) return;
    if (modal === "group") wrap();
    if (modal === "rename" && group) {
      change({
        ...layout,
        groups: layout.groups.map((a) => (a.id === group.id ? { ...a, name: name.trim() } : a)),
      });
      dismiss();
    }
    if (modal === "board" || modal === "copy") void newBoard(modal === "copy");
  }
  function nudge(x: number, y: number) {
    if (group || ids.length) change(move(layout, ids, x, y, group?.id));
    else g.setView((v) => ({ ...v, x: v.x - x, y: v.y - y }));
  }
  function assign(groupId: string) {
    const to = layout.groups.find((a) => a.id === groupId);
    if (!to) {
      change(patch(layout, ids, { group_id: null }));
      return;
    }
    const places = { ...layout.places };
    let y = to.y + 56;
    for (const [id, p] of Object.entries(places))
      if (p.group_id === to.id && !selected.has(id)) y = Math.max(y, p.y + height(p) + 18);
    let w = to.w;
    for (const id of ids) {
      const p = places[id];
      places[id] = { ...p, group_id: to.id, x: to.x + 20, y };
      y += height(p) + 18;
      w = Math.max(w, p.width + 40);
    }
    const groups = layout.groups.map((a) => (a.id === to.id ? { ...a, w, h: Math.max(a.h, y - to.y) } : a));
    change({ places, groups });
    g.setGroup(undefined);
    const b = bounds({ places, groups }, ids);
    if (b) g.setView((v) => ({ ...v, x: 40 - b.x * v.zoom, y: 72 - b.y * v.zoom }));
  }
  function keyboard(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing || modal || g.dragging || e.target !== e.currentTarget) return;
    const mod = e.ctrlKey || e.metaKey;
    const step = e.shiftKey ? 80 : 20;
    if (mod && e.key.toLowerCase() === "z") {
      if (!disabled) (e.shiftKey ? session.redo : session.undo)();
    } else if (mod && e.key.toLowerCase() === "a") {
      g.setGroup(undefined);
      select(keys);
    } else if (e.key === "Enter" && ids.length === 1 && !group) {
      editNote(ids[0]);
    } else if (e.key === "Escape" && (ids.length || group)) {
      clear();
      e.stopPropagation();
    } else if (e.key === "ArrowUp") nudge(0, -step);
    else if (e.key === "ArrowDown") nudge(0, step);
    else if (e.key === "ArrowLeft") nudge(-step, 0);
    else if (e.key === "ArrowRight") nudge(step, 0);
    else if (e.key === "+" || e.key === "=") g.zoom(1.2);
    else if (e.key === "-") g.zoom(1 / 1.2);
    else return;
    e.preventDefault();
  }
  const labels = {
    ready: t("Saved", "Guardado"),
    loading: t("Opening…", "Abriendo…"),
    saving: t("Saving…", "Guardando…"),
    offline: t("Offline · pending", "Sin conexión · pendiente"),
    failed: t("Save failed", "Error al guardar"),
    conflict: t("Layout conflict · local version", "Conflicto · versión local"),
    unavailable: t("Couldn’t refresh", "Error de conexión"),
  };
  const palette = ["Cream", "Blue", "Sage", "Lavender", "Rose", "Amber", "Gray"],
    paleta = ["Crema", "Azul", "Salvia", "Lavanda", "Rosa", "Ámbar", "Gris"];
  const icon = (label: string, action: () => void, child: ReactNode, off = false, pressed?: boolean) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={off}
      aria-pressed={pressed}
      onClick={action}
    >
      {child}
    </button>
  );
  const directions = (
    <div className="ic-row">
      {["←", "↑", "↓", "→"].map((s, i) => (
        <button
          key={s}
          aria-label={t(
            ["Move left", "Move up", "Move down", "Move right"][i],
            ["Mover izquierda", "Subir", "Bajar", "Mover derecha"][i],
          )}
          onClick={() => nudge([-20, 0, 0, 20][i], [0, -20, 20, 0][i])}
        >
          {s}
        </button>
      ))}
    </div>
  );
  const statusLabel = (
    <span className="ic-status" role="status">
      {labels[status]}
    </span>
  );
  return (
    <section className="idea-canvas" aria-label="Idea Studio">
      <div className="ic-top">
        {icon(t("Back", "Volver"), close, <ArrowLeft />)}
        <h1>Idea Studio</h1>
        <select
          aria-label={t("Project", "Proyecto")}
          value={project || ""}
          onChange={(e) => switchBoard(e.target.value || owner, e.target.value || null)}
        >
          <option value="">{t("All thoughts", "Todos los pensamientos")}</option>
          {remote?.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label={t("Board", "Tablero")}
          value={board}
          onChange={(e) => switchBoard(e.target.value)}
        >
          <option value={primary}>{t("Freeform Canvas", "Lienzo libre")}</option>
          {remote?.boards.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        {icon(title.board, () => open("board"), <FolderPlus />, disabled)}
        <span className="ic-spacer" />
        {list && icon(t("List view", "Vista de lista"), () => list(project), <List />)}
        {icon(title.browse, () => open("browse"), <Search />, !remote)}
        <button
          className="ic-primary"
          disabled={!remote || disabled}
          onClick={() => open("capture")}
          aria-label={t("Capture thought", "Guardar pensamiento")}
        >
          <Plus />
          <span>{t("Capture thought", "Guardar pensamiento")}</span>
        </button>
      </div>
      <div className="ic-tools">
        <button onClick={() => switchView("story")} disabled={!remote || status !== "ready"}>
          <Columns3 />
          {t("Storyboard", "Guion gráfico")}
        </button>
        <button onClick={() => switchView("timeline")} disabled={!remote || status !== "ready"}>
          <CalendarRange />
          {t("Timeline", "Cronología")}
        </button>
        <button onClick={() => switchView("map")} disabled={!remote || status !== "ready"}>
          <Network />
          {t("Mind Map", "Mapa mental")}
        </button>
        <i />
        <button
          className="ic-clarity"
          disabled={status !== "ready" || !keys.length || !!pending.length}
          onClick={() => setClarity(true)}
        >
          <Sparkles />
          {t("Clarity Assistant", "Asistente de claridad")}
        </button>
        <i />
        {icon(t("Undo layout", "Deshacer"), session.undo, <Undo2 />, disabled || !state.undo)}
        {icon(t("Redo layout", "Rehacer"), session.redo, <Redo2 />, disabled || !state.redo)}
        <i />
        {icon(
          t("Select multiple", "Selección múltiple"),
          () => g.setMulti(!g.multi),
          <MousePointer2 />,
          false,
          g.multi,
        )}
        <button
          disabled={disabled || layout.groups.length >= 200}
          aria-label={title.group}
          onClick={() => open("group")}
        >
          <GroupIcon />
          <span>{title.group}</span>
        </button>
        {(ids.length > 0 || group) && (
          <>
            <i />
            <button onClick={() => open("arrange")} disabled={disabled}>
              {title.arrange} · {group ? group.name : ids.length}
            </button>
            {icon(t("Clear selection", "Quitar selección"), clear, <X />)}
          </>
        )}
        <span className="ic-spacer" />
        {statusLabel}
        {icon(title.view, () => open("view"), <Settings2 />)}
      </div>
      <div
        className="ic-stage"
        data-dots={view.dots}
        data-drag={g.dragging}
        ref={g.field}
        tabIndex={0}
        aria-label={t(
          "Canvas. Arrow keys move selection or pan. Enter edits one selected thought.",
          "Lienzo. Usa las flechas para mover la selección o la vista. Intro edita una idea seleccionada.",
        )}
        onKeyDown={keyboard}
        {...g.handlers}
        style={{
          backgroundPosition: view.x + "px " + view.y + "px",
          backgroundSize: Math.max(10, 20 * view.zoom) + "px " + Math.max(10, 20 * view.zoom) + "px",
        }}
      >
        <div
          className="ic-plane"
          style={{ transform: "translate(" + view.x + "px," + view.y + "px) scale(" + view.zoom + ")" }}
        >
          {displayed.groups
            .filter((a) => g.visible(a, a.w, a.h))
            .map((a) => (
              <div
                key={a.id}
                data-group={a.id}
                className={
                  "ic-group" +
                  (a.id === activeGroup ? " active" : "") +
                  (g.dragging === "cards" && ids.some((id) => displayed.places[id]?.group_id === a.id)
                    ? " drop"
                    : "")
                }
                style={{ left: a.x, top: a.y, width: a.w, height: a.h }}
              >
                <div className="ic-title">
                  <GroupIcon size={16} />
                  <strong>{a.name}</strong>
                  <button
                    aria-label={t("Select group ", "Seleccionar grupo ") + a.name}
                    onClick={() => g.chooseGroup(a.id)}
                  >
                    <Settings2 />
                  </button>
                </div>
                <span data-resize="" className="ic-resize" />
              </div>
            ))}
          {keys.map((id) => {
            const p = displayed.places[id],
              item = items.get(id)!;
            if (!g.visible(p, p.width, height(p))) return null;
            return (
              <CanvasNote
                key={id}
                item={item}
                p={p}
                groupName={groupNames.get(p.group_id || "")}
                selected={selected.has(id)}
                tiny={view.zoom < 0.34}
                language={language}
                choose={g.choose}
                edit={editNote}
                expand={expandNote}
              />
            );
          })}
        </div>
        {remote && !keys.length && !layout.groups.length && (
          <div className="ic-empty">
            <Feather />
            <h2>{t("A little room to think.", "Un espacio para pensar.")}</h2>
            <p>
              {t("Capture a thought, then move it anywhere.", "Guarda una idea y muévela donde quieras.")}
            </p>
            {board !== primary && (
              <button onClick={() => open("browse")}>
                {t("Add existing thoughts", "Añadir pensamientos")}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="ic-footer">
        <span>
          {keys.length} {t("thoughts", "pensamientos")}
        </span>
        {icon(t("Zoom out", "Alejar"), () => g.zoom(1 / 1.25), <Minus />)}
        <button
          title={t("Reset zoom", "Restablecer zoom")}
          aria-label={Math.round(view.zoom * 100) + "% · " + t("Reset zoom", "Restablecer zoom")}
          onClick={() => g.zoom(1 / view.zoom)}
        >
          {Math.round(view.zoom * 100)}%
        </button>
        {icon(t("Zoom in", "Acercar"), () => g.zoom(1.25), <Plus />)}
        {icon(t("Fit all", "Ajustar todo"), () => g.fit(), <Maximize2 />)}
      </div>
      {(!["ready", "saving", "loading"].includes(status) ||
        pending.length > 0 ||
        state.volatile ||
        (error && !modal)) && (
        <aside className="ic-warning" role="status">
          {status === "conflict" ? (
            <>
              {labels.conflict}
              <button onClick={() => open("copy")}>{title.copy}</button>
              <button
                onClick={() => {
                  if (
                    confirm(
                      t(
                        "Discard pending layout changes and reload?",
                        "¿Descartar cambios locales y volver a cargar?",
                      ),
                    )
                  )
                    void session.useServer();
                }}
              >
                {t("Use synced layout", "Usar versión guardada")}
              </button>
            </>
          ) : status === "failed" || status === "unavailable" || status === "offline" ? (
            <>
              {labels[status]}
              <button onClick={() => void (status === "unavailable" ? session.refresh() : session.flush())}>
                {t("Retry", "Reintentar")}
              </button>
            </>
          ) : null}
          {pending.map((e) => (
            <span key={e.item.key}>
              {t("Thought pending", "Pensamiento pendiente")} · {e.item.body.slice(0, 40)}
              {["offline", "failed", "storage"].includes(e.status) && (
                <button onClick={() => void box.flush(e.item.key)}>{t("Retry", "Reintentar")}</button>
              )}
            </span>
          ))}
          {state.volatile &&
            t(
              "Local recovery unavailable. Keep this page open.",
              "Sin recuperación local. Mantén la página abierta.",
            )}
          {error && !modal && error}
        </aside>
      )}
      {clarity && (
        <Suspense fallback={<span role="status">…</span>}>
          <ClarityAssistant
            session={session}
            items={items}
            selected={ids}
            es={language === "es"}
            close={() => {
              setClarity(false);
              g.field.current?.focus({ preventScroll: true });
            }}
            reveal={(ids) => {
              g.setGroup(undefined);
              select(ids);
              g.fit(ids, false);
            }}
          />
        </Suspense>
      )}
      {modal && (
        <Popup title={title[modal]} close={dismiss}>
          {modal === "edit" ? (
            <EditCard owner={owner} language={language} id={editId} close={dismiss} />
          ) : modal === "capture" ? (
            <>
              <p>
                {t("Save to", "Guardar en")} ·{" "}
                {remote?.projects.find((p) => p.id === project)?.name || t("Inbox", "Bandeja")}
              </p>
              <ThoughtField
                label={t("New thought", "Nuevo pensamiento")}
                value={draft}
                change={setDraft}
                submit={capture}
              />
              <button className="ic-primary" disabled={!draft.trim()} onClick={capture}>
                {t("Capture Thought", "Guardar pensamiento")}
              </button>
            </>
          ) : modal === "browse" ? (
            <>
              <ThoughtField
                search
                label={t("Search thoughts", "Buscar pensamientos")}
                value={term}
                change={setTerm}
              />
              <div className="ic-results">
                {remote?.items
                  .filter((i) => i.body.toLocaleLowerCase().includes(term.toLocaleLowerCase()))
                  .map((i) => (
                    <button
                      key={i.id}
                      onClick={() => {
                        locate(i.id);
                        dismiss();
                      }}
                    >
                      {layout.places[i.id] ? <Search /> : <Plus />}
                      <span>{i.body.slice(0, 115)}</span>
                    </button>
                  ))}
              </div>
            </>
          ) : modal === "view" ? (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={view.snap}
                  onChange={() => g.setView({ ...view, snap: !view.snap })}
                />
                {t("Snap to grid", "Ajustar a la cuadrícula")}
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={view.dots}
                  onChange={() => g.setView({ ...view, dots: !view.dots })}
                />
                {t("Dotted background", "Fondo de puntos")}
              </label>
              <p>
                {t(
                  "Drag the desk to pan. Pinch or Ctrl + scroll to zoom. Shift-click to select several notes. Use arrow keys to move the selection.",
                  "Arrastra para moverte. Pellizca o usa Ctrl y la rueda para acercarte. Mayús + clic selecciona varias notas. Muévelas con las flechas.",
                )}
              </p>
              <button
                onClick={() => {
                  g.setGroup(undefined);
                  select(keys);
                  dismiss();
                }}
              >
                {t("Select all thoughts", "Seleccionar todo")}
              </button>
              {layout.groups.map((a) => (
                <button
                  key={a.id}
                  onClick={() => {
                    g.chooseGroup(a.id);
                    dismiss();
                  }}
                >
                  {t("Select group", "Seleccionar grupo")} · {a.name}
                </button>
              ))}
            </>
          ) : modal === "arrange" ? (
            <>
              <div className="ic-row">
                {colors.map((color, i) => (
                  <button
                    key={color}
                    className="ic-swatch"
                    data-color={color}
                    aria-label={t(palette[i], paleta[i])}
                    title={t(palette[i], paleta[i])}
                    disabled={!ids.length}
                    aria-pressed={!!ids.length && ids.every((id) => layout.places[id].color === color)}
                    onClick={() => change(patch(layout, ids, { color }))}
                  >
                    {!!ids.length && ids.every((id) => layout.places[id].color === color) && <Check />}
                  </button>
                ))}
              </div>
              {directions}
              {group ? (
                <>
                  <button onClick={() => open("rename")}>{title.rename}</button>
                  <label>
                    {t("Group width", "Ancho de grupo")}
                    {["−", "+"].map((sign, i) => (
                      <button
                        key={sign}
                        onClick={() =>
                          change({
                            ...layout,
                            groups: layout.groups.map((a) =>
                              a.id === group.id ? { ...a, w: clamp(a.w + (i ? 40 : -40), 260, 1000000) } : a,
                            ),
                          })
                        }
                      >
                        {sign}
                      </button>
                    ))}
                  </label>
                  <label>
                    {t("Group height", "Alto de grupo")}
                    {["−", "+"].map((sign, i) => (
                      <button
                        key={sign}
                        onClick={() =>
                          change({
                            ...layout,
                            groups: layout.groups.map((a) =>
                              a.id === group.id ? { ...a, h: clamp(a.h + (i ? 40 : -40), 200, 1000000) } : a,
                            ),
                          })
                        }
                      >
                        {sign}
                      </button>
                    ))}
                  </label>
                  <button
                    onClick={() => {
                      change({
                        ...patch(layout, ids, { group_id: null }),
                        groups: layout.groups.filter((a) => a.id !== group.id),
                      });
                      clear();
                      dismiss();
                    }}
                  >
                    {t("Ungroup", "Desagrupar")}
                  </button>
                </>
              ) : (
                ids.length > 0 && (
                  <>
                    <div className="ic-row">
                      <button
                        onClick={() =>
                          change(
                            patch(layout, ids, { width: clamp(layout.places[ids[0]].width - 32, 200, 560) }),
                          )
                        }
                      >
                        {t("Narrower", "Más estrecha")}
                      </button>
                      <button
                        onClick={() =>
                          change(
                            patch(layout, ids, { width: clamp(layout.places[ids[0]].width + 32, 200, 560) }),
                          )
                        }
                      >
                        {t("Wider", "Más ancha")}
                      </button>
                    </div>
                    {ids.length === 1 && (
                      <button
                        onClick={() => {
                          setEditId(ids[0]);
                          open("edit");
                        }}
                      >
                        {t("Edit thought", "Editar pensamiento")}
                      </button>
                    )}
                    <button onClick={() => open("group")}>{title.group}</button>
                    <select
                      aria-label={t("Move to group", "Mover al grupo")}
                      value="choose"
                      onChange={(e) => {
                        assign(e.target.value);
                        dismiss();
                      }}
                    >
                      <option value="choose" disabled>
                        {t("Move to group", "Mover al grupo")}
                      </option>
                      <option value="">{t("No group", "Sin grupo")}</option>
                      {layout.groups.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                    {board !== primary && (
                      <button
                        onClick={() => {
                          const places = { ...layout.places };
                          ids.forEach((id) => delete places[id]);
                          change({ ...layout, places });
                          clear();
                          dismiss();
                        }}
                      >
                        {t("Remove from this board", "Quitar de este tablero")}
                      </button>
                    )}
                  </>
                )
              )}
              <button className="ic-primary" onClick={dismiss}>
                {t("Done", "Listo")}
              </button>
            </>
          ) : (
            <>
              <ThoughtField
                search
                label={t("Name", "Nombre")}
                value={name}
                change={(v) => setName(v.slice(0, 80))}
              />
              {modal === "board" && (
                <p>
                  {t("Selected thoughts to include", "Pensamientos seleccionados")}: {ids.length}
                </p>
              )}
              <button className="ic-primary" disabled={!name.trim() || busy} onClick={submit}>
                {t("Save", "Guardar")}
              </button>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </Popup>
      )}
    </section>
  );
}
