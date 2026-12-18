import { useEffect, useRef, useState } from "react";
import { Layers, SlidersHorizontal } from "lucide-react";
import { apiPost } from "@/lib/api";
import { notify, useCatalog, type BoardChoice, type Filters } from "@/lib/idea-studio";
import { StudioButton } from "./StudioPrimitives";
import ThoughtField from "./ThoughtField";

export type Translate = (en: string, es: string) => string;
type Batch = { mode: string; destination: string; draft: string; cards: { id: string; body: string }[] };
export function BrainDump({
  owner,
  draft,
  draftKey,
  destination,
  active,
  canCapture,
  change,
  setDestination,
  open,
  toggle,
  t,
  complete,
}: {
  owner: string;
  draft: string;
  draftKey: string;
  destination: string;
  active: BoardChoice[];
  canCapture: boolean;
  change: (s: string) => void;
  setDestination: (s: string) => void;
  open: boolean;
  toggle: (b: boolean) => void;
  t: Translate;
  complete: (s: string) => void;
}) {
  const key = draftKey + ":batch";
  const [plan, setPlan] = useState<Batch | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key) || "null");
    } catch {
      return null;
    }
  });
  const [mode, setMode] = useState(plan?.mode || "one");
  const [preview, setPreview] = useState(!!plan);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    if (plan) toggle(true);
  }, [plan, toggle]);
  const text = plan?.draft ?? draft,
    target = plan?.destination ?? destination;
  const parts =
    mode === "one"
      ? [text]
      : text
          .split(mode === "paragraphs" ? /\n(?:[ \t]*\n)+/ : /^[ \t]*---[ \t]*$(?:\n)?/m)
          .filter((x) => x.trim());
  const valid = !!text.trim() && parts.length > 0 && parts.length <= 50 && canCapture;
  function reset() {
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* session storage optional */
    }
    setPlan(null);
    setError("");
    setPreview(false);
  }
  async function save() {
    if (lock.current || (!valid && !plan)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const batch = plan || {
      draft,
      mode,
      destination,
      cards: parts.map((body) => ({ id: crypto.randomUUID(), body })),
    };
    setPlan(batch);
    try {
      sessionStorage.setItem(key, JSON.stringify(batch));
    } catch {
      /* retain in view */
    }
    try {
      const r = await apiPost<{ user_id: string; count: number }>("/workspace/ideas/batch", {
        expected_user_id: owner,
        project_id: target || null,
        cards: batch.cards,
      });
      if (r.user_id !== owner || r.count !== batch.cards.length) throw Error();
      reset();
      notify(owner);
      complete(target);
    } catch {
      setError(
        t(
          "Save unconfirmed. Retry this batch when connected.",
          "Guardado sin confirmar. Vuelve a intentarlo con conexión.",
        ),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (!open)
    return (
      <StudioButton className="rich-toggle" variant="ghost" onClick={() => toggle(true)}>
        <Layers size={16} />
        {t("Brain Dump", "Lluvia de ideas")}
      </StudioButton>
    );
  return (
    <div className="rich-stack rich-dump">
      <div className="rich-row">
        <h3>{t("Brain Dump", "Lluvia de ideas")}</h3>
        <StudioButton
          variant="ghost"
          disabled={busy}
          onClick={() => {
            if (
              plan &&
              !confirm(
                t(
                  "This batch may already be saved. Stop retrying and keep your draft?",
                  "Es posible que ya se haya guardado. ¿Conservar el borrador sin reintentar?",
                ),
              )
            )
              return;
            reset();
            toggle(false);
          }}
        >
          {t("Single thought", "Una idea")}
        </StudioButton>
      </div>
      <ThoughtField
        rows={7}
        label={t("Brain Dump text", "Texto de las ideas")}
        value={text}
        disabled={!!plan}
        change={(s) => {
          change(s);
          setPreview(false);
        }}
        autoFocus
      />
      <div className="rich-row">
        <select
          aria-label={t("Card boundaries", "Separación")}
          disabled={!!plan}
          value={mode}
          onChange={(e) => {
            setMode(e.target.value);
            setPreview(false);
          }}
        >
          <option value="one">{t("Keep as one idea", "Conservar como una idea")}</option>
          <option value="paragraphs">{t("Split at blank lines", "Separar por líneas vacías")}</option>
          <option value="manual">
            {t("Split at a line containing ---", "Separar por una línea con ---")}
          </option>
        </select>
        <select
          aria-label={t("Save to", "Guardar en")}
          value={target}
          disabled={!!plan}
          onChange={(e) => {
            setDestination(e.target.value);
            setPreview(false);
          }}
        >
          <option value="">{t("Inbox", "Bandeja")}</option>
          {active.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      {parts.length > 50 && (
        <p role="alert">{t("Use up to 50 cards at a time.", "Hasta 50 tarjetas a la vez.")}</p>
      )}
      {preview && (
        <ol aria-label={t("Card preview", "Vista previa")}>
          {parts.map((body, i) => (
            <li key={i}>{body}</li>
          ))}
        </ol>
      )}
      {error && <p role="alert">{error}</p>}
      <StudioButton
        disabled={busy || (!valid && !plan)}
        onClick={() => (preview ? void save() : setPreview(true))}
      >
        {busy
          ? t("Saving…", "Guardando…")
          : plan
            ? t("Retry batch", "Reintentar")
            : preview
              ? t("Confirm capture", "Confirmar captura") + " · " + parts.length
              : t("Preview cards", "Vista previa")}
      </StudioButton>
    </div>
  );
}

export function AdvancedFilters({
  owner,
  t,
  boards,
  value,
  change,
}: {
  owner: string;
  t: Translate;
  boards: BoardChoice[];
  value: Filters;
  change: (f: Filters) => void;
}) {
  const [open, show] = useState(false);
  const catalog = useCatalog(owner, open);
  const [date, edit] = useState("");
  useEffect(() => {
    if (!Object.keys(value).length) edit("");
  }, [value]);
  const valid = /^(undated|[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?)?$/.test(date);
  function set(k: keyof Filters, v: string | boolean) {
    change({ ...value, [k]: v || undefined });
  }
  function select(k: "board" | "document" | "color" | "kind", title: string, choices: BoardChoice[]) {
    return (
      <select aria-label={title} value={value[k] || ""} onChange={(e) => set(k, e.target.value)}>
        <option value="">{title}</option>
        {choices.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    );
  }
  const count = Object.values(value).filter(Boolean).length;
  return (
    <details className="rich-filter" onToggle={(e) => show(e.currentTarget.open)}>
      <summary>
        <SlidersHorizontal size={16} />
        {t("More filters", "Más filtros")}
        {count ? " · " + count : ""}
      </summary>
      {open && (
        <div>
          <ThoughtField
            search
            label={t("Category", "Categoría")}
            value={value.category || ""}
            maxLength={80}
            change={(s) => set("category", s)}
          />
          <ThoughtField
            search
            label={t("Tag", "Etiqueta")}
            value={value.tag || ""}
            maxLength={100}
            change={(s) => set("tag", s)}
          />
          {select(
            "kind",
            t("Attachment type", "Tipo de adjunto"),
            Object.entries({
              image: t("Images", "Imágenes"),
              audio: t("Audio", "Audio"),
              pdf: "PDF",
              link: t("Web links", "Enlaces"),
              source: t("Library sources", "Fuentes"),
              document: t("Document references", "Documentos enlazados"),
            }).map(([id, name]) => ({ id, name })),
          )}
          {select("board", t("Named board", "Tablero"), boards)}
          {select(
            "color",
            t("Canvas color", "Color del lienzo"),
            ["cream", "blue", "sage", "lavender", "rose", "amber", "gray"].map((id, i) => ({
              id,
              name: t(id, ["crema", "azul", "salvia", "lavanda", "rosa", "ámbar", "gris"][i]),
            })),
          )}
          {select(
            "document",
            t("Associated manuscript", "Manuscrito asociado"),
            (catalog.data || [])
              .filter((r) => r.resource_kind === "document")
              .map((r) => ({ id: r.id, name: r.title })),
          )}
          <ThoughtField
            search
            label={t("Event · YYYY, YYYY-MM or YYYY-MM-DD", "Evento · AAAA, AAAA-MM o AAAA-MM-DD")}
            maxLength={10}
            value={date === "undated" ? "" : date}
            change={(s) => {
              edit(s);
              set("date", /^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$/.test(s) ? s : "");
            }}
          />
          <label>
            <input
              type="checkbox"
              checked={date === "undated"}
              onChange={(e) => {
                const v = e.target.checked ? "undated" : "";
                edit(v);
                set("date", v);
              }}
            />
            {t("Undated", "Sin fecha")}
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!value.pinned}
              onChange={(e) => set("pinned", e.target.checked)}
            />
            {t("Pinned only", "Solo fijadas")}
          </label>
          {!valid && (
            <small>{t("Enter a year, month or full date.", "Escribe un año, mes o fecha completa.")}</small>
          )}
          <StudioButton
            variant="ghost"
            onClick={() => {
              change({});
              edit("");
            }}
          >
            {t("Clear filters", "Quitar filtros")}
          </StudioButton>
        </div>
      )}
    </details>
  );
}
