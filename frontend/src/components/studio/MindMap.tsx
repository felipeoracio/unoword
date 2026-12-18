import { useEffect, useMemo, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Expand,
  Link2,
  Maximize2,
  Minus,
  Network,
  PenLine,
  Plus,
  Redo2,
  Search,
  Star,
  Undo2,
  X,
} from "lucide-react";
import {
  BoardSession,
  height,
  move,
  patch,
  type Scope,
  type Connection,
  type Place,
} from "@/lib/idea-canvas";
import { useCanvasGestures } from "@/lib/use-canvas-gestures";
import { useThoughtQueue } from "@/lib/idea-studio";
import { EditCard, Popup } from "./IdeaCanvas";
import ThoughtField from "./ThoughtField";
import "@/styles/idea-map.css";

type Props = {
  scope: Scope;
  language: string;
  back: () => void;
  change: (id: string, project: string | null) => void;
};
type Dialog =
  | { mode: "search" }
  | { mode: "edit" | "neighbors" | "choose"; id: string }
  | { mode: "link"; edge: Connection; original?: string };
const keyOf = (link: Connection) => link.source + ":" + link.target;
const other = (link: Connection, id: string) => (link.source === id ? link.target : link.source);

// Start and end at the card borders. Both the line and its label use the
// transient drag coordinates, without writing any geometry into a thought.
function route(a: Place, b: Place, reverse: boolean) {
  const ax = a.x + a.width / 2,
    ay = a.y + height(a) / 2,
    bx = b.x + b.width / 2,
    by = b.y + height(b) / 2;
  const horizontal =
    Math.abs(bx - ax) / ((a.width + b.width) / 2) >= Math.abs(by - ay) / ((height(a) + height(b)) / 2);
  const dx = horizontal ? Math.sign(bx - ax) : 0,
    dy = horizontal ? 0 : Math.sign(by - ay);
  const shift = reverse ? 24 : 0;
  const x = ax + dx * (a.width / 2 + 4) + dy * shift,
    y = ay + dy * (height(a) / 2 + 4) + dx * shift;
  const endX = bx - dx * (b.width / 2 + 8) + dy * shift,
    endY = by - dy * (height(b) / 2 + 8) + dx * shift;
  const bend = Math.max(25, Math.abs(horizontal ? endX - x : endY - y) * 0.52);
  return {
    path:
      "M" +
      x +
      " " +
      y +
      " C" +
      (x + dx * bend) +
      " " +
      (y + dy * bend) +
      " " +
      (endX - dx * bend) +
      " " +
      (endY - dy * bend) +
      " " +
      endX +
      " " +
      endY,
    x: (x + endX) / 2,
    y: (y + endY) / 2,
  };
}

export default function MindMap({ scope, language, back, change }: Props) {
  const es = language === "es",
    t = (en: string, spanish: string) => (es ? spanish : en);
  const { expected_user_id: owner, project_id: project, board_id: board } = scope;
  const [session] = useState(() => new BoardSession(scope, true));
  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  useEffect(() => session.connect(), [session]);
  const { remote, layout, status } = state;
  const { pending } = useThoughtQueue(owner);
  const g = useCanvasGestures(session, layout);
  const { displayed, view } = g;
  const [dialog, show] = useState<Dialog>();
  const [term, search] = useState(""),
    [label, rename] = useState("");
  const [branch, setBranch] = useState<string[]>();
  const cards = useMemo(() => new Map(remote?.items.map((i) => [i.id, i])), [remote]);
  const all = Array.from(cards.keys()).filter((id) => layout.places[id]);
  const links = layout.links || [];
  const { byId, pairs } = useMemo(() => {
    const byId = new Map<string, Connection[]>(),
      pairs = new Set<string>();
    for (const c of layout.links || []) {
      if (!cards.has(c.source) || !cards.has(c.target)) continue;
      pairs.add(keyOf(c));
      for (const id of [c.source, c.target]) {
        const list = byId.get(id) || [];
        list.push(c);
        byId.set(id, list);
      }
    }
    return { byId, pairs };
  }, [layout.links, cards]);
  const visibleIds = branch?.filter((id) => cards.has(id));
  const ids = visibleIds?.length ? visibleIds : all;
  const onMap = new Set(ids);
  const selected = g.selection.filter((id) => onMap.has(id));
  const active = selected[0];
  const neighbors = byId.get(active) || [];
  const related = new Set(neighbors.map((c) => other(c, active)));
  const blocked = !remote || status === "conflict" || status === "loading" || status === "unavailable";
  const valid = (id: string) => !!cards.get(id) && !!layout.places[id];
  const text = (id: string) => cards.get(id)?.body || "";
  const close = () => {
    show(undefined);
    search("");
    rename("");
  };
  const openLink = (edge: Connection) => {
    rename(edge.label);
    show({ mode: "link", edge, original: links.find((c) => keyOf(c) === keyOf(edge))?.label });
  };
  const connect = (id: string) => {
    g.choose(id);
    if (selected.length === 2 && selected.includes(id)) {
      const target = selected.find((x) => x !== id)!;
      openLink(
        links.find((c) => c.source === id && c.target === target) || { source: id, target, label: "" },
      );
    } else show({ mode: "choose", id });
  };
  function updateLink(c: Connection, remove = false) {
    if (!valid(c.source) || !valid(c.target) || blocked || changed) return;
    const next = links.filter((edge) => keyOf(edge) !== keyOf(c));
    if (!remove) next.push({ ...c, label: label.trim() });
    session.commit({ ...layout, links: next });
    close();
  }
  function visit(id: string) {
    if (!valid(id)) return;
    if (!onMap.has(id)) setBranch(undefined);
    const p = layout.places[id];
    g.choose(id);
    const z = Math.min(1, Math.max(0.45, (g.size.w - 44) / p.width));
    g.setView((v) => ({
      ...v,
      x: g.size.w / 2 - (p.x + p.width / 2) * z,
      y: g.size.h / 2 - 22 - (p.y + height(p) / 2) * z,
      zoom: z,
    }));
    close();
    requestAnimationFrame(() => g.field.current?.focus({ preventScroll: true }));
  }
  function expandFrom(seeds: string[]) {
    const found = new Set(seeds);
    for (const id of seeds) for (const edge of byId.get(id) || []) found.add(other(edge, id));
    return [...found];
  }
  function focusSet(next?: string[]) {
    setBranch(next);
    g.fit(next || all);
    close();
  }
  function flip(id: string) {
    session.commit(patch(layout, [id], { central: !layout.places[id].central }));
  }
  function keyboard(e: KeyboardEvent) {
    if (e.target !== g.field.current) return;
    const delta = e.shiftKey ? 80 : 20;
    const offsets: Record<string, number[]> = {
      ArrowLeft: [-delta, 0],
      ArrowRight: [delta, 0],
      ArrowUp: [0, -delta],
      ArrowDown: [0, delta],
    };
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      if (!blocked) {
        if (e.shiftKey) session.redo();
        else session.undo();
      }
    } else if (e.key === "Escape") {
      g.select([]);
    } else if (e.key === "Enter" && active) show({ mode: "neighbors", id: active });
    else if (offsets[e.key]) {
      const [x, y] = offsets[e.key];
      if (selected.length && !blocked) session.commit(move(layout, selected, x, y));
      else g.setView((v) => ({ ...v, x: v.x - x, y: v.y - y }));
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  const labels = {
    loading: t("Opening…", "Abriendo…"),
    ready: t("Saved", "Guardado"),
    saving: t("Saving…", "Guardando…"),
    offline: t("Offline · Changes pending", "Sin conexión · Cambios pendientes"),
    failed: t("Changes pending", "Cambios pendientes"),
    conflict: t("Map changed elsewhere", "Mapa modificado en otro lugar"),
    unavailable: t("Map unavailable", "Mapa no disponible"),
  };
  const filtered = (dialog?.mode === "choose" || dialog?.mode === "search" ? all : [])
    .filter((id) => text(id).toLowerCase().includes(term.toLowerCase()))
    .sort((a, b) => Number(!!layout.places[b].central) - Number(!!layout.places[a].central));
  const nextLevel = branch ? expandFrom(ids) : [];
  const edge = dialog?.mode === "link" ? dialog.edge : null;
  const existing = edge && pairs.has(keyOf(edge));
  const changed =
    dialog?.mode === "link" && dialog.original !== links.find((c) => keyOf(c) === keyOf(dialog.edge))?.label;
  // Keep lines that cross the viewport even when both endpoints are off screen.
  const routes = [];
  let total = 0;
  for (const c of links) {
    if (!onMap.has(c.source) || !onMap.has(c.target)) continue;
    total++;
    const a = displayed.places[c.source],
      b = displayed.places[c.target];
    if (!a || !b) continue;
    const x = Math.min(a.x, b.x),
      y = Math.min(a.y, b.y);
    if (
      !g.visible(
        { x, y },
        Math.max(a.x + a.width, b.x + b.width) - x,
        Math.max(a.y + height(a), b.y + height(b)) - y,
      )
    )
      continue;
    routes.push({ c, line: route(a, b, pairs.has(c.target + ":" + c.source)) });
  }
  const current = dialog && "id" in dialog ? dialog.id : null;
  return (
    <section className="idea-canvas mind-map" aria-label={t("Mind Map", "Mapa mental")}>
      <div className="mm-top">
        <button onClick={back} aria-label={t("Back to canvas", "Volver al lienzo")}>
          <ArrowLeft />
        </button>
        <h1>{t("Mind Map", "Mapa mental")}</h1>
        <select
          aria-label={t("Project", "Proyecto")}
          value={project || ""}
          onChange={(e) => change(e.target.value || owner, e.target.value || null)}
        >
          <option value="">{t("All thoughts", "Todas las ideas")}</option>
          {remote?.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label={t("Board", "Tablero")}
          value={board}
          onChange={(e) => change(e.target.value, project)}
        >
          <option value={project || owner}>{t("Main board", "Tablero principal")}</option>
          {remote?.boards.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <span className="ic-spacer" />
        <button
          aria-label={t("Find thought", "Buscar idea")}
          disabled={!all.length}
          onClick={() => show({ mode: "search" })}
        >
          <Search />
          {t("Find thought", "Buscar idea")}
        </button>
        <button
          className="ic-primary"
          disabled={blocked || all.length < 2}
          onClick={() => (active ? connect(active) : show({ mode: "choose", id: "" }))}
        >
          <Link2 />
          {t("Connect", "Conectar")}
        </button>
      </div>
      <div className="ic-tools">
        <button
          disabled={!state.undo || blocked}
          aria-label={t("Undo map change", "Deshacer")}
          onClick={session.undo}
        >
          <Undo2 />
        </button>
        <button
          disabled={!state.redo || blocked}
          aria-label={t("Redo map change", "Rehacer")}
          onClick={session.redo}
        >
          <Redo2 />
        </button>
        <i />
        {active ? (
          <>
            <button
              disabled={blocked}
              aria-pressed={!!layout.places[active].central}
              onClick={() => flip(active)}
            >
              <Star />
              {t("Central theme", "Tema central")}
            </button>
            <button onClick={() => show({ mode: "neighbors", id: active })}>
              <Network />
              {t("Connections", "Conexiones")} · {neighbors.length}
            </button>
            {!!neighbors.length && (
              <button onClick={() => focusSet(expandFrom([active]))}>
                {t("Focus branch", "Enfocar rama")}
              </button>
            )}
            <button aria-label={t("Clear selection", "Quitar selección")} onClick={() => g.select([])}>
              <X />
            </button>
          </>
        ) : (
          <span className="mm-hint">
            {t(
              "Select a thought to explore its connections.",
              "Selecciona una idea para explorar sus conexiones.",
            )}
          </span>
        )}
        {branch && (
          <>
            {nextLevel.length > ids.length && (
              <button onClick={() => focusSet(nextLevel)}>{t("Expand branch", "Expandir rama")}</button>
            )}
            <button onClick={() => focusSet()}>{t("Show all", "Mostrar todo")}</button>
          </>
        )}
        <span className="ic-spacer" />
        <span className="mm-status" role="status">
          {pending.length ? t("Thought pending", "Idea pendiente") : labels[status]}
        </span>
      </div>
      <div
        className="ic-stage"
        ref={g.field}
        data-drag={g.dragging}
        data-dots="true"
        tabIndex={0}
        aria-label={t(
          "Map. Use arrow keys to move selected ideas, Enter for connections.",
          "Mapa. Usa las flechas para mover ideas y Enter para conexiones.",
        )}
        {...g.handlers}
        onKeyDown={keyboard}
        style={{
          backgroundPosition: view.x + "px " + view.y + "px",
          backgroundSize: Math.max(10, 22 * view.zoom) + "px " + Math.max(10, 22 * view.zoom) + "px",
        }}
      >
        <div
          className="ic-plane"
          style={{ transform: "translate(" + view.x + "px," + view.y + "px) scale(" + view.zoom + ")" }}
        >
          <svg className="mm-lines" aria-hidden="true" width="1" height="1">
            <defs>
              <marker id="mm-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                <path d="M0 0 L7 3.5 L0 7Z" fill="var(--studio-link)" />
              </marker>
            </defs>
            {routes.map(({ c, line }) => {
              const hot = !active || c.source === active || c.target === active;
              return (
                <g key={keyOf(c)} data-link={keyOf(c)} opacity={hot ? 1 : 0.27}>
                  <path
                    d={line.path}
                    stroke={hot && active ? "var(--studio-link)" : "var(--studio-sky)"}
                    fill="none"
                    strokeWidth={hot && active ? 2.6 : 2}
                    markerEnd="url(#mm-arrow)"
                  />
                </g>
              );
            })}
          </svg>
          {view.zoom >= 0.42 &&
            routes.map(({ c, line }) => {
              if (!g.visible(line, 0, 0)) return null;
              return (
                <button
                  key={keyOf(c)}
                  className="mm-label"
                  style={{ left: line.x, top: line.y }}
                  title={c.label || t("Edit connection", "Editar conexión")}
                  aria-label={t("Edit connection", "Editar conexión") + " " + c.label}
                  onClick={() => openLink(c)}
                >
                  {c.label ? <span>{c.label}</span> : <Link2 />}
                </button>
              );
            })}
          {ids.map((id) => {
            const p = displayed.places[id];
            if (!p || !g.visible(p, p.width, height(p))) return null;
            const rows = byId.get(id) || [],
              picked = selected.includes(id),
              near = related.has(id);
            const style = {
              width: p.width,
              height: height(p),
              transform: "translate(" + p.x + "px," + p.y + "px)",
            };
            if (view.zoom < 0.34)
              return (
                <div
                  key={id}
                  className="ic-note ic-tiny"
                  data-color={p.central ? "amber" : "blue"}
                  data-card={id}
                  data-selected={picked}
                  style={style}
                >
                  {text(id).slice(0, 48)}
                </div>
              );
            return (
              <article
                key={id}
                className="ic-note mm-node"
                data-card={id}
                data-selected={picked}
                data-near={near}
                data-central={!!p.central}
                data-color={p.central ? "amber" : "blue"}
                style={style}
              >
                <div className="mm-node-tools">
                  <button
                    aria-label={t("Select ", "Seleccionar ") + text(id).slice(0, 56)}
                    aria-pressed={picked}
                    onClick={() => {
                      g.choose(id);
                      g.field.current?.focus({ preventScroll: true });
                    }}
                  >
                    {picked ? <Check /> : p.central ? <Star /> : <span />}
                  </button>
                  <button
                    className="mm-count"
                    onClick={() => {
                      g.choose(id);
                      show({ mode: "neighbors", id });
                    }}
                    aria-label={t("Related thoughts", "Ideas relacionadas") + " · " + rows.length}
                  >
                    <Network />
                    {rows.length}
                  </button>
                  <span className="ic-spacer" />
                  <button
                    aria-label={t("Connect thought", "Conectar idea")}
                    disabled={blocked || all.length < 2}
                    onClick={() => connect(id)}
                  >
                    <Link2 />
                  </button>
                  <button
                    aria-label={t("Edit thought", "Editar idea")}
                    onClick={() => show({ mode: "edit", id })}
                  >
                    <PenLine />
                  </button>
                  <button
                    aria-label={
                      p.expanded
                        ? t("Collapse thought", "Contraer idea")
                        : t("Expand thought", "Ampliar idea")
                    }
                    disabled={blocked}
                    onClick={() => session.commit(patch(layout, [id], { expanded: !p.expanded }))}
                  >
                    <Expand />
                  </button>
                </div>
                <p className={"ic-body" + (p.expanded ? " scrollable" : "")}>
                  {text(id)}
                  {cards.get(id)?.long ? "…" : ""}
                </p>
                <span data-resize="" className="ic-resize" />
              </article>
            );
          })}
        </div>
        {remote && !all.length && (
          <div className="ic-empty">
            <Network />
            <h2>{t("Start with a thought", "Empieza con una idea")}</h2>
            <button onClick={back}>{t("Add thoughts on the canvas", "Añade ideas en el lienzo")}</button>
          </div>
        )}
      </div>
      <div className="ic-footer">
        <span>
          {ids.length} {t("thoughts", "ideas")} · {total} {t("connections", "conexiones")}
        </span>
        <button aria-label={t("Zoom out", "Alejar")} onClick={() => g.zoom(0.8)}>
          <Minus />
        </button>
        <button
          aria-label={t("Reset zoom", "Restablecer zoom") + " · " + Math.round(view.zoom * 100) + "%"}
          onClick={() => g.zoom(1 / view.zoom)}
        >
          {Math.round(view.zoom * 100)}%
        </button>
        <button aria-label={t("Zoom in", "Acercar")} onClick={() => g.zoom(1.25)}>
          <Plus />
        </button>
        <button aria-label={t("Fit all", "Ajustar todo")} onClick={() => g.fit(ids)}>
          <Maximize2 />
        </button>
      </div>
      {(["failed", "unavailable", "conflict", "offline"].includes(status) || state.volatile) && (
        <aside className="ic-warning" role="alert">
          {state.volatile
            ? t("Keep this tab open until saved.", "Mantén esta pestaña abierta hasta guardar.")
            : labels[status]}
          {status === "conflict" ? (
            <button
              onClick={() => {
                if (
                  confirm(
                    t(
                      "Discard pending map changes and load the saved map?",
                      "¿Descartar cambios pendientes y recargar el mapa?",
                    ),
                  )
                )
                  void session.useServer();
              }}
            >
              {t("Discard & reload", "Descartar y recargar")}
            </button>
          ) : (
            <button onClick={() => (session.queue.length ? void session.flush() : void session.refresh())}>
              {t("Retry", "Reintentar")}
            </button>
          )}
        </aside>
      )}
      {dialog?.mode === "edit" && (
        <Popup title={t("Edit thought", "Editar idea")} close={close}>
          <EditCard id={dialog.id} owner={owner} language={language} close={close} />
        </Popup>
      )}
      {(dialog?.mode === "search" || dialog?.mode === "choose") && (
        <Popup
          title={
            dialog.mode === "search"
              ? t("Find thought", "Buscar idea")
              : current
                ? t("Connect to", "Conectar con")
                : t("Start from", "Empezar desde")
          }
          close={close}
        >
          {current && <p className="mm-preview">{text(current)}</p>}
          <ThoughtField search label={t("Search thoughts", "Buscar ideas")} value={term} change={search} />
          <div className="mm-results">
            {filtered
              .filter((id) => id !== current)
              .map((id) => (
                <button
                  key={id}
                  onClick={() => {
                    if (dialog.mode === "search") visit(id);
                    else if (!current) {
                      g.choose(id);
                      search("");
                      show({ mode: "choose", id });
                    } else
                      openLink(
                        links.find((c) => c.source === current && c.target === id) || {
                          source: current,
                          target: id,
                          label: "",
                        },
                      );
                  }}
                >
                  {layout.places[id]?.central && <Star />}
                  <span>{text(id)}</span>
                  {current && pairs.has(current + ":" + id) && <Link2 />}
                </button>
              ))}
            {!filtered.some((id) => id !== current) && (
              <p>{t("No matching thoughts", "No hay resultados")}</p>
            )}
          </div>
        </Popup>
      )}
      {edge && (
        <Popup
          title={existing ? t("Edit connection", "Editar conexión") : t("New connection", "Nueva conexión")}
          close={close}
        >
          <p className="mm-preview">{text(edge.source)}</p>
          <div className="mm-direction">
            <ArrowRight />
            {t("Connects to", "Conecta con")}
          </div>
          <p className="mm-preview">{text(edge.target)}</p>
          <ThoughtField
            search
            label={t("Relationship (optional)", "Relación (opcional)")}
            value={label}
            maxLength={80}
            change={rename}
          />
          <div className="mm-presets">
            {(es
              ? ["Inspiró", "Me recuerda a", "Contrasta con", "Llevó a"]
              : ["Inspired", "Reminds me of", "Contrasts with", "Led to"]
            ).map((v) => (
              <button key={v} aria-pressed={label === v} onClick={() => rename(v)}>
                {v}
              </button>
            ))}
          </div>
          {changed && (
            <p role="alert">
              {t(
                "This connection changed elsewhere. Close and reopen it to review the change.",
                "Esta conexión cambió en otro lugar. Ciérrala y vuelve a abrirla para revisarla.",
              )}
            </p>
          )}
          <button
            className="ic-primary"
            disabled={blocked || changed || !valid(edge.source) || !valid(edge.target)}
            onClick={() => updateLink(edge)}
          >
            {t("Save connection", "Guardar conexión")}
          </button>
          {existing && (
            <button disabled={blocked || changed} onClick={() => updateLink(edge, true)}>
              {t("Remove connection", "Quitar conexión")}
            </button>
          )}
        </Popup>
      )}
      {dialog?.mode === "neighbors" && (
        <Popup title={t("Related thoughts", "Ideas relacionadas")} close={close}>
          <p className="mm-preview">{text(dialog.id)}</p>
          <div className="mm-results">
            {(byId.get(dialog.id) || []).map((c) => {
              const id = other(c, dialog.id);
              return (
                <div key={keyOf(c)} className="mm-relation">
                  <button onClick={() => visit(id)}>
                    <span>
                      <small>
                        {c.source === dialog.id ? "→ " : "← "}
                        {c.label || t("Connected", "Conectada")}
                      </small>
                      {text(id)}
                    </span>
                  </button>
                  <button aria-label={t("Edit connection", "Editar conexión")} onClick={() => openLink(c)}>
                    <PenLine />
                  </button>
                </div>
              );
            })}
          </div>
          <button
            disabled={blocked || !valid(dialog.id)}
            onClick={() => {
              flip(dialog.id);
              close();
            }}
          >
            <Star />
            {layout.places[dialog.id]?.central
              ? t("Remove central theme", "Quitar tema central")
              : t("Make central theme", "Marcar como tema central")}
          </button>
          <button
            className="ic-primary"
            disabled={blocked || all.length < 2}
            onClick={() => connect(dialog.id)}
          >
            <Link2 />
            {t("Connect thought", "Conectar idea")}
          </button>
        </Popup>
      )}
    </section>
  );
}
