import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Feather,
  PenLine,
  RotateCcw,
} from "lucide-react";
import type { Scope } from "@/lib/idea-canvas";
import { useThoughtQueue } from "@/lib/idea-studio";
import {
  useTimeline,
  validDate,
  reversed,
  dateLabel,
  period,
  type Moment,
  type Timing,
  type Zoom,
} from "@/lib/idea-timeline";
import ThoughtField from "./ThoughtField";
import { Popup, EditCard } from "./IdeaCanvas";
import "@/styles/idea-timeline.css";

type Props = {
  scope: Scope;
  language: string;
  back: () => void;
  change: (id: string, project: string | null) => void;
};
type Parts = { year: string; month: string; day: string };
function parts(value: string | null): Parts {
  const [year = "", month = "", day = ""] = (value || "").split("-");
  return { year, month, day };
}
function iso(d: Parts) {
  return d.year + (d.month ? "-" + d.month + (d.day ? "-" + d.day : "") : "");
}
const pad = (n: number) => String(n).padStart(2, "0");

function DateParts({
  label,
  value,
  update,
  es,
}: {
  label: string;
  value: Parts;
  update: (p: Parts) => void;
  es: boolean;
}) {
  const months = useMemo(
    () => new Intl.DateTimeFormat(es ? "es" : "en", { month: "long", timeZone: "UTC" }),
    [es],
  );
  const year = es ? "Año" : "Year",
    month = es ? "Mes" : "Month",
    day = es ? "Día" : "Day";
  return (
    <fieldset className="tl-date">
      <legend>{label}</legend>
      <div>
        <ThoughtField
          search
          numeric
          maxLength={4}
          label={year}
          value={value.year}
          change={(raw) => update({ ...value, year: raw.replace(/[^0-9]/g, "") })}
        />
        <select
          aria-label={month}
          value={value.month}
          onChange={(e) => update({ ...value, month: e.target.value, day: e.target.value ? value.day : "" })}
        >
          <option value="">{month}</option>
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i} value={pad(i + 1)}>
              {months.format(Date.UTC(2020, i, 1))}
            </option>
          ))}
        </select>
        <select
          aria-label={day}
          disabled={!value.month}
          value={value.day}
          onChange={(e) => update({ ...value, day: e.target.value })}
        >
          <option value="">{day}</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option value={pad(i + 1)} key={i}>
              {i + 1}
            </option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}

function EventForm({
  card,
  es,
  close,
  save,
  themes,
}: {
  card: Moment;
  es: boolean;
  close: () => void;
  save: (changes: Timing) => void;
  themes: string[];
}) {
  const t = (a: string, b: string) => (es ? b : a);
  const [mode, setMode] = useState(card.ends_on ? "range" : card.starts_on ? "single" : "undated");
  const [start, setStart] = useState(parts(card.starts_on)),
    [end, setEnd] = useState(parts(card.ends_on));
  const [approx, setApprox] = useState(card.approximate),
    [theme, setTheme] = useState(card.theme);
  const dated = mode !== "undated",
    range = mode === "range";
  const invalid = dated && (!validDate(iso(start)) || (range && !validDate(iso(end))));
  const backwards = !invalid && range && reversed(iso(start), iso(end));
  const next = {
    starts_on: dated ? iso(start) : null,
    ends_on: range ? iso(end) : null,
    approximate: dated && approx,
    theme: theme.trim(),
  };
  return (
    <Popup title={t("Event details", "Detalles del evento")} close={close}>
      <p className="tl-context">{card.body}</p>
      <div className="tl-modes">
        {[
          ["undated", t("Undated", "Sin fecha")],
          ["single", t("One date", "Una fecha")],
          ["range", t("Date range", "Intervalo")],
        ].map(([value, label]) => (
          <button key={value} aria-pressed={value === mode} onClick={() => setMode(value)}>
            {label}
          </button>
        ))}
      </div>
      {dated && (
        <>
          <small>
            {t(
              "Enter a four-digit year. Add a month or day only if you know it.",
              "Escribe el año con cuatro dígitos. Añade mes y día solo si los recuerdas.",
            )}
          </small>
          <DateParts
            es={es}
            label={range ? t("From", "Desde") : t("When", "Cuándo")}
            value={start}
            update={setStart}
          />
          {range && <DateParts es={es} label={t("To", "Hasta")} value={end} update={setEnd} />}
          <label>
            <input type="checkbox" checked={approx} onChange={(e) => setApprox(e.target.checked)} />
            {t("Approximate", "Aproximada")}
          </label>
          <div role="status" className="tl-summary">
            {invalid
              ? t("Enter a valid calendar date.", "Introduce una fecha válida.")
              : backwards
                ? t("The end can’t come before the start.", "El fin no puede ser anterior al inicio.")
                : dateLabel(next, es)}
          </div>
        </>
      )}
      <div>
        <ThoughtField
          search
          maxLength={80}
          label={t("Theme (optional)", "Tema (opcional)")}
          value={theme}
          change={setTheme}
        />
        <div className="tl-hints">
          {themes
            .filter((name) => name.toLowerCase().includes(theme.toLowerCase()) && name !== theme)
            .slice(0, 4)
            .map((name) => (
              <button key={name} onClick={() => setTheme(name)}>
                {name}
              </button>
            ))}
        </div>
      </div>
      <small>
        {t(
          "This updates the thought everywhere it appears. Chapter order and canvas positions stay the same.",
          "Se actualiza la idea en todos los tableros. Se conservan los capítulos y las posiciones.",
        )}
      </small>
      <button className="ic-primary" disabled={invalid || backwards} onClick={() => save(next)}>
        {t("Save details", "Guardar detalles")}
      </button>
    </Popup>
  );
}

const pageSize = 80;
export default function Timeline({ scope, language, back, change }: Props) {
  const { expected_user_id: owner, project_id: project, board_id: board } = scope;
  const es = language === "es",
    t = (a: string, b: string) => (es ? b : a);
  const { data, status, pending, latest, save, discard, volatile, retry, load } = useTimeline(scope);
  const thoughts = useThoughtQueue(owner);
  const [zoom, setZoom] = useState<Zoom>("year"),
    [filter, setFilter] = useState("all"),
    [theme, setTheme] = useState("");
  const [editor, open] = useState<{ type: "date" | "text"; card: Moment }>();
  const [expanded, expand] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const main = useRef<HTMLDivElement>(null);
  const themes = useMemo(
    () =>
      Array.from(new Set(data?.items.map((i) => i.theme).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [data],
  );
  const activeTheme = themes.includes(theme) ? theme : "";
  const groups = useMemo(() => {
    const sections = new Map<string, Moment[]>();
    const term = query.trim().toLowerCase();
    for (const item of data?.items || []) {
      if (activeTheme && item.theme !== activeTheme) continue;
      if (
        (filter === "undated" && item.starts_on) ||
        (filter === "dated" && !item.starts_on) ||
        (filter === "approx" && !item.approximate) ||
        (filter === "range" && !item.ends_on)
      )
        continue;
      if (term && !(item.body + " " + item.theme + " " + dateLabel(item, es)).toLowerCase().includes(term))
        continue;
      const key = period(item, zoom, es);
      const arr = sections.get(key) || [];
      arr.push(item);
      sections.set(key, arr);
    }
    return Array.from(sections);
  }, [data, activeTheme, filter, zoom, es, query]);
  const count = groups.reduce((n, [, rows]) => n + rows.length, 0);
  // Bound DOM work without limiting filtering or period navigation.
  const [requested, setPage] = useState(0);
  const page = Math.min(requested, Math.max(0, Math.ceil(count / pageSize) - 1));
  const offset = page * pageSize;
  let cursor = 0;
  const periods = groups.map(([label, items], n) => {
    const first = cursor;
    cursor += items.length;
    const visible = items.slice(Math.max(0, offset - first), Math.max(0, offset + pageSize - first));
    return { label, visible, first, n };
  });
  function go(next: number, periodIndex?: number) {
    setPage(next);
    requestAnimationFrame(() => {
      if (periodIndex !== undefined) jump(periodIndex);
      else {
        main.current?.scrollTo({ top: 0 });
        main.current?.querySelector<HTMLElement>(".tl-block")?.focus({ preventScroll: true });
      }
    });
  }
  function filterFromStart() {
    setPage(0);
    main.current?.scrollTo({ top: 0 });
  }
  const blocked = status !== "ready" || !!thoughts.pending.length;
  const reset = () => {
    filterFromStart();
    setQuery("");
    setTheme("");
    setFilter("all");
  };
  function jump(n: number) {
    const section = main.current?.querySelector<HTMLElement>('[data-period="' + n + '"]');
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  const message = {
    loading: t("Loading…", "Cargando…"),
    ready: thoughts.pending.length ? t("Thought pending", "Idea pendiente") : t("Saved", "Guardado"),
    saving: t("Saving…", "Guardando…"),
    unavailable: t("Couldn’t load Timeline", "No se pudo cargar"),
    failed: t("Change pending", "Cambio pendiente"),
    conflict: t("Change not saved", "Cambio sin guardar"),
  }[status];
  const pendingCard = data?.items.find((i) => i.id === pending?.idea_id);
  return (
    <section className="idea-canvas idea-timeline" aria-label={t("Timeline", "Cronología")}>
      <div className="tl-top">
        <button onClick={back} aria-label={t("Back to canvas", "Volver al lienzo")}>
          <ArrowLeft />
        </button>
        <h1>{t("Timeline", "Cronología")}</h1>
        <select
          disabled={!!pending}
          aria-label={t("Project", "Proyecto")}
          value={project || ""}
          onChange={(e) => change(e.target.value || owner, e.target.value || null)}
        >
          <option value="">{t("All thoughts", "Todas las ideas")}</option>
          {data?.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          disabled={!!pending}
          aria-label={t("Board", "Tablero")}
          value={board}
          onChange={(e) => change(e.target.value, project)}
        >
          <option value={project || owner}>{t("Main board", "Tablero principal")}</option>
          {data?.boards.map((b) => (
            <option value={b.id} key={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <div role="status" className="tl-status">
          {message}
          {volatile && pending && t(" · Keep open", " · No cierres")}
        </div>
      </div>
      <div className="tl-actions">
        {status === "failed" || status === "conflict" || status === "unavailable" ? (
          <div className="tl-warning">
            {pending && (
              <span>
                {pendingCard?.body.slice(0, 60)} · {dateLabel(pending, es)} {pending.theme}
              </span>
            )}
            {latest && (
              <span>
                {t("Saved version", "Versión guardada")} · {dateLabel(latest, es)} {latest.theme}
              </span>
            )}
            {status !== "conflict" && (
              <button className="ic-primary" onClick={retry}>
                {t("Retry", "Reintentar")}
              </button>
            )}
            {pending && (
              <button
                onClick={() => {
                  if (
                    confirm(
                      t(
                        "Discard the pending date and theme, then reload?",
                        "¿Descartar la fecha y el tema pendientes y recargar?",
                      ),
                    )
                  )
                    void discard();
                }}
              >
                {t("Discard & reload", "Descartar y recargar")}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="tl-modes" role="group" aria-label={t("Group events by", "Agrupar eventos por")}>
              {(["decade", "year", "month"] as const).map((value, i) => (
                <button key={value} aria-pressed={zoom === value} onClick={() => setZoom(value)}>
                  {(es ? ["Décadas", "Años", "Meses"] : ["Decades", "Years", "Months"])[i]}
                </button>
              ))}
            </div>
            <span className="ic-spacer" />
            <select
              aria-label={t("Date filter", "Filtrar por fecha")}
              value={filter}
              onChange={(e) => {
                filterFromStart();
                setFilter(e.target.value);
              }}
            >
              {["all", "dated", "undated", "approx", "range"].map((v, i) => (
                <option key={v} value={v}>
                  {
                    (es
                      ? ["Todas las fechas", "Con fecha", "Sin fecha", "Aproximadas", "Intervalos"]
                      : ["All dates", "Dated", "Undated", "Approximate", "Date ranges"])[i]
                  }
                </option>
              ))}
            </select>
            <select
              aria-label={t("Theme filter", "Filtrar por tema")}
              value={activeTheme}
              onChange={(e) => {
                filterFromStart();
                setTheme(e.target.value);
              }}
            >
              <option value="">{t("All themes", "Todos los temas")}</option>
              {themes.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <ThoughtField
              search
              label={t("Search timeline", "Buscar en la cronología")}
              value={query}
              change={(value) => {
                filterFromStart();
                setQuery(value);
              }}
            />
          </>
        )}
      </div>
      <div className="tl-body">
        <nav aria-label={t("Jump to period", "Ir a un período")}>
          <strong>
            {count} {count === 1 ? t("thought", "idea") : t("thoughts", "ideas")}
          </strong>
          {count > pageSize && (
            <div className="tl-pages">
              <button
                aria-label={t("Previous page", "Página anterior")}
                disabled={!page}
                onClick={() => go(page - 1)}
              >
                <ArrowLeft />
              </button>
              <span aria-live="polite">
                {offset + 1}–{Math.min(count, offset + pageSize)}
              </span>
              <button
                aria-label={t("Next page", "Página siguiente")}
                disabled={offset + pageSize >= count}
                onClick={() => go(page + 1)}
              >
                <ArrowRight />
              </button>
            </div>
          )}
          {groups.map(([label, items], n) => (
            <button key={label} onClick={() => go(Math.floor(periods[n].first / pageSize), n)}>
              {label}
              <small>{items.length}</small>
            </button>
          ))}
        </nav>
        <div className="tl-scroll" ref={main}>
          <div className="tl-stream">
            {periods
              .filter((p) => p.visible.length)
              .map(({ label, visible: items, n }) => (
                <section key={label} className="tl-block" data-period={n} tabIndex={-1} aria-label={label}>
                  <h2>{label}</h2>
                  {items.map((item) => {
                    const full = expanded.includes(item.id);
                    return (
                      <article key={item.id} data-event={item.id} data-undated={!item.starts_on}>
                        <button
                          className="tl-when"
                          disabled={blocked}
                          onClick={() => open({ type: "date", card: item })}
                        >
                          {item.starts_on ? (
                            item.ends_on ? (
                              <CalendarRange />
                            ) : (
                              <CalendarDays />
                            )
                          ) : (
                            <CalendarPlus />
                          )}
                          {item.starts_on ? dateLabel(item, es) : t("Add date", "Añadir fecha")}
                        </button>
                        <div className="tl-paper">
                          <div className="tl-text" data-expanded={full}>
                            {item.body}
                            {item.long ? "…" : ""}
                          </div>
                          <footer>
                            {item.theme && (
                              <button
                                className="tl-tag"
                                onClick={() => {
                                  filterFromStart();
                                  setTheme(activeTheme === item.theme ? "" : item.theme);
                                }}
                                aria-pressed={item.theme === activeTheme}
                              >
                                {item.theme}
                              </button>
                            )}
                            <span className="ic-spacer" />
                            {(item.body.length > 130 || item.body.split("\n").length > 3) && (
                              <button
                                aria-expanded={full}
                                aria-label={full ? t("Collapse", "Contraer") : t("Expand", "Ampliar")}
                                onClick={() =>
                                  expand(
                                    full ? expanded.filter((id) => id !== item.id) : [...expanded, item.id],
                                  )
                                }
                              >
                                {full ? <ChevronUp /> : <ChevronDown />}
                              </button>
                            )}
                            <button disabled={blocked} onClick={() => open({ type: "date", card: item })}>
                              {t("Event details", "Detalles del evento")}
                            </button>
                            <button
                              disabled={blocked}
                              aria-label={t("Edit thought", "Editar idea")}
                              onClick={() => open({ type: "text", card: item })}
                            >
                              <PenLine />
                            </button>
                          </footer>
                        </div>
                      </article>
                    );
                  })}
                </section>
              ))}
            {offset + pageSize < count && (
              <button className="ic-primary" onClick={() => go(page + 1)}>
                {t("Next thoughts", "Más ideas")}
                <ArrowRight />
              </button>
            )}
            {!!data && !count && (
              <div className="tl-empty">
                <Feather />
                <h2>
                  {data.items.length
                    ? t("No matching thoughts", "No hay resultados")
                    : t("Your timeline starts with a thought", "Todo comienza con una idea")}
                </h2>
                {data.items.length ? (
                  <button onClick={reset}>
                    <RotateCcw />
                    {t("Clear filters", "Borrar filtros")}
                  </button>
                ) : (
                  <button className="ic-primary" onClick={back}>
                    {t("Capture on canvas", "Guardar en el lienzo")}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      {editor?.type === "date" && (
        <EventForm
          card={editor.card}
          es={es}
          close={() => open(undefined)}
          themes={themes}
          save={(details) => {
            save(editor.card, details);
            open(undefined);
          }}
        />
      )}
      {editor?.type === "text" && (
        <Popup
          title={t("Edit thought", "Editar idea")}
          close={() => {
            open(undefined);
            void load();
          }}
        >
          <EditCard
            owner={owner}
            id={editor.card.id}
            language={language}
            close={() => {
              open(undefined);
              void load();
            }}
          />
        </Popup>
      )}
    </section>
  );
}
