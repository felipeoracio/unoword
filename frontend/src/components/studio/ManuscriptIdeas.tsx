import { useQuery } from "@tanstack/react-query";
import { apiPost } from "@/lib/api";
import { Pin, BookOpen } from "lucide-react";

type Note = { id: string; body: string; pinned: boolean; linked: boolean };
export default function ManuscriptIdeas({
  owner,
  documentId,
  es,
}: {
  owner: string;
  documentId?: string;
  es: boolean;
}) {
  const query = useQuery({
    queryKey: ["manuscript-ideas", owner, documentId],
    queryFn: async () => {
      const data = await apiPost<{ user_id: string; items: Note[] }>("/workspace/ideas/manuscript", {
        expected_user_id: owner,
        document_id: documentId || null,
      });
      if (data.user_id !== owner) throw Error("account_changed");
      return data.items;
    },
    gcTime: 0,
    retry: false,
  });
  if (query.isError)
    return (
      <button type="button" onClick={() => void query.refetch()}>
        {es ? "Reintentar cargar ideas vinculadas" : "Retry loading linked ideas"}
      </button>
    );
  if (!query.data?.length) return null;
  return (
    <section className="ms-ideas" aria-label={es ? "Ideas del manuscrito" : "Manuscript ideas"}>
      {(["linked", "pinned"] as const).map((mode) => {
        const list = query.data.filter((n) => n[mode]);
        if (!list.length) return null;
        return (
          <details key={mode} open={mode === "linked" || !query.data.some((n) => n.linked)}>
            <summary>
              {mode === "linked" ? <BookOpen size={15} /> : <Pin size={15} />}
              {mode === "linked"
                ? es
                  ? "Este documento"
                  : "This document"
                : es
                  ? "Fijadas"
                  : "Pinned ideas"}{" "}
              · {list.length}
            </summary>
            <div>
              {list.map((n) => (
                <p key={n.id}>{n.body}</p>
              ))}
            </div>
          </details>
        );
      })}
    </section>
  );
}
