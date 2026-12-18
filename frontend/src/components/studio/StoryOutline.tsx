import { useState, useRef } from "react";
import type { Card, Chapter } from "@/lib/idea-storyboard";
import { apiPut, apiPost } from "@/lib/api";
import { recoveryPath } from "@/lib/domain-recovery";
import ThoughtField from "./ThoughtField";
import { Popup } from "./IdeaCanvas";
import { useQuery } from "@tanstack/react-query";

type Part = { name: string; thoughts: string[] };
function content(parts: Part[]) {
  return {
    type: "doc",
    content: parts.flatMap((p) => [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: p.name }] },
      ...p.thoughts.map((thought) => ({
        type: "paragraph",
        content: thought
          .split(/\r?\n/)
          .flatMap((line, i) => [
            ...(i ? [{ type: "hardBreak" }] : []),
            ...(line ? [{ type: "text", text: line }] : []),
          ]),
      })),
    ]),
  };
}

export default function StoryOutline({
  owner,
  chapters,
  items,
  es,
  close,
  created,
}: {
  owner: string;
  chapters: Pick<Chapter, "name" | "cards">[];
  items: ReadonlyMap<string, Pick<Card, "id" | "body" | "long">>;
  es: boolean;
  close: () => void;
  created: () => void;
}) {
  const t = (a: string, b: string) => (es ? b : a);
  const [title, setTitle] = useState(t("My outline", "Mi esquema"));
  const [state, set] = useState<"preview" | "saving" | "failed" | "done">("preview");
  const [id] = useState(() => crypto.randomUUID()),
    [mutation] = useState(() => crypto.randomUUID());
  const lock = useRef(false);
  const query = useQuery({
    queryKey: ["outline", owner, id],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const parts: Part[] = [];
      for (const chapter of chapters) {
        const thoughts: string[] = [];
        for (const key of chapter.cards) {
          const item = items.get(key)!;
          if (!item.long) thoughts.push(item.body);
          else {
            const full = await apiPost<{ user_id: string; id: string; body: string }>(
              "/workspace/ideas/read/" + key,
              { expected_user_id: owner },
            );
            if (full.user_id !== owner || full.id !== key) throw Error();
            thoughts.push(full.body);
          }
        }
        parts.push({ name: chapter.name, thoughts });
      }
      return parts;
    },
  });
  const parts = query.data;
  const tooLarge =
    parts &&
    (parts.flatMap((p) => [p.name, ...p.thoughts]).join("\n").length > 200000 ||
      new Blob([JSON.stringify(content(parts))]).size > 1000000);
  async function create() {
    if (lock.current || !parts || !title.trim() || tooLarge) return;
    lock.current = true;
    set("saving");
    try {
      const doc = await apiPut<{ id: string; user_id: string; mutation_id: string }>(
        "/workspace/documents/" + id,
        {
          expected_user_id: owner,
          revision: 0,
          mutation_id: mutation,
          title: title.trim(),
          content: content(parts),
          ai_allowed: false,
        },
      );
      if (doc.id !== id || doc.user_id !== owner || doc.mutation_id !== mutation) throw Error();
      set("done");
      created();
    } catch {
      set("failed");
    } finally {
      lock.current = false;
    }
  }
  return (
    <Popup
      title={t("Preview outline", "Vista previa")}
      close={() => {
        if (!lock.current) close();
      }}
    >
      {state === "done" ? (
        <>
          <p role="status">
            {t("Your outline is saved as a new document.", "Tu esquema se guardó como un documento nuevo.")}
          </p>
          <a target="_blank" rel="noopener" href={recoveryPath("/editor?document=" + id)}>
            {t("Open outline in a new tab", "Abrir en otra pestaña")}
          </a>
        </>
      ) : (
        <>
          {state === "preview" ? (
            <ThoughtField
              search
              label={t("Outline title", "Título del esquema")}
              value={title}
              change={setTitle}
            />
          ) : (
            <strong>{title}</strong>
          )}
          {parts ? (
            <div className="sb-preview">
              {parts.map((p, i) => (
                <section key={i}>
                  <h3>{p.name}</h3>
                  {p.thoughts.map((body, k) => (
                    <p key={k}>{body}</p>
                  ))}
                </section>
              ))}
            </div>
          ) : query.isError ? (
            <button onClick={() => void query.refetch()}>{t("Retry preview", "Reintentar")}</button>
          ) : (
            <p role="status">…</p>
          )}
          <small>
            {t(
              "Creates a new document with these headings and your original thoughts. Existing drafts and cards stay intact.",
              "Crea un documento nuevo con estos títulos y tus ideas. Conserva tus borradores y tarjetas.",
            )}
          </small>
          {tooLarge && (
            <p role="alert">{t("Select fewer cards for one document.", "Selecciona menos tarjetas.")}</p>
          )}
          {state === "failed" && (
            <p role="alert">
              {t(
                "Save unconfirmed. Retry here with the same document ID.",
                "Sin confirmar. Reintenta aquí con el mismo identificador.",
              )}
            </p>
          )}
          <button
            className="ic-primary"
            disabled={!parts || !title.trim() || state === "saving" || tooLarge}
            onClick={create}
          >
            {state === "saving"
              ? t("Saving…", "Guardando…")
              : state === "failed"
                ? t("Retry", "Reintentar")
                : t("Create new document", "Crear documento nuevo")}
          </button>
        </>
      )}
    </Popup>
  );
}
