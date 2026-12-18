import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Paperclip, Mic, NotebookPen } from "lucide-react";
import { apiGet, apiPut, apiPost, ApiError, refreshSession } from "@/lib/api";
import { notify, useCatalog } from "@/lib/idea-studio";
import { StudioButton } from "./StudioPrimitives";
import ThoughtField from "./ThoughtField";
import { type Translate } from "./ThoughtCapture";
import VoiceCapture from "./VoiceCapture";

const root = "/workspace/ideas";
const empty = { title: "", category: "", tags: "", location: "", people: "", notes: "" };
type Fields = typeof empty;
type Draft = { data: Fields; revision: number; mutation_id: string };
type Info = Fields & { revision: number; mutation_id: string; user_id: string; idea_id: string };
type Asset = {
  id: string;
  kind: "source" | "document" | "image" | "pdf" | "audio" | "link";
  name: string;
  url: string | null;
  hidden: boolean;
  document_id?: string;
  source_id?: string;
};
type Extras = { id: string; user_id: string; assets: Asset[]; details: Info | null };
type Props = { owner: string; idea: string; t: Translate; es: boolean };
const labels: Record<keyof Fields, [string, string, number]> = {
  title: ["Idea title", "Título de la idea", 150],
  category: ["Category", "Categoría", 80],
  tags: ["Tags, separated by commas", "Etiquetas separadas por comas", 500],
  location: ["Location", "Lugar", 200],
  people: ["Related people", "Personas", 300],
  notes: ["Notes", "Notas", 5000],
};
function values(info: Info | null): Fields {
  if (!info) return empty;
  return Object.fromEntries(Object.keys(empty).map((k) => [k, info[k as keyof Fields]])) as Fields;
}
function safeUrl(raw: string | null) {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (["http:", "https:"].includes(u.protocol) && !u.username && !u.password) return u.href;
  } catch {
    /* no unsafe href */
  }
  return null;
}
async function privateFile(url: string, body: FormData) {
  const send = () => fetch("/api" + url, { method: "POST", body, cache: "no-store" });
  let r = await send();
  if (r.status === 401 && (await refreshSession())) r = await send();
  if (!r.ok) throw new ApiError(r.status, null);
  return r;
}
function Preview({ asset, owner, idea, t }: Props & { asset: Asset }) {
  const [value, set] = useState(""),
    [error, fail] = useState(false),
    [busy, load] = useState(false);
  const [filename, setFilename] = useState("");
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const ref = asset.document_id || asset.source_id;
  useEffect(
    () => () => {
      if (!ref && value) URL.revokeObjectURL(value);
    },
    [value, ref],
  );
  async function open() {
    if (value) {
      set("");
      return;
    }
    load(true);
    fail(false);
    try {
      if (ref) {
        const r = await apiGet<{ id: string; text: string }>(
          "/workspace/projects/resources/" + asset.kind + "/" + ref + "/preview",
        );
        if (r.id !== ref) throw Error();
        set(r.text || t("No preview available.", "Sin vista previa."));
      } else {
        const data = new FormData();
        data.append("expected_user_id", owner);
        const r = await privateFile(root + "/files/" + idea + "/" + asset.id + "/download", data);
        const file = await r.blob();
        if (!/^(image\/(jpeg|webp|png)|audio\/(webm|mp4|wav|ogg)|application\/pdf)$/.test(file.type))
          throw Error();
        if (alive.current) {
          // Use the server-detected format, even if the original extension was misleading.
          const suffix = file.type.split("/")[1];
          const stem = asset.name.replace(/[\\/\u202a-\u202e\u2066-\u2069]/g, "_").replace(/\.[^.]*$/, "");
          setFilename((stem || "UnoWord") + "." + suffix);
          set(URL.createObjectURL(file));
        }
      }
    } catch {
      fail(true);
    } finally {
      load(false);
    }
  }
  const href = safeUrl(asset.url);
  if (asset.kind === "link")
    return href ? (
      <a href={href} rel="noopener noreferrer" target="_blank">
        {href}
      </a>
    ) : null;
  return (
    <>
      <StudioButton variant="ghost" disabled={busy} onClick={open}>
        {value ? t("Close preview", "Cerrar vista") : t("Open", "Abrir")}
      </StudioButton>
      {error && <small role="alert">{t("Unavailable. Try again.", "No disponible. Reintenta.")}</small>}
      {value &&
        (ref ? (
          <p>{value}</p>
        ) : (
          <div className="rich-stack">
            {asset.kind === "image" ? (
              <img src={value} alt={asset.name} />
            ) : asset.kind === "audio" ? (
              <audio controls src={value} />
            ) : null}
            <a href={value} download={filename}>
              {t("Download", "Descargar")}
            </a>
          </div>
        ))}
    </>
  );
}

export default function ThoughtExtras(props: Props) {
  const { owner, idea, t } = props;
  const [open, set] = useState(false);
  const query = useQuery({
    queryKey: ["idea-extras", owner, idea],
    enabled: open,
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const r = await apiPost<Extras>(root + "/extras/" + idea, { expected_user_id: owner });
      if (r.user_id !== owner || r.id !== idea) throw Error();
      return r;
    },
  });
  return (
    <details className="rich-extras" onToggle={(e) => set(e.currentTarget.open)}>
      <summary>
        <NotebookPen size={16} />
        {t("Details & attachments", "Detalles y adjuntos")}
      </summary>
      {query.data ? (
        <EditExtras expanded={open} {...props} initial={query.data} refresh={() => void query.refetch()} />
      ) : query.isError ? (
        <StudioButton onClick={() => void query.refetch()}>{t("Retry", "Reintentar")}</StudioButton>
      ) : (
        <p>…</p>
      )}
    </details>
  );
}
function EditExtras(props: Props & { expanded: boolean; initial: Extras; refresh: () => void }) {
  const { initial, owner, idea, t, es, refresh } = props;
  const key = "uno-idea-details:" + owner + ":" + idea;
  const [draft, put] = useState<Draft | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key) || "null");
    } catch {
      return null;
    }
  });
  const [confirmed, confirmSave] = useState(initial.details);
  const base = (initial.details?.revision || 0) > (confirmed?.revision || 0) ? initial.details : confirmed;
  const fields = draft?.data || values(base);
  const [writing, saveState] = useState<"idle" | "saving" | "failed" | "conflict">("idle");
  const latest = useRef(draft);
  const [volatile, warn] = useState(false);
  const store = useCallback(
    (next: Draft | null) => {
      latest.current = next;
      put(next);
      try {
        if (next) sessionStorage.setItem(key, JSON.stringify(next));
        else sessionStorage.removeItem(key);
        warn(false);
      } catch {
        warn(true);
      }
    },
    [key],
  );
  function change(k: keyof Fields, value: string) {
    store({
      data: { ...fields, [k]: value },
      revision: draft?.revision ?? base?.revision ?? 0,
      mutation_id: crypto.randomUUID(),
    });
  }
  // Finish the pending write even when Done closes the card. Never clear a
  // newer draft created by re-opening it while an acknowledgement is in flight.
  const sending = useRef(false);
  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    saveState("saving");
    try {
      while (latest.current) {
        const pending = latest.current;
        const r = await apiPut<Info>(root + "/details/" + idea, {
          expected_user_id: owner,
          ...pending.data,
          revision: pending.revision,
          mutation_id: pending.mutation_id,
        });
        if (r.user_id !== owner || r.idea_id !== idea || r.mutation_id !== pending.mutation_id) throw Error();
        notify(owner);
        confirmSave(r);
        const next = latest.current;
        try {
          const saved = sessionStorage.getItem(key);
          if (saved && JSON.parse(saved).mutation_id !== next?.mutation_id) {
            saveState("conflict");
            return;
          }
        } catch {
          /* The in-memory draft is still available. */
        }
        if (next?.mutation_id === pending.mutation_id) store(null);
        else if (next) store({ ...next, revision: r.revision });
      }
      saveState("idle");
    } catch (e) {
      saveState(e instanceof ApiError && e.status === 409 ? "conflict" : "failed");
    } finally {
      sending.current = false;
    }
  }, [idea, owner, store, key]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(timer.current);
    if (draft && writing === "idle") timer.current = setTimeout(() => void flush(), 600);
  }, [draft, writing, flush]);
  const [tab, select] = useState(""),
    [url, setUrl] = useState(""),
    [resource, choose] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ file: File; id: string }>();
  const [busy, setBusy] = useState(false),
    [error, report] = useState("");
  const lock = useRef(false),
    retry = useRef({ key: "", id: "" });
  const catalog = useCatalog(owner, tab === "library");
  const options = (catalog.data || []).filter(
    (r) =>
      ["source", "document"].includes(r.resource_kind) &&
      !initial.assets.some((a) => a.source_id === r.id || a.document_id === r.id),
  );
  async function attach(payload: Record<string, unknown>, assetId?: string, f?: File) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    report("");
    const signature = JSON.stringify(payload);
    const id = assetId || (signature === retry.current.key ? retry.current.id : crypto.randomUUID());
    retry.current = { key: signature, id };
    try {
      let result: { user_id: string; id: string };
      if (f) {
        if (f.size > 3145728) throw new ApiError(413, null);
        const data = new FormData();
        data.append("file", f);
        data.append("expected_user_id", owner);
        result = await (await privateFile(root + "/files/" + idea + "/" + id, data)).json();
      } else
        result = await apiPut(root + "/assets/" + idea + "/" + id, { expected_user_id: owner, ...payload });
      if (result.id !== id || result.user_id !== owner) throw Error();
      retry.current = { key: "", id: "" };
      setFile(undefined);
      if (fileInput.current) fileInput.current.value = "";
      setUrl("");
      choose("");
      refresh();
      notify(owner);
      return true;
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      report(
        status === 413
          ? t("Choose a file under 3 MiB.", "Elige un archivo de menos de 3 MiB.")
          : status === 422
            ? t("Check the file, link or Library selection.", "Comprueba el archivo, enlace o recurso.")
            : t("Save unconfirmed. Retry when connected.", "Sin confirmar. Reintenta con conexión."),
      );
      return false;
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <div className="rich-stack">
      <div className="rich-fields">
        {Object.entries(labels).map(([k, [en, spanish, max]]) => (
          <ThoughtField
            key={k}
            showLabel
            label={t(en, spanish)}
            value={fields[k as keyof Fields]}
            change={(v) => change(k as keyof Fields, v)}
            maxLength={max}
            search={k !== "notes"}
          />
        ))}
      </div>
      <small role="status">
        {volatile
          ? t("Keep this view open until saved.", "Mantén esta vista abierta hasta guardar.")
          : writing === "conflict"
            ? t(
                "Details changed elsewhere. Your local version is shown.",
                "Los detalles cambiaron. Se muestra tu versión local.",
              )
            : writing === "failed"
              ? t("Details pending.", "Detalles pendientes.")
              : draft
                ? t("Saving details…", "Guardando detalles…")
                : base
                  ? t("Details saved", "Detalles guardados")
                  : t("Optional fields", "Campos opcionales")}
      </small>
      {writing === "failed" && (
        <StudioButton onClick={() => saveState("idle")}>{t("Retry", "Reintentar")}</StudioButton>
      )}
      {writing === "conflict" && (
        <StudioButton
          onClick={() => {
            if (
              confirm(t("Discard local details and reload?", "¿Descartar los detalles locales y recargar?"))
            ) {
              store(null);
              saveState("idle");
              refresh();
            }
          }}
        >
          {t("Reload details", "Recargar detalles")}
        </StudioButton>
      )}
      <strong>{t("Attachments", "Adjuntos")}</strong>
      <small>
        {t(
          "Private to this card. Adding a reference does not change AI permissions.",
          "Privados. Añadir una referencia no cambia los permisos de IA.",
        )}
      </small>
      {initial.assets.map((asset) => (
        <div key={asset.id} className="rich-item">
          <strong>{asset.kind === "link" ? t("Website", "Sitio web") : asset.name}</strong>
          {!asset.hidden && <Preview {...props} asset={asset} />}
          <StudioButton
            variant="ghost"
            disabled={busy}
            onClick={() => void attach({ kind: "visibility", hidden: !asset.hidden }, asset.id)}
          >
            {asset.hidden
              ? t("Restore attachment", "Restaurar adjunto")
              : t("Hide attachment", "Ocultar adjunto")}
          </StudioButton>
        </div>
      ))}
      <div className="rich-row">
        {Object.entries({
          file: t("File", "Archivo"),
          link: t("Web link", "Enlace"),
          library: t("Library", "Biblioteca"),
          audio: t("Voice", "Voz"),
        }).map(([key, name]) => (
          <StudioButton
            variant="outline"
            key={key}
            disabled={busy}
            aria-pressed={tab === key}
            onClick={() => {
              select(tab === key ? "" : key);
              setFile(undefined);
              report("");
            }}
          >
            {key === "file" ? <Paperclip size={15} /> : key === "audio" ? <Mic size={15} /> : null}
            {name}
          </StudioButton>
        ))}
      </div>
      {tab === "link" && (
        <>
          <ThoughtField
            search
            label="https://"
            disabled={busy}
            maxLength={2048}
            value={url}
            change={setUrl}
          />
          <StudioButton
            disabled={busy || !safeUrl(url)}
            onClick={() => void attach({ kind: "link", url: safeUrl(url) })}
          >
            {t("Attach link", "Adjuntar enlace")}
          </StudioButton>
        </>
      )}
      {tab === "library" && (
        <>
          <select
            aria-label={t("Library reference", "Referencia")}
            disabled={busy}
            value={resource}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">{t("Select a document or source", "Elige un documento o recurso")}</option>
            {options.map((r) => (
              <option key={r.id} value={r.resource_kind + ":" + r.id}>
                {r.title}
              </option>
            ))}
          </select>
          <StudioButton
            disabled={busy || !resource}
            onClick={() => {
              const [kind, ref] = resource.split(":");
              void attach({ kind, ref });
            }}
          >
            {t("Attach reference", "Adjuntar referencia")}
          </StudioButton>
        </>
      )}
      {tab === "file" && (
        <>
          <small>JPEG · PNG · WebP · PDF · WebM · M4A · Ogg Opus · WAV · 3 MiB</small>
          <input
            type="file"
            ref={fileInput}
            disabled={busy}
            aria-label={t("Choose file", "Elegir archivo")}
            accept="image/jpeg,image/png,image/webp,application/pdf,audio/webm,audio/mp4,audio/ogg,audio/wav"
            onChange={(e) => {
              const f = e.target.files?.[0];
              setFile(f ? { file: f, id: crypto.randomUUID() } : undefined);
            }}
          />
          {file && (
            <StudioButton disabled={busy} onClick={() => void attach({}, file.id, file.file)}>
              {t("Attach file", "Adjuntar archivo")}
            </StudioButton>
          )}
        </>
      )}
      {tab === "audio" && props.expanded && (
        <VoiceCapture
          owner={owner}
          idea={idea}
          t={t}
          es={es}
          busy={busy}
          upload={(f, id) => attach({}, id, f)}
          append={(text) => {
            const next = [fields.notes, text].filter(Boolean).join("\n");
            if (next.length <= 5000) change("notes", next);
            else
              report(t("Notes would exceed 5,000 characters.", "Las notas superarían los 5000 caracteres."));
          }}
        />
      )}
      {busy && <small role="status">{t("Saving attachment…", "Guardando adjunto…")}</small>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
