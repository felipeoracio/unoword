import { useState, useEffect, useSyncExternalStore } from "react";
import { ArrowUp, ArrowDown, Check, Undo2 } from "lucide-react";
import { BoardSession, bounds, height, type Layout, type Item } from "@/lib/idea-canvas";
import type { Mode, Props, Proposal } from "./ClarityAssistant";
import { Popup } from "./IdeaCanvas";
import StoryOutline from "./StoryOutline";
import ThoughtField from "./ThoughtField";

type Row = Proposal & { key: number; accepted?: boolean; dismissed?: boolean; editing?: boolean };
type Review = Props & { action: Mode; reviewed: Item[]; suggestions: Proposal[]; back: () => void };

// Make a separate, non-overlapping area. A single layout undo restores all
// earlier positions and group memberships, including already grouped cards.
function grouped(layout: Layout, row: Row) {
  const box = bounds(layout, undefined, layout.groups)!;
  const x = box.x + box.w + 64,
    y = box.y;
  const id = crypto.randomUUID(),
    places = { ...layout.places };
  const columns = Math.ceil(Math.sqrt(row.cards.length));
  const width = Math.max(252, ...row.cards.map((id) => places[id].width)) + 20;
  const step = Math.max(...row.cards.map((id) => height(places[id]))) + 20;
  row.cards.forEach((key, index) => {
    places[key] = {
      ...places[key],
      group_id: id,
      x: x + 20 + (index % columns) * width,
      y: y + 58 + Math.floor(index / columns) * step,
    };
  });
  const group = {
    id,
    name: row.title.trim(),
    x,
    y,
    w: width * columns + 20,
    h: step * Math.ceil(row.cards.length / columns) + 68,
  };
  if (x + group.w > 1000000 || y + group.h > 1000000 || layout.groups.length >= 200) return null;
  return { places, groups: [...layout.groups, group] };
}

export default function ClarityReview({
  session,
  items,
  reviewed,
  action,
  suggestions,
  es,
  reveal,
  close,
  back,
}: Review) {
  const t = (a: string, b: string) => (es ? b : a);
  const link = action === "connections",
    group = action === "themes" || action === "organize",
    outline = action === "outline";
  const [target] = useState(() => (link ? new BoardSession(session.scope, true) : session));
  const { layout, status, remote, undo } = useSyncExternalStore(target.subscribe, target.snapshot);
  useEffect(() => {
    if (link) return target.connect();
  }, [target, link]);
  const [rows, set] = useState<Row[]>(() => suggestions.map((row, key) => ({ ...row, key })));
  const [preview, show] = useState(false),
    [error, report] = useState("");
  const [created, setCreated] = useState(false);
  const [applied, record] = useState<number[]>([]);
  const plan = rows.filter((row) => row.accepted);
  const writing = link || group;
  const ready = status === "ready" && session.state.status === "ready";
  const stale = reviewed.some(
    (i) =>
      items.get(i.id)?.revision !== i.revision ||
      !session.state.layout.places[i.id] ||
      (link && remote && remote.items.find((r) => r.id === i.id)?.revision !== i.revision),
  );
  const patch = (row: Row, data: Partial<Row>) =>
    set((list) => list.map((i) => (i.key === row.key ? { ...i, ...data } : i)));
  function accept(row: Row) {
    if (stale || !ready || !row.title.trim() || !row.question.trim()) return;
    report("");
    if (link) {
      const [source, targetId] = row.cards;
      if (layout.links?.some((c) => c.source === source && c.target === targetId)) return;
      target.commit({
        ...layout,
        links: [...(layout.links || []), { source, target: targetId, label: row.title.trim() }],
      });
    } else if (group) {
      const next = grouped(layout, row);
      if (!next) {
        report(
          t(
            "Make room on the canvas before adding a group.",
            "Haz espacio en el lienzo antes de añadir un grupo.",
          ),
        );
        return;
      }
      target.commit(next);
      reveal(row.cards);
    }
    if (writing) record([...applied, row.key]);
    patch(row, { accepted: true, editing: false });
  }
  function undoLast() {
    if (!ready || !undo) return;
    const row = rows.find((r) => r.key === applied.at(-1));
    if (!row) return;
    target.undo();
    if (group) reveal(row.cards);
    patch(row, { accepted: false });
    record(applied.slice(0, -1));
  }
  function reorder(i: number, delta: number) {
    const next = [...rows];
    next.splice(i + delta, 0, ...next.splice(i, 1));
    set(next);
  }
  function download() {
    const body = plan
      .map((r) => [r.title, r.question, ...r.cards.map((id) => items.get(id)!.body)].join("\n"))
      .join("\n\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], { type: "text/plain;charset=utf-8" }));
    a.download = "UnoWord-Clarity.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  if (preview && !stale)
    return (
      <StoryOutline
        owner={session.scope.expected_user_id}
        chapters={plan.map((row) => ({ name: row.title.trim(), cards: row.cards }))}
        items={items}
        es={es}
        close={() => show(false)}
        created={() => setCreated(true)}
      />
    );
  return (
    <Popup title={t("Review suggestions", "Revisar sugerencias")} close={close}>
      <div className="cl cl-review">
        <p>
          {link
            ? t(
                "Add individual arrows to this board’s Mind Map. Existing links stay intact.",
                "Añade flechas al mapa mental del tablero. Los enlaces anteriores se conservan.",
              )
            : group
              ? t(
                  "Each group moves the listed cards out of their current groups into a new area on the right of your canvas.",
                  "Cada grupo mueve las tarjetas indicadas desde sus grupos actuales a una zona nueva a la derecha del lienzo.",
                )
              : outline
                ? t(
                    "Accept the sections you want, then review your outline before creating a new document.",
                    "Acepta las secciones que quieras y revisa el esquema antes de crear un documento.",
                  )
                : t(
                    "Keep questions for this review. Download them with their thought previews before closing.",
                    "Guarda preguntas para esta revisión. Descárgalas con sus ideas antes de cerrar.",
                  )}
        </p>
        {stale && (
          <p role="alert">
            {t(
              "The thoughts changed. Review your selection again.",
              "Las ideas cambiaron. Revisa la selección de nuevo.",
            )}
          </p>
        )}
        {rows.map((r, i) => {
          const exists =
            link && layout.links?.some((c) => c.source === r.cards[0] && c.target === r.cards[1]);
          const disabled = !ready || stale || !r.title.trim() || !r.question.trim() || exists;
          return (
            <article key={r.key} data-accepted={!!r.accepted}>
              {r.dismissed ? (
                <div className="cl-row">
                  <small>
                    {t("Dismissed", "Descartada")} · {r.title}
                  </small>
                  <button onClick={() => patch(r, { dismissed: false })}>{t("Restore", "Restaurar")}</button>
                </div>
              ) : (
                <>
                  <div className="cl-row">
                    <h3>
                      {outline ? i + 1 + ". " : ""}
                      {r.title}
                    </h3>
                    {outline && (
                      <div>
                        <button
                          disabled={!i}
                          aria-label={t("Move up", "Subir")}
                          onClick={() => reorder(i, -1)}
                        >
                          <ArrowUp />
                        </button>
                        <button
                          disabled={i === rows.length - 1}
                          aria-label={t("Move down", "Bajar")}
                          onClick={() => reorder(i, 1)}
                        >
                          <ArrowDown />
                        </button>
                      </div>
                    )}
                  </div>
                  {r.editing ? (
                    <>
                      <ThoughtField
                        search
                        maxLength={80}
                        label={t("Suggestion title", "Título")}
                        value={r.title}
                        change={(title) => patch(r, { title })}
                      />
                      {!writing && (
                        <ThoughtField
                          search
                          maxLength={320}
                          label={t("Question", "Pregunta")}
                          value={r.question}
                          change={(question) => patch(r, { question })}
                        />
                      )}
                      {link && (
                        <button onClick={() => patch(r, { cards: [...r.cards].reverse() })}>
                          {t("Reverse direction", "Invertir dirección")}
                        </button>
                      )}
                      {group && (
                        <div className="cl-list">
                          {reviewed.map((c) => (
                            <label key={c.id}>
                              <input
                                type="checkbox"
                                checked={r.cards.includes(c.id)}
                                disabled={r.cards.length === 1 && r.cards.includes(c.id)}
                                onChange={() =>
                                  patch(r, {
                                    cards: r.cards.includes(c.id)
                                      ? r.cards.filter((id) => id !== c.id)
                                      : [...r.cards, c.id],
                                  })
                                }
                              />
                              {c.body.slice(0, 100)}
                            </label>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <p>{r.question}</p>
                  )}
                  <details open={link || rows.length === 1}>
                    <summary>
                      {t("Related thoughts", "Ideas relacionadas")} · {r.cards.length}
                    </summary>
                    {r.cards.map((id, index) => (
                      <blockquote key={id}>
                        {link && index === 1 ? "→ " : ""}
                        {reviewed.find((c) => c.id === id)?.body}
                      </blockquote>
                    ))}
                  </details>
                  <div className="cl-actions">
                    {r.accepted ? (
                      <>
                        <strong>
                          <Check />
                          {writing ? t("Applied", "Aplicada") : t("Accepted", "Aceptada")}
                        </strong>
                        {!writing && (
                          <button onClick={() => patch(r, { accepted: false })}>
                            {t("Undo", "Deshacer")}
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <button className="ic-primary" disabled={disabled} onClick={() => accept(r)}>
                          {exists
                            ? t("Already linked", "Ya enlazada")
                            : link
                              ? t("Add connection", "Añadir conexión")
                              : group
                                ? t("Create group", "Crear grupo")
                                : t("Accept", "Aceptar")}
                        </button>
                        <button onClick={() => patch(r, { editing: !r.editing })}>
                          {r.editing ? t("Review", "Revisar") : t("Edit", "Editar")}
                        </button>
                        <button onClick={() => patch(r, { dismissed: true })}>
                          {t("Dismiss", "Descartar")}
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </article>
          );
        })}
        {error && <p role="alert">{error}</p>}
        <div className="cl-row cl-bottom">
          <button disabled={writing && !ready && status === "saving"} onClick={back}>
            {t("New request", "Nueva solicitud")}
          </button>
          {writing && (
            <span role="status">
              {status === "ready"
                ? applied.length
                  ? t("Saved", "Guardado")
                  : ""
                : status === "loading"
                  ? t("Opening…", "Abriendo…")
                  : status === "saving"
                    ? t("Saving…", "Guardando…")
                    : t("Changes pending. Check the board.", "Cambios pendientes. Revisa el tablero.")}
            </span>
          )}
          {writing && !!applied.length && (
            <button disabled={!ready || !undo} onClick={undoLast}>
              <Undo2 />
              {t("Undo last change", "Deshacer el último cambio")}
            </button>
          )}
          {!writing && (
            <button
              className="ic-primary"
              disabled={created || !plan.length || stale}
              onClick={outline ? () => show(true) : download}
            >
              {created
                ? t("Document created", "Documento creado")
                : outline
                  ? t("Preview outline", "Vista previa")
                  : t("Download questions", "Descargar preguntas")}{" "}
              · {plan.length}
            </button>
          )}
        </div>
        {link && ["offline", "failed", "unavailable", "conflict"].includes(status) && (
          <div role="alert">
            {status === "conflict" ? (
              t(
                "The map changed elsewhere. Open Mind Map to review and reload.",
                "El mapa cambió. Abre el mapa mental para revisar y recargar.",
              )
            ) : (
              <button onClick={() => void (target.queue.length ? target.flush() : target.refresh())}>
                {t("Retry", "Reintentar")}
              </button>
            )}
          </div>
        )}
      </div>
    </Popup>
  );
}
