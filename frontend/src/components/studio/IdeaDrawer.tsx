import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useThoughtReconnect } from "@/lib/idea-studio";
import { recoveryPath } from "@/lib/domain-recovery";
import ManuscriptIdeas from "./ManuscriptIdeas";
import IdeaStudio from "./IdeaStudio";
import { StudioButton } from "./StudioPrimitives";

const Canvas=lazy(()=>import("./IdeaCanvas"));
type Props = {
  documentId?: string;
  owner: string;
  language: string;
  beforeNavigate?: () => Promise<boolean>;
  bookmark?: () => (() => void) | undefined;
};
export default function IdeaDrawer({ owner, language, beforeNavigate, bookmark, documentId }: Props) {
  useThoughtReconnect(owner);
  const navigate = useNavigate();
  const [canvas,setCanvas]=useState(false);
  const key = "uno-idea-shortcut:" + owner;
  function read() {
    try {
      return localStorage.getItem(key) || "";
    } catch {
      return "";
    }
  }
  const [shortcut, setShortcut] = useState(read);
  const [open, setOpen] = useState(false),
    [blocked, setBlocked] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const restore = useRef<(() => void) | undefined>(undefined);
  const es = language === "es";
  useEffect(
    () => () => {
      restore.current?.();
      restore.current = undefined;
    },
    [],
  );
  useEffect(() => {
    const show = () => {
      if (open || document.querySelector("dialog[open]")) return;
      const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      restore.current =
        bookmark?.() ??
        (() => {
          if (previous?.isConnected) previous.focus({ preventScroll: true });
        });
      setBlocked(false);
      setOpen(true);
    };
    const shortcutKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.metaKey ||
        !(event.ctrlKey && event.altKey && event.shiftKey) ||
        !["KeyI", "KeyM"].includes(shortcut) ||
        event.code !== shortcut ||
        document.querySelector("dialog[open]")
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      show();
    };
    const storage = (event: StorageEvent) => {
      if (event.key === key) setShortcut(event.newValue || "");
    };
    window.addEventListener("uno-capture-thought", show);
    window.addEventListener("keydown", shortcutKey, true);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener("uno-capture-thought", show);
      window.removeEventListener("keydown", shortcutKey, true);
      window.removeEventListener("storage", storage);
    };
  }, [bookmark, open, key, shortcut]);
  useEffect(() => {
    if (!open) return;
    const node = dialog.current!;
    node.showModal();
    node
      .querySelector(".uw-thought-field")
      ?.shadowRoot?.querySelector("textarea")
      ?.focus({ preventScroll: true });
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={dialog}
      className={canvas?"uw-idea-drawer ic-expanded":"uw-idea-drawer"}
      aria-label="Idea Studio"
      onClose={() => {
        setOpen(false);setCanvas(false);
        restore.current?.();
        restore.current = undefined;
      }}
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current.close();
      }}
    >
      {canvas?<Suspense fallback={<p role="status">Idea Studio…</p>}>
        <Canvas owner={owner} language={language} close={()=>setCanvas(false)}/>
      </Suspense>:<div>
        <header>
          <strong>Idea Studio</strong>
          {beforeNavigate&&<StudioButton variant="outline" onClick={()=>setCanvas(true)}>{es?"Lienzo":"Canvas"}</StudioButton>}
          <StudioButton
            size="icon"
            variant="ghost"
            aria-label={es ? "Cerrar ideas" : "Close ideas"}
            onClick={() => dialog.current?.close()}
          >
            <X size={19} />
          </StudioButton>
        </header>
        {beforeNavigate && <ManuscriptIdeas key={documentId} owner={owner} documentId={documentId} es={es}/>}
        <IdeaStudio
          owner={owner}
          language={language}
          panel
          shortcut={shortcut}
          setShortcut={(value) => {
            setShortcut(value);
            try {
              localStorage.setItem(key, value);
            } catch {
              /* available this visit */
            }
          }}
        />
        <StudioButton
          variant="outline"
          onClick={async () => {
            if (beforeNavigate && !(await beforeNavigate())) {
              setBlocked(true);
              return;
            }
            if (dialog.current?.open) navigate(recoveryPath("/ideas?view=studio"));
          }}
        >
          {es ? "Abrir Idea Studio" : "Open Idea Studio"}
          <ArrowUpRight size={16} />
        </StudioButton>
        {blocked && (
          <p role="alert">
            {es
              ? "Tu borrador aún no se ha guardado. Inténtalo de nuevo."
              : "Your draft hasn’t saved yet. Please retry."}
          </p>
        )}
      </div>}
    </dialog>
  );
}
