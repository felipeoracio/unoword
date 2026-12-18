import { useState, useRef, type DragEvent } from "react";
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  FilePlus2,
  GripVertical,
  Link2,
  Pin,
  Plus,
  Square,
  SquareCheck,
  Rows3,
} from "lucide-react";
import { useThoughtQueue } from "@/lib/idea-studio";
import { useStoryboard, chapter, moveCards, type Card, type Chapter } from "@/lib/idea-storyboard";
import type { Scope } from "@/lib/idea-canvas";
import { Popup, EditCard } from "./IdeaCanvas";
import StoryOutline from "./StoryOutline";
import ThoughtField from "./ThoughtField";
import "@/styles/storyboard.css";

type Props = {
  scope: Scope;
  language: string;
  back: () => void;
  change: (id: string, project: string | null) => void;
};
type Panel =
  | { mode: "column"; draft: Chapter }
  | { mode: "card"; draft: Card }
  | { mode: "edit"; id: string }
  | { mode: "outline"; parts: Chapter[] };
type Drag = { column: string } | { ids: string[] };
function reorder(cols: Chapter[], from: string, to: string) {
  const next = cols.slice(),
    i = cols.findIndex((c) => c.id === from),
    j = cols.findIndex((c) => c.id === to);
  if (i >= 0 && j >= 0) next.splice(j, 0, ...next.splice(i, 1));
  return next;
}
export default function Storyboard({ scope, language, back, change }: Props) {
  const es = language === "es",
    t = (a: string, b: string) => (es ? b : a);
  const { expected_user_id: owner, project_id: project, board_id: board } = scope;
  const { data, status, save, discard, retry, volatile, load } = useStoryboard(scope, es);
  const [panel, show] = useState<Panel>();
  const [selection, setSelection] = useState<string[]>([]);
  const [target, setTarget] = useState("");
  const drag = useRef<Drag | null>(null);
  const [over, hover] = useState("");
  const [moving, setMoving] = useState<Drag | null>(null);
  const { pending } = useThoughtQueue(owner);
  const blocked = status !== "ready" || !!pending.length;
  const items = new Map(data?.items.map((i) => [i.id, i]));
  const selected = selection.filter((id) => items.has(id));
  const docs = data?.documents || [],
    cols = data?.columns || [];
  const docName = (id: string | null) => docs.find((d) => d.id === id)?.name;
  const current = panel?.mode === "column" ? cols.findIndex((c) => c.id === panel.draft.id) : -1;
  const card = panel?.mode === "card" ? panel.draft : null;
  const parent = cols.find((c) => card && c.cards.includes(card.id));
  const idx = card && parent ? parent.cards.indexOf(card.id) : -1;
  function close() {
    show(undefined);
  }
  function apply(next: Chapter[]) {
    save(next);
    close();
    setSelection([]);
  }
  function outline(parts: Chapter[]) {
    show({ mode: "outline", parts });
  }
  function begin(e: DragEvent, payload: Drag) {
    if (blocked) {
      e.preventDefault();
      return;
    }
    drag.current = payload;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("application/x-unoword-sort", "move");
    setMoving(payload);
  }
  function end() {
    drag.current = null;
    hover("");
    setMoving(null);
  }
  function hit(e: DragEvent, column: string) {
    const d = drag.current;
    if (!d || blocked) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const note = (e.target as HTMLElement).closest<HTMLElement>("[data-note]");
    const before =
      "ids" in d && note
        ? (e.clientY < note.getBoundingClientRect().top + note.offsetHeight / 2
            ? note
            : (note.nextElementSibling as HTMLElement | null)
          )?.dataset.note
        : undefined;
    if (e.type === "dragover") {
      hover(before || column);
      return;
    }
    if ("column" in d) {
      if (column !== d.column) apply(reorder(cols, d.column, column));
    } else if (!before || !d.ids.includes(before)) apply(moveCards(cols, d.ids, column, before));
    end();
  }
  const labels = {
    loading: t("Loading…", "Cargando…"),
    saving: t("Saving…", "Guardando…"),
    ready: t("Saved", "Guardado"),
    failed: t("Changes pending", "Cambios pendientes"),
    conflict: t("Board changed elsewhere", "Cambios en otro dispositivo"),
    unavailable: t("Unable to load", "Error al cargar"),
  };
  function statusBar() {
    return (
      <div className="sb-state" role="status">
        {pending.length && status === "ready"
          ? t("Thought pending · see Ideas", "Idea pendiente · ver Ideas")
          : labels[status]}
        {volatile && blocked && t(" · Keep open", " · No cierres")}
        {(status === "failed" || status === "unavailable") && (
          <button onClick={retry}>{t("Retry", "Reintentar")}</button>
        )}
        {status === "conflict" && (
          <button
            onClick={() => {
              if (
                confirm(
                  t(
                    "Discard this pending change and reload the saved version?",
                    "¿Descartar este cambio y recargar?",
                  ),
                )
              )
                void discard();
            }}
          >
            {t("Review & reload", "Recargar")}
          </button>
        )}
      </div>
    );
  }
  function toggle(ids: string[]) {
    const all = ids.every((id) => selected.includes(id));
    setSelection(all ? selected.filter((s) => !ids.includes(s)) : [...new Set([...selected, ...ids])]);
  }
  function pin(i: Card) {
    save({ idea_id: i.id, pinned: !i.pinned, documents: i.documents });
  }
  const chosen = cols
    .map((c) => ({ ...c, cards: c.cards.filter((id) => selected.includes(id)) }))
    .filter((c) => c.cards.length);
  const canEdit = status === "ready";
  return (
    <section className="idea-canvas storyboard" aria-label={t("Storyboard", "Guion gráfico")}>
      <div className="sb-top">
        <button onClick={back} aria-label={t("Back to canvas", "Volver al lienzo")}>
          <ArrowLeft />
        </button>
        <h1>{t("Storyboard", "Guion gráfico")}</h1>
        <select
          aria-label={t("Project", "Proyecto")}
          value={project || ""}
          disabled={!!data && blocked}
          onChange={(e) => change(e.target.value || owner, e.target.value || null)}
        >
          <option value="">{t("All thoughts", "Todas las ideas")}</option>
          {data?.projects.map((p) => (
            <option value={p.id} key={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label={t("Board", "Tablero")}
          value={board}
          disabled={!!data && blocked}
          onChange={(e) => change(e.target.value, project)}
        >
          <option value={project || owner}>{t("Main board", "Tablero principal")}</option>
          {data?.boards.map((b) => (
            <option value={b.id} key={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <span className="ic-spacer" />
        <button
          disabled={blocked || cols.length >= 149}
          onClick={() => show({ mode: "column", draft: chapter("") })}
        >
          <Plus />
          {t("Add column", "Añadir columna")}
        </button>
        <button
          className="ic-primary"
          disabled={blocked || !items.size}
          onClick={() => outline(selected.length ? chosen : cols.filter((c) => c.cards.length))}
        >
          <FilePlus2 />
          {t("Create outline", "Crear esquema")}
        </button>
      </div>
      <div className="sb-toolbar">
        {selected.length ? (
          <>
            <button onClick={() => setSelection([])}>
              <SquareCheck />
              {selected.length} · {t("Clear", "Borrar selección")}
            </button>
            <select
              aria-label={t("Move selected to", "Mover selección a")}
              disabled={blocked}
              value=""
              onChange={(e) => apply(moveCards(cols, selected, e.target.value))}
            >
              <option value="" disabled>
                {t("Move to…", "Mover a…")}
              </option>
              {cols.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </>
        ) : (
          <span>
            {items.size} {t("thoughts", "ideas")} · {cols.length} {t("columns", "columnas")}
          </span>
        )}
        <span className="ic-spacer" />
        {statusBar()}
      </div>
      <div className="sb-board" onDragEnd={end}>
        {cols.map((c, index) => (
          <section
            key={c.id}
            data-column={c.id}
            aria-label={c.name}
            className={"sb-lane" + (over === c.id ? " sb-over" : "") + (c.collapsed ? " sb-fold" : "")}
            onDragOver={(e) => hit(e, c.id)}
            onDrop={(e) => hit(e, c.id)}
          >
            <header draggable={!blocked} onDragStart={(e) => begin(e, { column: c.id })}>
              <button
                disabled={blocked}
                aria-expanded={!c.collapsed}
                aria-label={
                  c.collapsed
                    ? t("Expand column", "Expandir columna")
                    : t("Collapse column", "Contraer columna")
                }
                onClick={() => apply(cols.map((a) => (a === c ? { ...a, collapsed: !a.collapsed } : a)))}
              >
                {c.collapsed ? <ChevronRight /> : <ChevronDown />}
              </button>
              <h2>{c.name}</h2>
              <small>{c.cards.length}</small>
              <button
                disabled={blocked}
                aria-label={t("Column options", "Opciones de columna")}
                onClick={() => show({ mode: "column", draft: c })}
              >
                <Ellipsis />
              </button>
            </header>
            {!c.collapsed && (
              <>
                {c.document_id && (
                  <div className="sb-chapter">
                    <BookOpen />
                    {docName(c.document_id) || t("Inactive document", "Documento inactivo")}
                  </div>
                )}
                <div className="sb-stack">
                  {c.cards.map((id, n) => {
                    const i = items.get(id)!;
                    const checked = selected.includes(id);
                    return (
                      <article
                        key={id}
                        data-note={id}
                        data-picked={checked}
                        data-over={over === id}
                        data-moving={moving && "ids" in moving && moving.ids.includes(id)}
                        draggable={!blocked}
                        onDragStart={(e) => begin(e, { ids: checked ? selected : [id] })}
                      >
                        <div className="sb-actions">
                          <button
                            aria-label={t("Select thought", "Seleccionar idea") + " " + (n + 1)}
                            aria-pressed={checked}
                            onClick={() => toggle([id])}
                          >
                            {checked ? <SquareCheck /> : <Square />}
                          </button>
                          <GripVertical />
                          <span className="ic-spacer" />
                          {!!i.documents.length && (
                            <span
                              title={docs
                                .filter((d) => i.documents.includes(d.id))
                                .map((d) => d.name)
                                .join(", ")}
                            >
                              <Link2 /> {i.documents.length}
                            </span>
                          )}
                          <button
                            aria-label={t("Pin thought", "Fijar idea")}
                            aria-pressed={i.pinned}
                            disabled={blocked}
                            onClick={() => pin(i)}
                          >
                            <Pin />
                          </button>
                          <button
                            aria-label={t("Card options", "Opciones de tarjeta")}
                            disabled={blocked}
                            onClick={() => {
                              setTarget(c.id);
                              show({ mode: "card", draft: i });
                            }}
                          >
                            <Ellipsis />
                          </button>
                        </div>
                        <button
                          className="sb-copy"
                          title={t("Edit thought", "Editar idea")}
                          disabled={blocked}
                          onClick={() => show({ mode: "edit", id })}
                        >
                          {i.body}
                          {i.long ? "…" : ""}
                        </button>
                      </article>
                    );
                  })}
                  {!c.cards.length && (
                    <div className="sb-empty">
                      <Rows3 />
                      {index === 0 && !items.size
                        ? t(
                            "Capture thoughts on the canvas to get started.",
                            "Guarda ideas en el lienzo para comenzar.",
                          )
                        : t("Drop a thought here", "Suelta una idea aquí")}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        ))}
      </div>
      {panel?.mode === "column" && (
        <Popup
          title={current < 0 ? t("Add column", "Añadir columna") : t("Column options", "Opciones de columna")}
          close={close}
        >
          <ThoughtField
            search
            label={t("Column name", "Nombre de columna")}
            value={panel.draft.name}
            change={(name) => show({ ...panel, draft: { ...panel.draft, name: name.slice(0, 100) } })}
          />
          <label>
            {t("Chapter document", "Documento")}
            <select
              value={panel.draft.document_id || ""}
              onChange={(e) =>
                show({ ...panel, draft: { ...panel.draft, document_id: e.target.value || null } })
              }
            >
              <option value="">{t("None", "Ninguno")}</option>
              {panel.draft.document_id && !docName(panel.draft.document_id) && (
                <option value={panel.draft.document_id}>
                  {t("Inactive document", "Documento inactivo")}
                </option>
              )}
              {docs.map((d) => (
                <option value={d.id} key={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <small>
            {t(
              "Every card in this column will appear beside the linked document.",
              "Las tarjetas se mostrarán junto al documento vinculado.",
            )}
          </small>
          <button
            className="ic-primary"
            disabled={!panel.draft.name.trim() || blocked}
            onClick={() =>
              apply(
                current < 0 ? [...cols, panel.draft] : cols.map((c, n) => (n === current ? panel.draft : c)),
              )
            }
          >
            {t("Save column", "Guardar columna")}
          </button>
          {current >= 0 && (
            <>
              <div className="ic-row">
                {[-1, 1].map((d) => (
                  <button
                    key={d}
                    disabled={!cols[current + d] || blocked}
                    onClick={() => apply(reorder(cols, panel.draft.id, cols[current + d].id))}
                  >
                    {d < 0 ? <ArrowLeft /> : <ArrowRight />}
                    {d < 0 ? t("Move left", "Izquierda") : t("Move right", "Derecha")}
                  </button>
                ))}
              </div>
              <button
                disabled={!panel.draft.cards.length}
                onClick={() => {
                  toggle(panel.draft.cards);
                  close();
                }}
              >
                {t("Select column cards", "Seleccionar tarjetas")}
              </button>
              <button
                disabled={cols.length < 2 || blocked}
                onClick={() => {
                  const rest = cols.filter((c) => c.id !== panel.draft.id);
                  if (
                    confirm(
                      t(
                        "Remove this column? Cards will move to ",
                        "¿Quitar columna? Las tarjetas pasarán a ",
                      ) +
                        rest[0].name +
                        ".",
                    )
                  ) {
                    rest[0] = { ...rest[0], cards: [...rest[0].cards, ...panel.draft.cards] };
                    apply(rest);
                  }
                }}
              >
                {t("Remove column", "Quitar columna")}
              </button>
            </>
          )}
        </Popup>
      )}
      {card && parent && (
        <Popup title={t("Card options", "Opciones de tarjeta")} close={close}>
          <p className="sb-sample">{card.body}</p>
          <div className="ic-row">
            {[-1, 1].map((d) => (
              <button
                key={d}
                disabled={!parent.cards[idx + d] || blocked}
                onClick={() =>
                  apply(moveCards(cols, [card.id], parent.id, parent.cards[d < 0 ? idx - 1 : idx + 2]))
                }
              >
                {d < 0 ? <ArrowUp /> : <ArrowDown />}
                {d < 0 ? t("Move up", "Subir") : t("Move down", "Bajar")}
              </button>
            ))}
          </div>
          <label>
            {t("Move to", "Mover a")}
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {cols.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {target !== parent.id && (
            <button disabled={blocked} onClick={() => apply(moveCards(cols, [card.id], target))}>
              {t("Move card", "Mover tarjeta")}
            </button>
          )}
          <strong>{t("Associate with documents", "Vincular a documentos")}</strong>
          <div className="sb-docs">
            {docs.map((d) => (
              <label key={d.id}>
                <input
                  type="checkbox"
                  checked={card.documents.includes(d.id)}
                  onChange={(e) =>
                    show({
                      mode: "card",
                      draft: {
                        ...card,
                        documents: e.target.checked
                          ? [...card.documents, d.id]
                          : card.documents.filter((id) => id !== d.id),
                      },
                    })
                  }
                />
                {d.name}
              </label>
            ))}
            {!docs.length &&
              t("Create a document in the editor first.", "Crea un documento en el editor primero.")}
          </div>
          <button
            className="ic-primary"
            disabled={!canEdit}
            onClick={() => {
              save({ idea_id: card.id, pinned: card.pinned, documents: card.documents });
              close();
            }}
          >
            {t("Save links", "Guardar enlaces")}
          </button>
        </Popup>
      )}
      {panel?.mode === "outline" && (
        <StoryOutline
          owner={owner}
          chapters={panel.parts}
          items={items}
          es={es}
          close={close}
          created={() => void load()}
        />
      )}
      {panel?.mode === "edit" && (
        <Popup
          title={t("Edit thought", "Editar idea")}
          close={() => {
            close();
            void load();
          }}
        >
          <EditCard
            owner={owner}
            language={language}
            id={panel.id}
            close={() => {
              close();
              void load();
            }}
          />
        </Popup>
      )}
    </section>
  );
}
