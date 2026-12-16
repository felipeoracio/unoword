import { useEffect, useRef } from "react";
import type { Editor } from "@tiptap/core";
import type { Draft } from "./writing";

type Place = { mutation: string; size: number; head: number; top: number };

// Keep navigation state in this tab only. No prose, selection ranges or edits.
export function useDraftPosition(editor: Editor | null, draft: Draft | null, desktop: boolean) {
  const scroll = useRef<HTMLDivElement>(null);
  const id = draft && draft.content_loaded !== false ? draft.id : undefined;
  const owner = draft?.user_id;
  const mutation = useRef(draft?.mutation_id);
  const enabled = useRef(desktop);
  const captureEdit = useRef<(() => void) | null>(null);
  // Registered after editor hydration, so autosaves only refresh the identity.
  useEffect(() => {
    enabled.current = desktop;
    mutation.current = draft?.mutation_id;
    if (draft?.dirty) captureEdit.current?.();
  }, [desktop, draft?.mutation_id, draft?.dirty]);

  useEffect(() => {
    const paper = scroll.current;
    if (!id || !owner || !editor || !paper) return;
    const key = `uno-place:${owner}:${id}`;
    if (enabled.current) {
      let place: Place | null = null;
      try { place = JSON.parse(sessionStorage.getItem(key) || "null"); }
      catch { /* Navigation still works without browser storage. */ }
      const size = editor.state.doc.content.size;
      if (place && place.mutation && place.mutation === mutation.current &&
          place.size === size && Number.isInteger(place.head) && place.head >= 0 &&
          place.head <= size && Number.isFinite(place.top)) {
        // A collapsed caret cannot accidentally replace a previously selected range.
        editor.chain().setTextSelection(place.head).setMeta("addToHistory", false).run();
        paper.scrollTop = Math.max(0, place.top);
      } else {
        paper.scrollTop = 0;
      }
    }
    let latest: Place | undefined;
    const remember = () => {
      if (!enabled.current || !mutation.current || editor.isDestroyed) return;
      latest = {mutation: mutation.current, size: editor.state.doc.content.size,
        head: editor.state.selection.head, top: paper.scrollTop};
    };
    const save = () => {
      if (!latest) return;
      try { sessionStorage.setItem(key, JSON.stringify(latest)); }
      catch { /* Position is optional and independent of draft persistence. */ }
    };
    const hide = () => { if (document.hidden) save(); };
    editor.on("selectionUpdate", remember);
    captureEdit.current = remember;
    paper.addEventListener("scroll", remember, {passive:true});
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", save);
    return () => {
      save();
      editor.off("selectionUpdate", remember);
      captureEdit.current = null;
      paper.removeEventListener("scroll", remember);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", save);
    };
  }, [editor, owner, id]);
  return scroll;
}
