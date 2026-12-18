import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Archive, ArchiveRestore, Feather, PenLine, Plus } from "lucide-react";
import { useThoughts, type Thought, type Filters, type ProjectChoice } from "@/lib/idea-studio";
import { StudioButton } from "./StudioPrimitives";
import ThoughtField from "./ThoughtField";
import "@/styles/idea-studio.css";
import "@/styles/idea-rich.css";
import { BrainDump, AdvancedFilters } from "./ThoughtCapture";
const ThoughtExtras = lazy(() => import("./ThoughtExtras"));

type Translate = (en: string, es: string) => string;
type Edit = { key: string; value: Thought };
type Props = {
  editItem?: Thought;
  finish?: () => void;
  owner: string;
  language: string;
  initialProject?: string;
  panel?: boolean;
  shortcut?: string;
  setShortcut?: (value: string) => void;
};

function Card({
  item,
  projects,
  t,
  edit,
  archive,
  busy,
}: {
  item: Thought;
  projects: ProjectChoice[];
  t: Translate;
  edit: () => void;
  archive: () => void;
  busy: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const long = item.body.length > 180 || item.body.split("\n").length > 4;
  return (
    <article className="uw-thought-card" data-idea={item.id}>
      <div className="uw-thought-tags">
        {item.category && <span>{item.category}</span>}
        {!!item.attachments && (
          <span>
            {t("Attachments", "Adjuntos")} · {item.attachments}
          </span>
        )}
        {item.archived_at && <strong>{t("Archived", "Archivado")}</strong>}
        {!item.project_ids.length && <span>{t("Inbox", "Bandeja")}</span>}
        {projects
          .filter((p) => item.project_ids.includes(p.id))
          .map((p) => (
            <span key={p.id}>
              {p.name}
              {p.status === "archived" && t(" (archived)", " (archivado)")}
            </span>
          ))}
      </div>
      {item.title && <h3>{item.title}</h3>}
      {item.tags && <small>{item.tags}</small>}
      <p>
        {long && !expanded ? item.body.split("\n").slice(0, 4).join("\n").slice(0, 180) + "…" : item.body}
      </p>
      {long && (
        <StudioButton variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? t("Show less", "Ver menos") : t("Read more", "Leer más")}
        </StudioButton>
      )}
      <footer>
        <StudioButton variant="ghost" disabled={busy} onClick={edit}>
          <PenLine size={15} />
          {t("Edit", "Editar")}
        </StudioButton>
        <StudioButton variant="ghost" disabled={busy} onClick={archive}>
          {item.archived_at ? (
            <>
              <ArchiveRestore size={15} />
              {t("Restore", "Restaurar")}
            </>
          ) : (
            <>
              <Archive size={15} />
              {t("Archive", "Archivar")}
            </>
          )}
        </StudioButton>
      </footer>
    </article>
  );
}

export default function IdeaStudio({
  owner,
  language,
  initialProject,
  panel,
  shortcut,
  setShortcut,
  editItem,
  finish,
}: Props) {
  const t: Translate = (en, es) => (language === "es" ? es : en);
  const [filter, setFilter] = useState(initialProject || "all");
  const [destination, setDestination] = useState(() => {
    const fallback = initialProject || "";
    try {
      return (
        sessionStorage.getItem(
          "uno-thought-draft:" + owner + ":" + (panel ? "quick" : initialProject || "inbox") + ":target",
        ) ?? fallback
      );
    } catch {
      return fallback;
    }
  });
  const [filters, setFilters] = useState<Filters>({});
  const [applied, apply] = useState<Filters>({});
  const [bulk, setBulk] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => apply(filters), 300);
    return () => clearTimeout(timer);
  }, [filters]);
  const [search, setSearch] = useState(""),
    [term, setTerm] = useState("");
  const [editing, setEditing] = useState<Edit | null>(() =>
    editItem ? { key: crypto.randomUUID(), value: editItem } : null,
  );
  const [submitted, setSubmitted] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const top = useRef<HTMLElement>(null);
  const draftKey = "uno-thought-draft:" + owner + ":" + (panel ? "quick" : initialProject || "inbox");
  const [draft, setDraft] = useState(() => {
    try {
      return sessionStorage.getItem(draftKey) || "";
    } catch {
      return "";
    }
  });
  useEffect(() => {
    try {
      if (draft) sessionStorage.setItem(draftKey + ":target", destination);
      else sessionStorage.removeItem(draftKey + ":target");
    } catch {
      /* Unsent draft stays in this view. */
    }
  }, [draftKey, draft, destination]);
  function changeDraft(value: string) {
    setDraft(value);
    setSubmitted(false);
    try {
      if (value) sessionStorage.setItem(draftKey, value);
      else sessionStorage.removeItem(draftKey);
    } catch {
      /* Keep unsent text in the current field. */
    }
  }
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const { query, box, pending } = useThoughts(owner, filter, term, applied);
  const [choices, setChoices] = useState<ProjectChoice[]>([]);
  const loaded = query.data?.pages[0]?.projects;
  useEffect(() => {
    if (loaded) setChoices(loaded);
  }, [loaded]);
  const projects = loaded || choices;
  const rows = query.data?.pages.flatMap((page) => page.items.slice(0, 30)) || [];
  const active = projects.filter((p) => p.status !== "archived");
  const canCapture = !destination || active.some((p) => p.id === destination);
  const statuses = {
    pending: t("Pending", "Pendiente"),
    saving: t("Saving…", "Guardando…"),
    offline: t("Offline · pending sync", "Sin conexión · pendiente"),
    failed: t("Save failed. Retry when connected.", "Error al guardar. Vuelve a intentarlo."),
    conflict: t(
      "This thought changed elsewhere. Your version is below.",
      "Cambió en otro dispositivo. Tu versión está abajo.",
    ),
    storage: t(
      "Local storage unavailable. Keep this page open.",
      "Sin almacenamiento local. Mantén esta página abierta.",
    ),
  };
  function capture() {
    if (!draft.trim() || !canCapture) return;
    box.queue({
      id: crypto.randomUUID(),
      user_id: owner,
      body: draft,
      revision: 0,
      project_ids: destination ? [destination] : [],
      archived_at: null,
      updated_at: "",
      mutation_id: "",
    });
    changeDraft("");
    setFilters({});
    setSubmitted(true);
    setFilter(destination || (filter === "inbox" ? "inbox" : "all"));
    setSearch("");
    setTerm("");
    input.current?.focus({ preventScroll: true });
  }
  function update(value: Thought) {
    if (!editing) return;
    setEditing({ ...editing, value });
    if (value.body.trim()) box.queue(value, editing.key, 750);
    setSubmitted(!!value.body.trim());
  }
  function finishEdit() {
    if (!editing) return;
    box.finish(editing.key);
    setEditing(null);
    finish?.();
  }
  useEffect(
    () => () => {
      if (editing?.key) box.finish(editing.key);
    },
    [box, editing?.key],
  );

  return (
    <section
      className={"uw-thoughts" + (panel ? " is-panel" : "")}
      aria-label={t("My thoughts", "Mis pensamientos")}
      ref={top}
    >
      {editing ? (
        <section className="uw-thought-compose">
          <h2>{t("Edit thought", "Editar pensamiento")}</h2>
          <ThoughtField
            label={t("Thought", "Pensamiento")}
            autoFocus
            value={editing.value.body}
            change={(body) => update({ ...editing.value, body })}
          />
          <fieldset>
            <legend>
              {t("Projects · leave unchecked for Inbox", "Proyectos · deja en blanco para la bandeja")}
            </legend>
            {projects
              .filter((p) => p.status !== "archived" || editing.value.project_ids.includes(p.id))
              .map((p) => {
                const ids = editing.value.project_ids;
                return (
                  <label key={p.id}>
                    <input
                      type="checkbox"
                      checked={ids.includes(p.id)}
                      onChange={(e) =>
                        update({
                          ...editing.value,
                          project_ids: e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id),
                        })
                      }
                    />
                    {p.name}
                    {p.status === "archived" && t(" (archived)", " (archivado)")}
                  </label>
                );
              })}
          </fieldset>
          <Suspense fallback={null}>
            <ThoughtExtras
              key={editing.value.id}
              idea={editing.value.id}
              owner={owner}
              t={t}
              es={language === "es"}
            />
          </Suspense>
          {!editing.value.body.trim() && (
            <p role="alert">
              {t(
                "Enter a thought. Empty text won’t replace your last version.",
                "Escribe algo. El texto vacío no sustituirá la última versión.",
              )}
            </p>
          )}
          <div className="uw-thought-actions">
            <small>{t("Changes save automatically.", "Los cambios se guardan automáticamente.")}</small>
            <StudioButton disabled={!editing.value.body.trim()} onClick={finishEdit}>
              {t("Done", "Listo")}
            </StudioButton>
          </div>
        </section>
      ) : (
        <section className="uw-thought-compose">
          <h2>
            <Feather size={22} aria-hidden="true" />
            {t("What’s on your mind?", "¿En qué estás pensando?")}
          </h2>
          <p>
            {t(
              "A memory, a question, a feeling, or a passing thought. Capture it before it disappears.",
              "Un recuerdo, una pregunta, una emoción o una idea fugaz. Guárdala antes de que desaparezca.",
            )}
          </p>
          {!panel && (
            <BrainDump
              owner={owner}
              draft={draft}
              draftKey={draftKey}
              destination={destination}
              active={active}
              canCapture={canCapture}
              change={changeDraft}
              setDestination={setDestination}
              open={bulk}
              toggle={setBulk}
              t={t}
              complete={(target) => {
                changeDraft("");
                setFilter(target || "inbox");
                setSearch("");
                setTerm("");
                setFilters({});
                setBulk(false);
                setSubmitted(true);
                requestAnimationFrame(() => input.current?.focus());
              }}
            />
          )}
          {!bulk && (
            <>
              <ThoughtField
                label={t("New thought", "Nuevo pensamiento")}
                input={input}
                value={draft}
                change={changeDraft}
                submit={capture}
                autoFocus={panel}
              />
              <div className="uw-thought-actions">
                <label>
                  {t("Save to", "Guardar en")}
                  <select
                    aria-label={t("Save to", "Guardar en")}
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                  >
                    <option value="">{t("Inbox", "Bandeja")}</option>
                    {!canCapture && (
                      <option value={destination} disabled>
                        {t("Check project", "Revisar proyecto")}
                      </option>
                    )}
                    {active.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <StudioButton onClick={capture} disabled={!draft.trim() || !canCapture}>
                  <Plus size={17} />
                  {t("Capture Thought", "Guardar pensamiento")}
                </StudioButton>
              </div>
            </>
          )}
        </section>
      )}
      {setShortcut && (
        <details className="uw-thought-shortcut">
          <summary>{t("Quick capture shortcut", "Atajo de captura rápida")}</summary>
          <select
            aria-label={t("Capture shortcut", "Atajo de captura")}
            value={shortcut}
            onChange={(event) => setShortcut(event.target.value)}
          >
            <option value="">{t("Off", "Desactivado")}</option>
            {["KeyI", "KeyM"].map((code) => (
              <option key={code} value={code}>
                Ctrl + Alt + Shift + {code.slice(-1)}
              </option>
            ))}
          </select>
        </details>
      )}
      <div role="status" aria-live="polite" className="uw-thought-status">
        {box.storageError && <p>{statuses.storage}</p>}
        {submitted && !pending.length && !box.storageError && <span>{t("Saved", "Guardado")}</span>}
        {pending.map(({ item, status }) => (
          <div key={item.key}>
            <strong>{statuses[status]}</strong>
            {status !== "pending" && status !== "saving" && (
              <>
                <p>{item.body}</p>
                {status !== "conflict" && (
                  <StudioButton variant="outline" onClick={() => void box.flush(item.key)}>
                    {t("Retry", "Reintentar")}
                  </StudioButton>
                )}
                {(status === "conflict" || status === "failed") && (
                  <>
                    <StudioButton
                      disabled={!!draft}
                      variant="outline"
                      onClick={() => {
                        changeDraft(item.body);
                        setDestination("");
                        setEditing(null);
                        top.current?.scrollIntoView({ block: "nearest" });
                      }}
                    >
                      {t("Copy to capture field", "Copiar al campo de captura")}
                    </StudioButton>
                    <StudioButton
                      variant="ghost"
                      onClick={() => {
                        if (confirm(t("Discard this local version?", "¿Descartar esta versión local?"))) {
                          if (editing?.key === item.key) setEditing(null);
                          setSubmitted(false);
                          void box.discard(item);
                        }
                      }}
                    >
                      {t("Discard local version", "Descartar versión local")}
                    </StudioButton>
                  </>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      {!editItem && (
        <>
          <div className="uw-thought-filters">
            <select
              aria-label={t("Filter thoughts", "Filtrar pensamientos")}
              value={filter}
              onChange={(e) => {
                const next = e.target.value;
                setFilter(next);
                setFilters((f) => ({ ...f, board: undefined }));
                if (!draft) setDestination(active.some((p) => p.id === next) ? next : "");
              }}
            >
              <option value="all">{t("All thoughts", "Todos los pensamientos")}</option>
              <option value="inbox">{t("Inbox", "Bandeja")}</option>
              <option value="archive">{t("Archive", "Archivo")}</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.status === "archived" && t(" (archived)", " (archivado)")}
                </option>
              ))}
            </select>
            <ThoughtField
              search
              label={t("Search thoughts or projects", "Buscar pensamientos o proyectos")}
              value={search}
              change={setSearch}
            />
          </div>
          <AdvancedFilters
            owner={owner}
            t={t}
            boards={query.data?.pages[0]?.boards || []}
            value={filters}
            change={setFilters}
          />
          {query.isError || query.isPaused ? (
            <p role="alert">
              {t("Couldn’t refresh your thoughts.", "No se pudieron actualizar tus pensamientos.")}
              <StudioButton variant="ghost" onClick={() => void query.refetch()}>
                {t("Retry", "Reintentar")}
              </StudioButton>
            </p>
          ) : query.isPending ? (
            <p role="status">{t("Opening thoughts…", "Abriendo pensamientos…")}</p>
          ) : (
            !rows.length && (
              <p className="uw-thought-empty">
                {term
                  ? t("No matching thoughts.", "No se encontraron pensamientos.")
                  : filter === "archive"
                    ? t("No archived thoughts.", "No hay pensamientos archivados.")
                    : t("Your next thought has a place here.", "Aquí hay espacio para tu próxima idea.")}
              </p>
            )
          )}
          <div className="uw-thought-grid">
            {rows.map((item) => (
              <Card
                key={item.id}
                item={item}
                projects={projects}
                t={t}
                busy={
                  !!editing ||
                  pending.some((entry) => entry.item.id === item.id && entry.status !== "conflict")
                }
                edit={() => {
                  setSubmitted(false);
                  setEditing({ key: crypto.randomUUID(), value: item });
                  top.current?.scrollIntoView({ block: "start" });
                }}
                archive={() => {
                  box.queue({ ...item, archived_at: item.archived_at ? null : new Date().toISOString() });
                  setSubmitted(true);
                }}
              />
            ))}
          </div>
          {query.hasNextPage && (
            <StudioButton
              variant="outline"
              disabled={query.isFetching}
              onClick={() => void query.fetchNextPage()}
            >
              {t("Show more thoughts", "Ver más pensamientos")}
            </StudioButton>
          )}
        </>
      )}
    </section>
  );
}
