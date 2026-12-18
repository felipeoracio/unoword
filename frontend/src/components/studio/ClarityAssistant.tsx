import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Compass, Layers, Link2, ListTree, ScanSearch, Shapes, Sparkles } from "lucide-react";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import type { BoardSession, Item } from "@/lib/idea-canvas";
import type { ContextScope, Resource } from "@/lib/use-project-workspace";
import { Popup } from "./IdeaCanvas";
import ClarityReview from "./ClarityReview";
import ThoughtField from "./ThoughtField";
import "@/styles/idea-clarity.css";

const modes = [
  ["connections", Link2, "Find connections", "Buscar conexiones"],
  ["themes", Shapes, "Discover themes", "Descubrir temas"],
  ["organize", Layers, "Suggest organization", "Sugerir grupos"],
  ["deeper", Compass, "Explore deeper", "Profundizar"],
  ["gaps", ScanSearch, "Identify gaps", "Identificar vacíos"],
  ["outline", ListTree, "Suggest an outline", "Sugerir un esquema"],
] as const;
export type Mode = (typeof modes)[number][0];
export type Proposal = { title: string; question: string; cards: string[] };
export type Props = {
  session: BoardSession;
  items: Map<string, Item>;
  selected: string[];
  es: boolean;
  close: () => void;
  reveal: (ids: string[]) => void;
};
const toggle = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

export default function ClarityAssistant(props: Props) {
  const { es, session, selected, items, close } = props,
    t = (a: string, b: string) => (es ? b : a);
  const { scope, state } = session;
  const owner = scope.expected_user_id;
  const cards = Array.from(items.values()).filter((i) => state.layout.places[i.id]);
  const [action, setAction] = useState<Mode>(
    cards.length === 1 || selected.length === 1 ? "deeper" : "connections",
  );
  const [ids, choose] = useState(() =>
    selected.length > 24 ? [] : cards.length === 1 ? [cards[0].id] : selected,
  );
  const [term, filter] = useState("");
  const [limit, setLimit] = useState(60);
  const matches = cards.filter((i) => !term || i.body.toLowerCase().includes(term.toLowerCase()));
  const visible = new Set([...ids, ...matches.slice(0, limit).map((c) => c.id)]);
  const [structure, setStructure] = useState("thematic"),
    [custom, setCustom] = useState("");
  const [context, setContext] = useState<ContextScope>("none");
  const [resources, setResources] = useState<string[]>([]);
  const [result, setResult] = useState<{ items: Proposal[]; reviewed: Item[] }>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false),
    last = useRef<{ key: string; id: string } | null>(null);
  const query = useQueryClient();
  const catalog = useQuery({
    queryKey: ["clarity-resources", owner],
    enabled: context === "selected_resources",
    gcTime: 0,
    retry: false,
    queryFn: () => apiGet<Resource[]>("/workspace/projects/resources?expected_user_id=" + owner),
  });
  const options =
    catalog.data?.filter(
      (r) =>
        r.allowed &&
        (r.resource_kind === "source" || (r.resource_kind === "document" && r.state === "active")),
    ) || [];
  const key = (r: Resource) => r.resource_kind + ":" + r.id;
  const picks = options
    .filter((r) => resources.includes(key(r)))
    .map((r) => ({ id: r.id, kind: r.resource_kind }));
  const single = action === "deeper";
  const min = single || action === "gaps" || action === "outline" ? 1 : 2;
  const max = single ? 1 : 24;
  const valid =
    state.status === "ready" &&
    ids.length >= min &&
    ids.length <= max &&
    ids.every((id) => items.has(id) && state.layout.places[id]) &&
    (context !== "selected_resources" || (picks.length > 0 && picks.length === resources.length)) &&
    (action !== "outline" || structure !== "custom" || !!custom.trim());
  async function ask() {
    if (!valid || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const reviewed = ids.map((id) => items.get(id)!);
    const body = {
      ...scope,
      action,
      language: es ? "es" : "en",
      cards: reviewed.map(({ id, revision }) => ({ id, revision })),
      context_scope: context,
      selected_resources: context === "selected_resources" ? picks : [],
      ...(action === "outline" ? { structure, custom: structure === "custom" ? custom.trim() : "" } : {}),
    };
    const signature = JSON.stringify(body);
    const request_id = last.current?.key === signature ? last.current.id : crypto.randomUUID();
    last.current = { key: signature, id: request_id };
    try {
      const answer = await apiPost<{ request_id: string; items: Proposal[] }>("/workspace/ideas/clarity", {
        ...body,
        request_id,
      });
      if (
        answer.request_id !== request_id ||
        !answer.items?.length ||
        answer.items.some((row) => !row.cards.length || row.cards.some((id) => !ids.includes(id)))
      )
        throw Error();
      last.current = null;
      setResult({ items: answer.items, reviewed });
      void query.invalidateQueries({ queryKey: ["ai-usage", owner] });
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      setError(
        status === 429
          ? t(
              "You’ve reached your AI allowance. You can keep organizing manually.",
              "Has alcanzado tu límite de IA. Puedes seguir organizando manualmente.",
            )
          : status === 403
            ? t("Clarity Assistant requires active Pro access.", "Necesitas acceso Pro activo.")
            : status === 409
              ? t(
                  "The board changed or this request is still processing. Review your selection before retrying.",
                  "El tablero cambió o la solicitud sigue en curso. Revisa la selección.",
                )
              : status === 422 || status === 404
                ? t(
                    "Check your selection and Library permissions.",
                    "Revisa la selección y los permisos de la biblioteca.",
                  )
                : t(
                    "Couldn’t get guidance. Try again or keep working on your board.",
                    "No se pudo obtener orientación. Vuelve a intentarlo o sigue con tu tablero.",
                  ),
      );
      if (status === 409) {
        if (e instanceof ApiError && (e.body as { detail?: string } | null)?.detail !== "ai_request_pending")
          last.current = null;
        void session.refresh();
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const title = t("Clarity Assistant", "Asistente de claridad");
  if (result)
    return (
      <ClarityReview
        {...props}
        action={action}
        suggestions={result.items}
        reviewed={result.reviewed}
        back={() => {
          setContext("none");
          setResources([]);
          setResult(undefined);
        }}
      />
    );
  return (
    <Popup
      title={title}
      close={() => {
        if (
          !lock.current ||
          confirm(
            t(
              "A request is in progress and may use one credit. Close without viewing the result?",
              "Hay una solicitud en curso que puede usar un crédito. ¿Cerrar sin ver el resultado?",
            ),
          )
        )
          close();
      }}
    >
      <div className="cl">
        <p>
          {t(
            "Discover what your thoughts might be telling you.",
            "Descubre lo que tus ideas podrían decirte.",
          )}
        </p>
        <fieldset disabled={busy}>
          <div className="cl-modes">
            {modes.map(([id, Icon, en, spanish]) => (
              <button
                key={id}
                aria-pressed={action === id}
                onClick={() => {
                  setAction(id);
                  setError("");
                }}
              >
                <Icon />
                {t(en, spanish)}
              </button>
            ))}
          </div>
          {action === "outline" && (
            <>
              <label>
                {t("Structure", "Estructura")}
                <select value={structure} onChange={(e) => setStructure(e.target.value)}>
                  {Object.entries({
                    thematic: t("Thematic", "Temática"),
                    chronological: t("Chronological", "Cronológica"),
                    nonlinear: t("Nonlinear", "No lineal"),
                    character: t("Character-focused", "Por personaje"),
                    transformation: t("Transformation", "Transformación"),
                    custom: t("Custom", "Personalizada"),
                  }).map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              {structure === "custom" && (
                <ThoughtField
                  search
                  label={t("Outline structure", "Tipo de esquema")}
                  maxLength={100}
                  value={custom}
                  change={setCustom}
                />
              )}
            </>
          )}
          <div className="cl-row">
            <strong>
              {t("Thoughts", "Ideas")} · {ids.length}
            </strong>
            {!single && cards.length <= 24 && (
              <button onClick={() => choose(cards.map((i) => i.id))}>
                {t("Select board", "Todo el tablero")}
              </button>
            )}
            {!!ids.length && <button onClick={() => choose([])}>{t("Clear", "Quitar")}</button>}
          </div>
          {cards.length > 6 && (
            <ThoughtField
              search
              label={t("Search board", "Buscar en el tablero")}
              value={term}
              change={filter}
            />
          )}
          <div className="cl-list">
            {cards
              .filter((i) => visible.has(i.id))
              .map((i) => (
                <label key={i.id}>
                  <input
                    type="checkbox"
                    checked={ids.includes(i.id)}
                    disabled={!single && ids.length >= max && !ids.includes(i.id)}
                    onChange={() => choose(single && !ids.includes(i.id) ? [i.id] : toggle(ids, i.id))}
                  />
                  <span>
                    {Array.from(i.body).slice(0, 500).join("")}
                    {i.long || Array.from(i.body).length > 500 ? "…" : ""}
                  </span>
                </label>
              ))}
            {matches.length > limit && (
              <button onClick={() => setLimit(limit + 60)}>{t("Show more", "Ver más")}</button>
            )}
          </div>
          <small>
            {single ? t("Choose one thought.", "Elige una idea.") : t("Choose", "Elige") + " " + min + "–24."}{" "}
            {t(
              "Only the first 500 characters of each selected thought are shared.",
              "Solo se comparten los primeros 500 caracteres de cada idea seleccionada.",
            )}
          </small>
          <label>
            {t("Additional AI context", "Contexto adicional")}
            <select
              value={context}
              onChange={(e) => {
                setContext(e.target.value as ContextScope);
                setResources([]);
              }}
            >
              <option value="none">{t("None · thoughts only", "Ninguno · solo ideas")}</option>
              {scope.project_id && (
                <option value="current_project">
                  {t("Current project", "Proyecto actual")} ·{" "}
                  {state.remote?.projects.find((p) => p.id === scope.project_id)?.name}
                </option>
              )}
              <option value="selected_resources">{t("Selected resources", "Recursos seleccionados")}</option>
              <option value="profile_only">{t("Writing profile", "Perfil de escritura")}</option>
              <option value="all_projects">
                {t("All authorized projects", "Todos los proyectos autorizados")}
              </option>
            </select>
          </label>
          {context === "selected_resources" && (
            <div className="cl-list">
              {!options.length && (
                <p>
                  {catalog.isLoading
                    ? t("Loading…", "Cargando…")
                    : t("No available resources.", "No hay recursos disponibles.")}
                </p>
              )}
              {options.map((r) => (
                <label key={key(r)}>
                  <input
                    type="checkbox"
                    checked={resources.includes(key(r))}
                    disabled={resources.length >= 5 && !resources.includes(key(r))}
                    onChange={() => setResources(toggle(resources, key(r)))}
                  />
                  {r.title}
                </label>
              ))}
            </div>
          )}
          {context !== "none" && (
            <small>
              {context === "profile_only"
                ? t(
                    "Goal, style, audience, primary topics and topics to avoid.",
                    "Objetivo, estilo, audiencia, temas principales y temas que evitar.",
                  )
                : context === "selected_resources"
                  ? t(
                      "Titles and excerpts from up to five checked sources or permitted documents.",
                      "Títulos y extractos de hasta cinco recursos o documentos seleccionados.",
                    )
                  : (context === "current_project"
                      ? t("Project name and description. ", "Nombre y descripción del proyecto. ")
                      : "") +
                    t(
                      "Titles and excerpts from up to five sources and five documents allowed in this scope.",
                      "Títulos y extractos de hasta cinco fuentes y cinco documentos permitidos en este ámbito.",
                    )}
            </small>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="cl-row">
          <small>
            {t(
              "Uses 1 Writing Guidance request. You review every change.",
              "Usa 1 solicitud de orientación. Tú revisas cada cambio.",
            )}
          </small>
          <button className="ic-primary" disabled={busy || !valid} onClick={ask}>
            <Sparkles />
            {busy ? t("Exploring…", "Explorando…") : t("Get suggestions", "Ver sugerencias")}
          </button>
        </div>
      </div>
    </Popup>
  );
}
