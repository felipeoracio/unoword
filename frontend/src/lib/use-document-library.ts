import { useEffect, useMemo, useState } from "react";
import { documentSubtitle } from "./document-subtitle";
import { fetchDocumentIndex, type Draft } from "./writing";

type Order = "edited" | "created" | "title";
const preference = (owner: string) => "uno-document-order:" + owner;
function readOrder(owner?: string): Order {
  try {
    const saved = owner && localStorage.getItem(preference(owner));
    if (saved === "created" || saved === "title") return saved;
  } catch { /* Preference storage is optional. */ }
  return "edited";
}

export function useDocumentLibrary(documents: Draft[], owner: string | undefined,
  online: boolean, desktop: boolean, language: string) {
  const [order, setOrder] = useState<Order>(() => readOrder(owner));
  const [filter, setFilter] = useState("active");
  const [completion, setCompletion] = useState("all");
  const [search, setSearch] = useState("");
  const [foldersOpen, setFoldersOpen] = useState(true);
  const [remote, setRemote] = useState<{owner: string; query: string; ids: Set<string> | null}>();
  const query = search.trim();
  function reset(scope = "active") {
    setFilter(scope);
    setSearch("");
    setCompletion("all");
  }
  useEffect(() => {
    setOrder(readOrder(owner));
    reset();
    setFoldersOpen(true);
  }, [owner]);
  function sort(value: Order) {
    setOrder(value);
    try { if (owner) localStorage.setItem(preference(owner), value); }
    catch { /* Keep this session's order. */ }
  }
  useEffect(() => {
    setRemote(undefined);
    if (!query || !online || !owner) return;
    let cancelled = false;
    const timeout = setTimeout(async () => {
      try {
        const found = await fetchDocumentIndex(query);
        if (!cancelled) setRemote({owner, query, ids: new Set(found.map(d => d.id))});
      } catch {
        if (!cancelled) setRemote({owner, query, ids: null});
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timeout); };
  }, [query, online, owner]);

  const matches = online && remote && remote.owner === owner && remote.query === query ? remote.ids : undefined;
  const collator = useMemo(() => new Intl.Collator(language, {numeric: true, sensitivity: "base"}), [language]);
  const {filtered, counts} = useMemo(() => {
    const counts = new Map<string, number>();
    const increment = (name: string) => counts.set(name, (counts.get(name) || 0) + 1);
    const needle = query.toLocaleLowerCase(language);
    const filtered = documents.filter(d => {
      const favorite = d.favorite && d.status === "active";
      const folder = d.status === "active" && d.folder_id ? "folder:" + d.folder_id : null;
      increment(d.status);
      if (favorite) increment("favorites");
      if (folder) increment(folder);
      if (!(d.status === filter || (filter === "favorites" && favorite) || filter === folder)) return false;
      if (completion !== "all" && (d.completion_status || "draft") !== completion) return false;
      if (!needle || (!d.dirty && matches?.has(d.id))) return true;
      return [d.title, documentSubtitle(d.content), d.plain_text].some(value =>
        value?.toLocaleLowerCase(language).includes(needle));
    });
    const by = desktop ? order : "edited";
    filtered.sort((a, b) => {
      if (by === "title") return collator.compare(a.title, b.title);
      if (by === "created") return b.created_at.localeCompare(a.created_at);
      return b.updated_at.localeCompare(a.updated_at);
    });
    return {filtered, counts};
  }, [documents, filter, completion, matches, query, language, desktop, order, collator]);
  return {filter, setFilter, completion, setCompletion, search, setSearch, query, order, sort, reset,
    foldersOpen, setFoldersOpen, filtered, counts,
    searching: !!query && online && matches === undefined,
    partial: !!query && (!online || matches === null)};
}
