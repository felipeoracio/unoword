import GuidedWritingSession, { type GuidedGeneration } from "@/components/GuidedWritingSession";
import { validGuidedDirection } from "../../../shared/guided-writing";
import { resetDocumentHistory } from "@/lib/document-history";
import { reconcileSavedDocument } from "@/lib/document-sync";
import DocumentImportReview from "@/components/DocumentImportReview";
import { importTextFile, validateImportedDocument, type ImportPreview } from "@/lib/document-import";
import { exportMarkdown } from "@/lib/portable-markdown";
import EditorWritingTools from "@/components/EditorWritingTools";
import { DocumentSearch } from "@/lib/document-search";
import { DocumentPageBreak, PrintSettings } from "@/lib/document-tools";
import { SessionCredit, sessionCreditWords, type Credit } from "@/lib/session-credit";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { ImageControls, TableControls } from "@/components/EditorMediaControls";
import { DocumentTable, DocumentTableRow, DocumentTableCell, DocumentTableHeader, TableLimits } from "@/lib/document-table";
import EditorFormatting, { SelectionFormatting } from "@/components/EditorFormatting";
import { DocumentFormatting, TextStyle, Highlight, typographyStyle } from "@/lib/document-formatting";
import { useSelectionTools } from "@/lib/use-selection-tools";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import EditorViewMenu from "@/components/EditorViewMenu";
import { usePageWidth } from "@/lib/use-page-width";
import DocumentAIContext, { type DocumentContextChoice } from "@/components/DocumentAIContext";
import { documentContextIncludesProject } from "@/lib/document-ai-context";
import "@/styles/document-ai-context.css";
import ProjectControls from "@/components/projects/ProjectControls";
import ProjectManager from "@/components/projects/AIProjects";
import GuidedWritingProfile from "@/components/projects/GuidedWritingProfile";
import {
  useProjectWorkspace,
  type ContextScope,
  type ResourceRef,
} from "@/lib/use-project-workspace";
import "@/styles/projects.css";
import { recoveryPath } from "@/lib/domain-recovery";
import { RewardsWidget } from "@/components/rewards/Rewards";
import WritingRecovery from "@/components/WritingRecovery";
import {
  useAccountWriting,
  useWritingPreferences,
  formatWritingTime,
} from "@/lib/use-account-writing";
import AIUsage from "@/components/AIUsage";
import WritingTour from "@/components/onboarding/WritingTour";
import WritingTask from "@/components/WritingTask";
import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { readDraftLaunch, consumeDraftLaunch } from "@/lib/editor-launch";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import { Lightbulb } from "lucide-react";
import { openIdeaDrawer } from "@/lib/idea-studio";
import AppShell from "@/components/studio/AppShell";
import { StudioStatus } from "@/components/studio/StudioPrimitives";
import { useEditorPanels } from "@/lib/use-editor-panels";
import { useFocusMode } from "@/lib/use-focus-mode";
import { revealOpacity } from "@/lib/motion";
import "@/styles/focus-mode.css";
import "@/styles/project-motion.css";
import "@/styles/editor-polish.css";
import "@/styles/editor-interactions.css";
import CoachingContext from "@/components/studio/CoachingContext";
import SaveGuidanceButton from "@/components/studio/SaveGuidanceButton";
import { coachingModes, usesGuidanceAllowance, sharesCurrentDraft } from "@/lib/coaching-modes";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import DOMPurify from "dompurify";
import { DocumentSubtitle, documentSubtitle } from "@/lib/document-subtitle";
import { copyWriting } from "@/lib/copy-writing";
import {
  DocumentImage,
  prepareDocumentImage,
  imageDocumentFits,
  containsDocumentImage,
} from "@/lib/document-image";
import type { SelectionBookmark } from "@tiptap/pm/state";
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowRight,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  ListChecks,
  ListCollapse,
  Quote,
  Link2,
  Minus,
  Undo2,
  Redo2,
  Plus,
  Search,
  FileText,
  ImagePlus,
  FolderPlus,
  Folder,
  ChevronRight,
  ArrowDownUp,
  Star,
  Archive,
  Trash2,
  PanelLeft,
  PenLine,
  Sparkles,
  Maximize2,
  Minimize2,
  Moon,
  Sun,
  Download,
  Upload,
  X,
  RefreshCw,
  Copy,
  Check,
  Pause,
  Play,
  Square,
  CheckCircle2,
  Settings2,
} from "lucide-react";
import Brand from "@/components/marketing/Brand";
import { apiGet, apiPost, apiPut, apiPatch, ApiError } from "@/lib/api";
import { useWritingWorkspace } from "@/lib/use-writing-workspace";
import { useAIUsage } from "@/lib/use-ai-usage";
import {
  EMPTY_DOCUMENT,
  documentToReopen,
  writingEngine,
  writingDates,
  writingProgress,
  sessionClock,
  type SessionTimer,
  prompts,
  editorError,
  type Activity,
  type AssistantItem,
} from "@/lib/writing";
import { cacheDelete } from "@/lib/writing-cache";
import "@/styles/writing-editor.css";
import "@/styles/editor-canvas.css";
import "@/styles/editor-formatting.css";
import "@/styles/editor-media.css";
import "@/styles/studio-coaching.css";
import "@/styles/editor-desktop.css";
import "@/styles/assistant-desktop.css";
import "@/styles/library-desktop.css";
import { useDraftPosition } from "@/lib/use-draft-position";
import { useCompactLibrary } from "@/lib/use-desktop-preferences";
import { useDocumentLibrary } from "@/lib/use-document-library";
import { useStudioDesktop } from "@/lib/use-studio-desktop";
import AssistantModes, { type AssistantMode } from "@/components/studio/AssistantModes";

const spanish: Record<string, string> = {
  "Your writing space": "Tu espacio de escritura",
  "Every idea starts with UnoWord.": "Cada idea empieza con UnoWord.",
  Library: "Biblioteca",
  "New document": "Nuevo documento",
  "New folder": "Nueva carpeta",
  "Search your writing": "Buscar en tus textos",
  "All documents": "Todos los documentos",
  Favorites: "Favoritos",
  Archive: "Archivo",
  Trash: "Papelera",
  Folders: "Carpetas",
  Untitled: "Sin título",
  "Open library": "Abrir biblioteca",
  "Close library": "Cerrar biblioteca",
  "Pause Session": "Pausar sesión",
  "Resume Session": "Reanudar sesión",
  "End Session": "Finalizar sesión",
  "Start Session": "Iniciar sesión de escritura",
  Active: "Activa",
  Paused: "En pausa",
  Ended: "Finalizada",
  Draft: "Borrador",
  Drafts: "Borradores",
  Completed: "Completado",
  "Completion status": "Estado del documento",
  "Mark Document as Complete": "Marcar documento como completado",
  "Mark as Draft": "Marcar como borrador",
  "Document Completed!": "¡Documento completado!",
  "Your writing has been saved and marked as complete.":
    "Tu escritura se ha guardado y marcado como completada.",
  "You can find it anytime in your document library.":
    "Puedes encontrarla en tu biblioteca de documentos.",
  "Ready for Your Next Idea?": "¿Listo para tu próxima idea?",
  "Start New Document": "Crear nuevo documento",
  "Browse Documents": "Explorar documentos",
  "View Document Library": "Ver biblioteca de documentos",
  "Complete & End Session": "Completar y finalizar sesión",
  "Keep Writing": "Seguir escribiendo",
  "Session details": "Detalles de la sesión",
  "Active time": "Tiempo activo",
  "Paused time": "Tiempo en pausa",
  "Empty Trash": "Vaciar papelera",
  "Trash emptied.": "Papelera vaciada.",
  "Permanently Delete": "Eliminar permanentemente",
  "Total elapsed time": "Tiempo total transcurrido",
  "Writing assistant": "Asistente de escritura",
  "Close assistant": "Cerrar asistente",
  "Enter focus mode": "Activar modo concentración",
  "Exit focus mode": "Salir del modo concentración",
  "Dark theme": "Tema oscuro",
  "Light theme": "Tema claro",
  "Words in document": "Palabras del documento",
  "Total written": "Total escrito",
  "Session words": "Palabras de la sesión",
  Today: "Hoy",
  Streak: "Racha",
  "Session time": "Tiempo de sesión",
  "words/min": "palabras/min",
  "min read": "min de lectura",
  "Write something that matters to you.": "Escribe sobre algo que te importe.",
  "A little space for your next idea.": "Un espacio para tu próxima idea.",
  "Create a document": "Crear un documento",
  "No documents here yet.": "Todavía no hay documentos aquí.",
  "No matching documents.": "No hay documentos que coincidan.",
  "Quick Prompt": "Sugerencia rápida",
  "Another prompt": "Otra sugerencia",
  "Start with a question, follow a thought, see where it takes you.":
    "Empieza con una pregunta, sigue una idea y descubre a dónde te lleva.",
  "What should I write next?": "¿Qué debería escribir ahora?",
  "Help Me Continue": "Ayúdame a continuar",
  "Overcome writer’s block": "Superar el bloqueo",
  "Brainstorm ideas": "Lluvia de ideas",
  "Share this draft for this AI request.":
    "Compartir este borrador y el texto seleccionado para esta solicitud de IA.",
  "AI only reads this draft when you ask. Your coach offers questions and directions; every sentence stays yours.":
    "La IA solo lee este borrador cuando lo solicitas. Nunca sustituye tus palabras automáticamente.",
  Generate: "Generar",
  "Thinking…": "Pensando…",
  "Add to document": "Añadir al documento",
  "Apply to selection": "Aplicar a la selección",
  "My Writing Profile": "Mi perfil de escritura",
  "What do you want to write?": "¿Sobre qué quieres escribir?",
  "Main topics": "Temas principales",
  Interests: "Intereses",
  "Current projects": "Proyectos actuales",
  "Writing style": "Estilo de escritura",
  "Who are you writing for?": "¿Para quién escribes?",
  "Topics to avoid": "Temas que prefieres evitar",
  "Anything else your writing companion should know?":
    "¿Qué más debería saber tu compañero de escritura?",
  "Writing knowledge": "Conocimiento de escritura",
  "Manage personalization": "Gestionar personalización",
  "Personalized assistance is included in Pro.":
    "La asistencia personalizada está incluida en Pro.",
  "View plans": "Ver planes",
  "Unlock Your Writing Space": "Desbloquea tu espacio de escritura",
  "Create, format, and organize your writing in one dedicated workspace with UnoWord Pro. Your saved writing is preserved.":
    "Crea, da formato y organiza tu escritura en UnoWord Pro. Tus documentos se conservan.",
  "Unlock UnoWord Pro": "Desbloquear UnoWord Pro",
  "View Plans": "Ver planes",
  "View Pro plans": "Ver planes Pro",
  "Back to home": "Volver al inicio",
  "AI needs an internet connection.": "La IA necesita conexión a internet.",
  "Use this document for future AI personalization":
    "Usar este documento para personalizar futuras sugerencias",
  "Restore document": "Restaurar documento",
  "Move to trash": "Mover a la papelera",
  "Duplicate document": "Duplicar documento",
  "Move to archive": "Archivar documento",
  Export: "Exportar",
  Import: "Importar",
  "Rename document": "Renombrar documento",
  Subtitle: "Subtítulo",
  "Add a subtitle…": "Añade un subtítulo…",
  "Add image": "Añadir imagen",
  "Image file": "Archivo de imagen",
  "Image description (alt text)":
    "Descripción de la imagen (texto alternativo)",
  "Insert image": "Insertar imagen",
  "Preparing image…": "Preparando imagen…",
  "PNG, JPEG or WebP · up to 10 MB. Large images are resized automatically.":
    "PNG, JPEG o WebP · hasta 10 MB. Las imágenes grandes se redimensionan automáticamente.",
  "Images save privately with your document and remain available offline.":
    "Las imágenes se guardan de forma privada con tu documento y siguen disponibles sin conexión.",
  "Choose a PNG, JPEG or WebP image.": "Elige una imagen PNG, JPEG o WebP.",
  "Choose an image smaller than 10 MB.": "Elige una imagen de menos de 10 MB.",
  "This image could not be opened. Try another image.":
    "No se pudo abrir esta imagen. Prueba con otra.",
  "The image would exceed this document’s size limit. Try a smaller image or another document.":
    "La imagen superaría el límite de tamaño del documento. Prueba con una imagen más pequeña u otro documento.",
  "The document changed while preparing the image. Open your draft and try again.":
    "El documento cambió mientras se preparaba la imagen. Abre tu borrador e inténtalo de nuevo.",
  "Copy title": "Copiar título",
  "Copy subtitle": "Copiar subtítulo",
  "Copy body": "Copiar texto",
  "Title copied": "Título copiado",
  "Subtitle copied": "Subtítulo copiado",
  "Body copied": "Texto copiado",
  "Could not copy. Select the text and copy it manually.":
    "No se pudo copiar. Selecciona el texto y cópialo manualmente.",
  "Daily goal": "Meta diaria",
  "Refresh / retry sync": "Actualizar / reintentar sincronización",
  "Different versions found": "Se encontraron versiones diferentes",
  "Your local draft": "Tu borrador local",
  "Version saved elsewhere": "Versión guardada en otro lugar",
  "Keep both copies": "Conservar ambas copias",
  "Use cloud version": "Usar versión de la nube",
  Cancel: "Cancelar",
  "Save profile": "Guardar perfil",
  "Recovered drafts": "Borradores recuperados",
  "Recover as a new document": "Recuperar como documento nuevo",
  "Keep writing offline": "Seguir escribiendo sin conexión",
  "Sign in to write": "Inicia sesión para escribir",
  "Your documents belong to your account. Sign in to open your writing space.":
    "Tus documentos pertenecen a tu cuenta. Inicia sesión para abrir tu espacio de escritura.",
  Created: "Creado",
  Modified: "Modificado",
  "Document folder": "Carpeta del documento",
  "No folder": "Sin carpeta",
  Account: "Cuenta",
  Language: "Idioma",
  "All changes saved": "Todos los cambios guardados",
  "Preparing guidance…": "Preparando orientación…",
  "Saving to your account…": "Guardando en tu cuenta…",
  "Saving on this device…": "Guardando en este dispositivo…",
  "Saved on this device · syncing…":
    "Guardado en este dispositivo · sincronizando…",
  "Saved on this device · offline":
    "Guardado en este dispositivo · sin conexión",
  "Offline · saved on this device":
    "Sin conexión · guardado en este dispositivo",
  "Saved on this device · sync paused":
    "Guardado en este dispositivo · sincronización pausada",
};
type Profile = Record<string, unknown> & {
  ai_preferences?: Record<string, unknown>;
};
type Source = {
  id: string;
  document_title: string;
  enabled: boolean;
  source_kind: string;
  processing_status?: string;
  processing_phase?: string;
  processing_progress?: number;
};
const profileFields = [
  ["writing_goal", "What do you want to write?", false],
  ["primary_topics", "Main topics", true],
  ["favorite_subjects", "Interests", true],
  ["current_projects", "Current projects", true],
  ["writing_style", "Writing style", false],
  ["audience", "Who are you writing for?", false],
  ["avoid_topics", "Topics to avoid", true],
  [
    "personal_context",
    "Anything else your writing companion should know?",
    false,
  ],
] as const;
const toPlain = (content: JSONContent): string =>
  content.type === "text"
    ? content.text || ""
    : (content.content || [])
        .map(toPlain)
        .join(
          [
            "doc",
            "bulletList",
            "orderedList",
            "listItem",
            "taskList",
            "taskItem",
            "table",
            "tableRow",
            "tableCell",
            "tableHeader",
            "blockquote",
          ].includes(content.type || "")
            ? "\n"
            : "",
        );

export default function WritingEditor() {
  const routeLocation = useLocation();
  const navigate = useNavigate();
  const homeLaunch = useRef("");
  const ws = useWritingWorkspace();
  const projects = useProjectWorkspace(
    ws.user?.id,
    Boolean(ws.user?.ai_access),
    ws.online,
    ws.flushWrites,
  );
  const [suggestionProject, setSuggestionProject] = useState<string | null>(null);
  const [contextSaving, setContextSaving] = useState(false);
  const [contextScope, setContextScope] =
    useState<ContextScope>("current_project");
  const [selectedResources, setSelectedResources] = useState<ResourceRef[]>([]);
  const [projectOpen, setProjectOpen] = useState(false);
  const openingMotion = useRef<Animation|null>(null);
  const openingPaper = useRef<HTMLElement|null>(null);
  const openingPending = useRef(false);
  const openingSeen = useRef<string | null>(null);
  const revealPaper = useCallback((paper: HTMLElement | null) => {
    openingMotion.current?.cancel();
    openingMotion.current = null;
    openingPaper.current = paper;
    openingPending.current = !!paper;
  }, []);
  const projectDialog = useRef<HTMLDialogElement>(null);
  const evidenceDialog = useRef<HTMLDialogElement>(null);
  const [evidencePreview, setEvidencePreview] = useState<{
    title: string;
    text: string;
  } | null>(null);
  const workspaceOwner = useRef<string | undefined>(undefined);
  const documentReady = useRef(false);
  const [documentInitialized, setDocumentInitialized] = useState(false);
  const documentBusy = !documentInitialized;
  const recheckIdentity = ws.recheckIdentity;
  const setWorkspaceError = ws.setError;
  const userId = ws.user?.id;
  const [pageWidth, setPageWidth] = usePageWidth(userId);
  const [selectionTools, setSelectionTools] = useSelectionTools(userId);
  const localActivityIds = ws.localActivityIds.current;
  const writingDeviceId = useMemo(() => {
    const key = `uno-writing-device:${userId}`;
    const id = localStorage.getItem(key) || crypto.randomUUID();
    localStorage.setItem(key, id);
    return id;
  }, [userId]);
  const lastWritingInput = useRef(Date.now());

  const [language, setLanguage] = useState(
    () =>
      localStorage.getItem("uno-writing-language") ||
      (navigator.language.startsWith("es") ? "es" : "en"),
  );
  const t = (text: string) =>
    language === "es" ? spanish[text] || text : text;
  const [theme, setTheme] = useState(
    () =>
      localStorage.getItem("uno-writing-theme") ||
      (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"),
  );
  const desktop = useStudioDesktop();
  const [assistantMode, setAssistantMode] = useState<AssistantMode>("suggestions");
  const { focus, setFocus, rootRef: focusRoot } = useFocusMode();
  const { left, setLeft, right, setRight, compact, overlayOpen,
    libraryRef, assistantRef, libraryTrigger, assistantTrigger, toggleLibrary, toggleAssistant, closePanel } = useEditorPanels({ focus, setFocus });
  useEffect(() => {
    if (new URLSearchParams(routeLocation.search).get("assistant") === "1") {
      setAssistantMode("suggestions");
      setRight(true);
      setFocus(false);
    }
  }, [routeLocation.search, setRight, setFocus]);
  const library = useDocumentLibrary(ws.documents, userId, ws.online, desktop, language);
  const { filter, setFilter, completion: completionFilter, setCompletion: setCompletionFilter,
    search, setSearch, filtered } = library;
  const librarySearch = useRef<HTMLInputElement>(null);
  const libraryList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (desktop && libraryList.current) libraryList.current.scrollTop = 0;
  }, [desktop, filter, completionFilter, library.query, library.order]);
  const [goal, setGoal] = useState(250),
    [timeZone, setTimeZone] = useState(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
  const aiUsage = useAIUsage(
    userId,
    Boolean(ws.user?.ai_access && ws.online),
    timeZone,
  );
  const usage =
    ws.online &&
    !aiUsage.isError &&
    Boolean(
      aiUsage.data?.daily_reset_at &&
      Date.now() < Date.parse(aiUsage.data.daily_reset_at),
    )
      ? aiUsage.data
      : null;
  const suggestionsExhausted = usage?.remaining === 0 ||
    (!usage?.legacy_shared && usage?.suggestions_monthly_remaining === 0);
  const guidanceExhausted = usage?.legacy_shared
    ? usage.remaining === 0
    : usage?.guidance_monthly_remaining === 0;
  const [now, setNow] = useState(Date.now());
  const [extensionSessions, setExtensionSessions] = useState<
    { id: string; startedAt: number; typedWords: number }[]
  >([]);
  const [quickPrompt, setQuickPrompt] = useState(""),
    [quickHistory, setQuickHistory] = useState<string[]>([]);
  const [action, setAction] = useState("next"),
    [consent, setConsent] = useState(false),
    [aiBusy, setAiBusy] = useState(false);
  const [aiItems, setAiItems] = useState<AssistantItem[]>([]),
    [aiError, setAiError] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null),
    [profileOpen, setProfileOpen] = useState(false),
    [profileBusy, setProfileBusy] = useState(false);
  const [profileEdits, setProfileEdits] = useState<Record<string, string>>({});
  const [sources, setSources] = useState<Source[]>([]),
    [sourcesOpen, setSourcesOpen] = useState(false);
  const [sourceBusy, setSourceBusy] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!sourcesOpen || !userId || !ws.online || !ws.user?.ai_access) return;
    let cancelled = false;
    const refresh = async () => {
      if (
        document.hidden ||
        !sources.some((source) =>
          ["pending", "processing"].includes(source.processing_status || ""),
        )
      )
        return;
      try {
        await apiPost("/processing/run", {});
        const fresh = await apiGet<Source[]>("/workspace/sources");
        if (cancelled) return;
        setSources((current) =>
          current.map((source) => {
            const status = fresh.find((item) => item.id === source.id);
            return status
              ? {
                  ...source,
                  processing_status: status.processing_status,
                  processing_phase: status.processing_phase,
                  processing_progress: status.processing_progress,
                }
              : source;
          }),
        );
      } catch {
        /* Pending sources remain private and can resume after reconnect. */
      }
    };
    const timer = window.setInterval(() => void refresh(), 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [sourcesOpen, userId, ws.online, ws.user?.ai_access, sources]);
  const [linkOpen, setLinkOpen] = useState(false),
    [linkHref, setLinkHref] = useState("");
  const [newFolderOpen, setNewFolderOpen] = useState(false),
    [folderName, setFolderName] = useState("");
  const [folderError, setFolderError] = useState("");
  const [renameFolderId, setRenameFolderId] = useState<string | null>(null);
  const [folderBusy, setFolderBusy] = useState(false);
  const [compactLibrary, setCompactLibrary] = useCompactLibrary();
  const [toolbarVersion, setToolbarVersion] = useState(0);
  const requestedDocument = new URLSearchParams(routeLocation.search).get("document");
  const displayedDocument = requestedDocument && !documentInitialized ? requestedDocument : ws.selected;
  const activeDocument = ws.documents.find((d) => d.id === displayedDocument) || null;
  const draftRef = useRef(activeDocument);
  draftRef.current = activeDocument;
  const updateRef = useRef(ws.update);
  updateRef.current = ws.update;
  const recordRef = useRef(ws.recordActivity);
  recordRef.current = ws.recordActivity;
  const session = useRef<Activity | null>(null);
  const sessionOwner = useRef<string | undefined>(undefined);
  const [completionNotice, setCompletionNotice] = useState(false);
  const [completionConfirm, setCompletionConfirm] = useState(false);
  const [trashSelection, setTrashSelection] = useState<string[] | null>(null);
  const [trashNotice, setTrashNotice] = useState(false);
  const trashDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (trashSelection) trashDialog.current?.showModal();
    else trashDialog.current?.close();
  }, [trashSelection]);
  const completionDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (completionConfirm) completionDialog.current?.showModal();
    else completionDialog.current?.close();
  }, [completionConfirm]);
  const inputKind = useRef("insertText"),
    loadedDocument = useRef("");
  const aiOwner = useRef<string | null>(null);
  const aiRequest = useRef(0);
  const ownerRef = useRef(ws.user?.id);
  ownerRef.current = ws.user?.id;
  const profileDialog = useRef<HTMLDialogElement>(null),
    linkDialog = useRef<HTMLDialogElement>(null),
    folderDialog = useRef<HTMLDialogElement>(null);
  const [imageOpen, setImageOpen] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageAlt, setImageAlt] = useState("");
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const imageDialog = useRef<HTMLDialogElement>(null);
  const imageFileInput = useRef<HTMLInputElement>(null);
  const imageRequest = useRef(0);
  const imagePosition = useRef<{
    owner: string;
    documentId: string;
    bookmark: SelectionBookmark;
  } | null>(null);
  useEffect(() => {
    if (imageOpen) imageDialog.current?.showModal();
    else imageDialog.current?.close();
  }, [imageOpen]);
  const importInput = useRef<HTMLInputElement>(null);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null), [importBusy, setImportBusy] = useState(false), [exportBusy, setExportBusy] = useState(false);
  const importRequest = useRef(0), exportRequest = useRef(0), importAbort = useRef<AbortController | null>(null);
  const importScope = useRef(""); importScope.current = `${userId}:library`;
  useEffect(() => { importRequest.current++; importAbort.current?.abort(); setImportPreview(null); setImportBusy(false); }, [userId]);
  useEffect(() => { exportRequest.current++; setExportBusy(false); }, [userId, activeDocument?.id]);
  const titleInput = useRef<HTMLTextAreaElement>(null);
  const subtitleInput = useRef<HTMLTextAreaElement>(null);
  const [copyResult, setCopyResult] = useState<{
    documentId: string;
    part: string;
    message: string;
  } | null>(null);
  const [copyBusy, setCopyBusy] = useState(false);
  useEffect(() => {
    if (!copyResult) return;
    const timeout = setTimeout(() => setCopyResult(null), 2500);
    return () => clearTimeout(timeout);
  }, [copyResult]);

  useEffect(() => {
    const resizeTitle = () => {
      for (const input of [titleInput.current, subtitleInput.current]) {
        if (input) {
          input.style.height = "auto";
          input.style.height = `${input.scrollHeight}px`;
        }
      }
    };
    resizeTitle();
    window.addEventListener("resize", resizeTitle);
    return () => window.removeEventListener("resize", resizeTitle);
  }, [
    activeDocument?.id,
    activeDocument?.title,
    activeDocument?.content.attrs?.subtitle,
    right,
    left,
    compact,
    focus,
  ]);

  const [tourObservation, setTourObservation] = useState({
    sequence: 0,
    text: "",
    documentId: "",
    words: 0,
  });
  function saveWritingGoal(value: number) {
    if (Number.isFinite(value) && value >= 1 && value <= 1000000)
      savePreferencesRef.current({ daily_goal: Math.floor(value) });
    const next = Math.max(1, Math.min(1000000, value || 1));
    setGoal(next);
    if (ws.user)
      localStorage.setItem(`uno-writing-goal:${ws.user.id}`, String(next));
    window.dispatchEvent(
      new CustomEvent("unoword-tour-action", { detail: "writing_goal_set" }),
    );
  }
  function recordEdit(before: string, after: string, kind: string, beforeDoc: ProseMirrorNode, afterDoc: ProseMirrorNode, restoredMove = false) {
    const document = draftRef.current;
    if (!document || document.status !== "active") return;
    if (
      before !== after &&
      kind.startsWith("insert") &&
      !["insertFromPaste", "insertFromDrop"].includes(kind)
    ) {
      setTourObservation((value) => ({
        sequence: value.sequence + 1,
        text: after,
        documentId: document.id,
        words: writingEngine.countWords(after),
      }));
    }
    if (before === after && beforeDoc.eq(afterDoc)) return;
    const current = session.current;
    if (!current || current.document_id !== document.id ||
        (current.timer?.status !== "active" && !(current.timer?.status === "paused" && (kind === "deleteByCut" || restoredMove)))) return;
    const timestamp = Date.now();
    if (writingDates.dayKey(Date.parse(current.started_at), timeZone) !== writingDates.dayKey(timestamp, timeZone)) {
      changeSessionStatus("ended");
      session.current = null;
      return;
    }
    if (current.timer?.status === "active") lastWritingInput.current = timestamp;
    const previous = sessionCreditWords(beforeDoc, current.id);
    const next = sessionCreditWords(afterDoc, current.id);

    storeSession({
      ...current,
      typed_words: Math.max(0, current.typed_words + next.typedWords - previous.typedWords),
      pasted_words: Math.max(0, current.pasted_words + next.pastedWords - previous.pastedWords),
    });
  }

  function storeSession(row: Activity) {
    const next = {
      ...row,
      active_intervals: sessionClock.intervals(row),
      ...(row.timer ? { timer: sessionClock.checkpoint(row.timer) } : {}),
      duration_seconds: Math.min(
        86400,
        Math.floor(sessionClock.read(row.timer).active_ms / 1000),
      ),
      sequence: row.sequence + 1,
    };
    session.current = next;
    void recordRef.current(next);
    setNow(Date.now());
  }
  function startEditorSession() {
    const document = draftRef.current;
    if (
      !document ||
      document.status !== "active" ||
      document.completion_status === "completed"
    )
      return;
    if (
      session.current?.document_id === document.id &&
      session.current.timer?.status !== "ended"
    )
      return;
    lastWritingInput.current = Date.now();
    storeSession({
      id: crypto.randomUUID(),
      device_id: writingDeviceId,
      active_intervals: [],
      document_id: document.id,
      started_at: new Date().toISOString(),
      typed_words: 0,
      pasted_words: 0,
      duration_seconds: 0,
      sequence: 0,
      timer: sessionClock.start(),
    });
  }
  function changeSessionStatus(status: SessionTimer["status"]) {
    if (status === "active") lastWritingInput.current = Date.now();
    const current = session.current;
    if (!current?.timer || current.timer.status === status) return;
    storeSession({
      ...current,
      timer: sessionClock.transition(current.timer, status),
    });
  }
  async function completeDocument() {
    const document = draftRef.current;
    if (!document) return;
    editor?.setEditable(false, false);
    const completed = await ws.changeCompletion(document.id, "completed");
    if (completed) {
      // This end was explicitly confirmed, and applies only to this document.
      if (session.current?.document_id === document.id)
        changeSessionStatus("ended");
      setCompletionConfirm(false);
      setCompletionNotice(true);
    } else
      editor?.setEditable(
        document.status === "active" &&
          document.completion_status !== "completed",
        false,
      );
  }

  // Extensions are installed once. Read the latest identity/session functions
  // rather than retaining the render from before authentication completed.
  const resumeOnTypingRef = useRef<(kind: string) => void>(() => {});
  resumeOnTypingRef.current = kind => {
    const document = draftRef.current;
    if (document?.status === "active" && document.completion_status !== "completed" &&
        session.current?.document_id === document.id && session.current.timer?.status === "paused" &&
        ["insertText", "insertCompositionText", "insertFromComposition", "insertReplacementText", "insertParagraph", "insertLineBreak"].includes(kind)) {
      // Resume before the transaction so its first typed word receives credit.
      changeSessionStatus("active");
    }
  };
  const sessionCreditRef = useRef<() => Credit | null>(() => null);
  sessionCreditRef.current = () => {
    const document = draftRef.current;
    if (!document || document.status !== "active" || document.completion_status === "completed") return null;
    if (session.current?.document_id === document.id &&
        (session.current.timer?.status === "paused" || session.current.timer?.status === "ended")) return null;
    if (session.current && writingDates.dayKey(Date.parse(session.current.started_at), timeZone) !== writingDates.dayKey(Date.now(), timeZone)) {
      changeSessionStatus("ended");
      session.current = null;
    }
    if (!session.current || session.current.document_id !== document.id) startEditorSession();
    const current = session.current;
    if (!current) return null;
    return { session: current.id, kind: ["insertFromPaste", "insertFromPasteAsQuotation", "insertFromDrop"].includes(inputKind.current) ? "pasted" : "typed" };
  };

  const editor = useEditor({
    extensions: [
      DocumentSubtitle,
      DocumentSearch, DocumentPageBreak, PrintSettings,
      DocumentFormatting,
      TextStyle,
      Highlight,
      TaskList,
      TaskItem.configure({ nested: true, HTMLAttributes: { "data-type": "taskItem" }, a11y: { checkboxLabel: node => `Checklist: ${node.textContent || "Empty item"}` } }),
      DocumentImage,
      DocumentTable, DocumentTableRow, DocumentTableCell, DocumentTableHeader, TableLimits,
      SessionCredit.configure({ credit: () => sessionCreditRef.current(), context: () => `${ownerRef.current || ""}:${draftRef.current?.id || ""}` }),
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        code: false,
        codeBlock: false,
        link: {
          openOnClick: false,
          protocols: ["http", "https", "mailto"],
          HTMLAttributes: { rel: "noopener noreferrer" },
        },
      }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: EMPTY_DOCUMENT,
    editorProps: {
      attributes: {
        class: "uw-writing-canvas",
        "data-tour": "canvas",
        "aria-label": "Document content",
        role: "textbox",
        "aria-multiline": "true",
        spellcheck: "true",
      },
      handleDOMEvents: {
        beforeinput: (_view, event) => {
          // Yield the ready reveal before editing: long prose should not be
          // rerasterized into an opacity layer while the writer is typing.
          openingMotion.current?.cancel();
          openingMotion.current = null;
          inputKind.current = (event as InputEvent).inputType || "insertText";
          resumeOnTypingRef.current(inputKind.current);
          return false;
        },
        cut: () => {
          inputKind.current = "deleteByCut";
          return false;
        },
        paste: () => {
          inputKind.current = "insertFromPaste";
          return false;
        },
        drop: () => {
          inputKind.current = "insertFromDrop";
          return false;
        },
      },
    },
    onUpdate: ({ editor, transaction }) => {
      const document = draftRef.current;
      if (!document || document.status !== "active") return;
      const oldText = transaction.before.textBetween(
        0,
        transaction.before.content.size,
        "\n",
      );
      const text = editor.getText({ blockSeparator: "\n" });
      updateRef.current(document.id, {
        content: editor.getJSON(),
        plain_text: text,
      });
      if (!transaction.getMeta("unoImageInsertion"))
        recordEdit(oldText, text, inputKind.current, transaction.before, editor.state.doc,
          !!transaction.getMeta("unoPreserveCredit") && transaction.getMeta("uiEvent") === "paste");
      inputKind.current = "insertText";
    },
    onSelectionUpdate: () => setToolbarVersion((version) => version + 1),
    onTransaction: ({ transaction }) => {
      const position = imagePosition.current;
      if (
        position &&
        position.owner === ownerRef.current &&
        position.documentId === draftRef.current?.id
      )
        position.bookmark = position.bookmark.map(transaction.mapping);
      setToolbarVersion((version) => version + 1);
    },
  });

  useEffect(() => {
    if (!editor) return;
    if (!activeDocument) {
      loadedDocument.current = "";
      return;
    }
    if (activeDocument.content_loaded === false) return;
    // Never reset selection/undo history on each autosave response.
    const storedContent = editor.schema.nodeFromJSON(activeDocument.content);
    if (loadedDocument.current !== activeDocument.id) {
      editor.commands.setContent(activeDocument.content, { emitUpdate: false });
      // setContent replaces body nodes but does not restore root attributes.
      // Hydrate metadata explicitly without treating a cloud load as an edit.
      editor.commands.command(({ tr }) => {
        for (const [key, value] of Object.entries(storedContent.attrs)) tr.setDocAttribute(key, value);
        tr.setMeta("preventUpdate", true);
        return true;
      });
      if (loadedDocument.current !== activeDocument.id) resetDocumentHistory(editor);
      loadedDocument.current = activeDocument.id;
    } else reconcileSavedDocument(editor, storedContent);
    // Tiptap emits an update by default even if editable did not change. That
    // would create an autosave/render loop and continually reset the debounce.
    editor.setEditable(
      activeDocument.status === "active" &&
        activeDocument.completion_status !== "completed" &&
        !ws.completionBusy &&
        !documentBusy,
      false,
    );
  }, [editor, activeDocument, ws.completionBusy, documentBusy]);

  const paperScroll = useDraftPosition(editor, ws.loading || documentBusy ? null : activeDocument, desktop);

  const currentIdeaDocument = useRef("");
  currentIdeaDocument.current = userId + ":" + activeDocument?.id;
  const ideaBookmark = useCallback(() => {
    if (!editor || editor.isDestroyed || !editor.view.hasFocus()) return;
    const documentKey = currentIdeaDocument.current;
    const paper = paperScroll.current, top = paper?.scrollTop;
    let position = editor.state.selection.getBookmark();
    const map = ({ transaction }: import("@tiptap/core").EditorEvents["transaction"]) => {
      if (transaction.docChanged) position = position.map(transaction.mapping);
    };
    editor.on("transaction", map);
    return () => {
      editor.off("transaction", map);
      if (editor.isDestroyed || documentKey !== currentIdeaDocument.current || !paper?.isConnected) return;
      const selection = position.resolve(editor.state.doc);
      if (!selection.eq(editor.state.selection)) editor.view.dispatch(editor.state.tr.setSelection(selection).setMeta("addToHistory", false));
      editor.view.focus();
      paper.scrollTop = top ?? 0;
    };
  }, [editor, paperScroll]);

  // Follow ordinary hydration/editability; never reveal a still-opening body.
  // A retained paper does not replay on typing, saving or session clock ticks.
  const openingDocumentId = activeDocument?.id;
  const openingDocumentLoaded = activeDocument?.content_loaded !== false;
  useEffect(() => {
    if (!openingPaper.current || !openingDocumentId || (!openingPending.current && openingSeen.current === openingDocumentId) ||
      !openingDocumentLoaded || documentBusy || loadedDocument.current !== openingDocumentId) return;
    openingPending.current = false;
    openingSeen.current = openingDocumentId;
    openingMotion.current?.cancel();
    openingMotion.current = revealOpacity(openingPaper.current);
  }, [editor, openingDocumentId, openingDocumentLoaded, documentBusy]);

  useEffect(() => {
    openingMotion.current?.cancel();
    if (!focus) return;
    const root = focusRoot.current;
    const popovers = root?.querySelectorAll<HTMLElement>("[popover]:popover-open");
    const details = root?.querySelectorAll<HTMLDetailsElement>(".uw-editor-view[open], .uw-editor-export[open]");
    const restoreEditor = !!popovers?.length || !!details?.length || (document.activeElement instanceof HTMLElement && !!document.activeElement.closest(".uw-editor-toolbar, .uw-document-search, .uw-document-outline"));
    popovers?.forEach(element => element.hidePopover());
    details?.forEach(element => { element.open = false; });
    if (restoreEditor) editor?.view.focus();
  }, [focus, editor, focusRoot]);

  useEffect(() => {
    localStorage.setItem("uno-writing-language", language);
    localStorage.setItem("uno-writing-theme", theme);
  }, [language, theme]);
  useEffect(() => {
    setExtensionSessions([]);
    const receive = (event: MessageEvent) => {
      if (
        event.origin === location.origin &&
        event.source === window &&
        event.data?.type === "UNO_WORD_ACCOUNT_CHANGED"
      ) {
        void recheckIdentity();
        return;
      }
      if (
        event.origin !== location.origin ||
        event.source !== window ||
        event.data?.type !== "UNO_WORD_LOCAL_PROGRESS" ||
        event.data.ownerId !== ownerRef.current ||
        !Array.isArray(event.data.sessions)
      )
        return;
      setExtensionSessions(
        event.data.sessions
          .slice(0, 500)
          .filter(
            (row: { startedAt?: unknown; typedWords?: unknown }) =>
              typeof row.startedAt === "number" &&
              Number.isFinite(row.startedAt) &&
              typeof row.typedWords === "number" &&
              row.typedWords >= 0,
          ),
      );
    };
    window.addEventListener("message", receive);
    window.postMessage(
      { type: "UNO_WORD_REQUEST_LOCAL_PROGRESS" },
      location.origin,
    );
    return () => window.removeEventListener("message", receive);
  }, [ws.user?.id, recheckIdentity]);
  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    navigator.serviceWorker
      .register("/writing-sw.js")
      .then(async () => {
        const registration = await navigator.serviceWorker.ready;
        if (cancelled) return;
        const assets = [
          ...performance
            .getEntriesByType("resource")
            .map((resource) => resource.name),
          ...Array.from(
            document.querySelectorAll<HTMLScriptElement>("script[src]"),
            (script) => script.src,
          ),
          ...Array.from(
            document.querySelectorAll<HTMLLinkElement>(
              'link[rel="stylesheet"]',
            ),
            (link) => link.href,
          ),
          location.origin + "/editor",
        ];
        registration.active?.postMessage({
          type: "CACHE_EDITOR_ASSETS",
          urls: assets,
        });
      })
      .catch(() => {
        /* Loaded documents still work offline without a shell cache. */
      });
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (!userId || !ws.user?.ai_access) {
      setAiItems([]);
      setProfile(null);
      setSources([]);
      return;
    }
    const owner = userId;
    const params = new URLSearchParams(location.search);
    const storedGoal = Number(
      localStorage.getItem(`uno-writing-goal:${owner}`),
    );
    setGoal(Math.max(1, Number(params.get("goal")) || storedGoal || 250));
    try {
      const tz = params.get("timezone");
      if (tz) {
        new Intl.DateTimeFormat("en", { timeZone: tz }).format();
        setTimeZone(tz);
      }
    } catch {
      /* use device timezone */
    }
    if (!ws.online) return;
    apiGet<Profile>("/ai/profile")
      .then((value) => {
        if (ownerRef.current === owner) setProfile(value);
      })
      .catch(() => {});
    if (!params.get("goal") && !storedGoal)
      apiGet<{ daily_goal: number }>("/workspace/config")
        .then((config) => {
          if (ownerRef.current === owner) setGoal(config.daily_goal);
        })
        .catch(() => {});
  }, [userId, ws.online, ws.user?.ai_access]);
  useEffect(() => {
    if (sessionOwner.current !== ws.user?.id) {
      session.current = null;
      sessionOwner.current = ws.user?.id;
    }
    if (session.current?.document_id === activeDocument?.id) {
      if (
        activeDocument?.completion_status === "completed" &&
        session.current?.timer?.status !== "ended"
      )
        changeSessionStatus("ended");
      return;
    }
    if (
      session.current &&
      !ws.documents.some((d) => d.id === session.current?.document_id)
    ) {
      session.current = null;
      return;
    }
    if (session.current?.timer?.status === "active")
      changeSessionStatus("paused");
    session.current =
      ws.activities
        .filter(
          (a) =>
            a.document_id === activeDocument?.id &&
            a.timer &&
            ((!a.device_id && localActivityIds.has(a.id)) ||
              a.device_id === writingDeviceId),
        )
        .sort(
          (a, b) => Date.parse(b.started_at) - Date.parse(a.started_at),
        )[0] || null;
    const restored = session.current;
    if (restored?.timer?.status === "active") {
      const ranges = restored.active_intervals;
      const checkpoint = ranges?.length
        ? ranges[ranges.length - 1][1]
        : Date.parse(restored.started_at) + restored.duration_seconds * 1000;
      lastWritingInput.current = checkpoint;
      if (Date.now() - checkpoint > 90000) {
        storeSession({
          ...restored,
          timer: sessionClock.transition(restored.timer, "paused", checkpoint),
        });
      }
    }
  }, [
    activeDocument?.id,
    activeDocument?.completion_status,
    ws.activities,
    ws.documents,
    ws.user?.id,
    writingDeviceId,
    localActivityIds,
  ]);
  useEffect(() => {
    const snapshot = () => {
      const current = session.current;
      if (current?.timer?.status !== "active") return;
      const deadline = lastWritingInput.current + 300000;
      if (Date.now() > deadline) {
        storeSession({
          ...current,
          timer: sessionClock.transition(current.timer, "paused", deadline),
        });
      } else storeSession(current);
    };
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Math.floor(Date.now() / 1000) % 10 === 0) snapshot();
    }, 1000);
    const background = () => {
      if (document.visibilityState === "hidden") snapshot();
    };
    document.addEventListener("visibilitychange", background);
    window.addEventListener("pagehide", snapshot);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", background);
      window.removeEventListener("pagehide", snapshot);
    };
  }, []);
  useEffect(() => {
    aiRequest.current++;
    setAiBusy(false);
    setAiItems([]);
    setAiError("");
    setConsent(false);
  }, [ws.selected]);
  useEffect(() => {
    if (profileOpen) profileDialog.current?.showModal();
    else profileDialog.current?.close();
  }, [profileOpen]);
  useEffect(() => {
    if (linkOpen) linkDialog.current?.showModal();
    else linkDialog.current?.close();
  }, [linkOpen]);
  useEffect(() => {
    const dismissFolderMenus = (event: PointerEvent) => {
      document.querySelectorAll<HTMLDetailsElement>(".uw-editor-folder-menu[open]").forEach(menu => {
        if (event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
      });
    };
    document.addEventListener("pointerdown", dismissFolderMenus);
    return () => document.removeEventListener("pointerdown", dismissFolderMenus);
  }, []);
  useEffect(() => {
    if (newFolderOpen) folderDialog.current?.showModal();
    else folderDialog.current?.close();
  }, [newFolderOpen]);
  const resetAIContext = useCallback(() => {
    aiRequest.current++;
    setAiBusy(false);
    setAiItems([]);
    setAiError("");
    setConsent(false);
  }, []);
  const workspaceStartup = useRef({ ws, language, search: routeLocation.search });
  workspaceStartup.current = { ws, language, search: routeLocation.search };
  useEffect(() => {
    const { ws, language, search } = workspaceStartup.current;
    if (workspaceOwner.current !== userId) {
      workspaceOwner.current = userId;
      documentReady.current = false;
      setDocumentInitialized(false);
      setEvidencePreview(null);
      evidenceDialog.current?.close();
      setSuggestionProject(null);
      setContextScope("current_project");
      setSelectedResources([]);
      setProjectOpen(false);
      resetAIContext();
    }
    if (!userId || ws.loading || documentReady.current) return;
    const requested = new URLSearchParams(search).get("document");
    const target = requested ? ws.documents.find(d => d.id === requested && d.status === "active") : null;
    if (requested && !target) ws.setError(language === "es" ? "No se pudo abrir ese documento. Revisa tu biblioteca." : "That document could not be opened. Check your library.");
    ws.setSelected(target?.id || documentToReopen(ws.documents, ws.selected));
    documentReady.current = true;
    setDocumentInitialized(true);
  }, [userId, ws.loading, resetAIContext]);
  useEffect(() => {
    if (suggestionProject && projects.ready && !projects.loading && projects.state && !projects.state.projects.some(project => project.id === suggestionProject && project.status !== "archived")) setSuggestionProject(null);
  }, [suggestionProject, projects.ready, projects.loading, projects.state]);
  const projectLink = useRef("");
  const aiProjectLinkPending = new URLSearchParams(routeLocation.search).has("ai_project")
    && projectLink.current !== `${userId}:${routeLocation.key}`;
  useEffect(() => {
    const query = new URLSearchParams(routeLocation.search);
    if (!userId || !projects.ready || projects.loading || !query.has("ai_project")) return;
    const key = `${userId}:${routeLocation.key}`;
    if (projectLink.current === key) return;
    projectLink.current = key;
    const id = query.get("ai_project");
    const valid = !id || projects.state?.projects.some(project => project.id === id && project.status !== "archived");
    setSuggestionProject(valid ? id || null : null);
    resetAIContext();
    if (!valid) setWorkspaceError(language === "es" ? "Ese proyecto de IA no está disponible. Elige otro antes de pedir orientación." : "That AI project is unavailable. Choose another before requesting guidance.");
  }, [userId, projects.ready, projects.loading, projects.state, routeLocation.search, routeLocation.key, resetAIContext, language, setWorkspaceError]);
  useEffect(() => {
    if (projectOpen) projectDialog.current?.showModal();
    else projectDialog.current?.close();
  }, [projectOpen]);
  useEffect(() => {
    resetAIContext();
  }, [suggestionProject, contextScope, selectedResources, resetAIContext]);
  function updateDraftLink(id: string | null) {
    if (!desktop || !requestedDocument || requestedDocument === id) return;
    const params = new URLSearchParams(routeLocation.search);
    if (id) params.set("document", id);
    else params.delete("document");
    navigate({ search: params.toString(), hash: routeLocation.hash }, { replace: true });
  }
  async function createDocument(...args: Parameters<typeof ws.create>) {
    const created = await ws.create(...args);
    if (created && desktop && ownerRef.current === created.user_id) {
      library.reset();
      updateDraftLink(created.id);
    }
    return created;
  }
  async function saveDocumentAIContext(choice: DocumentContextChoice, ids: string[]) {
    const document = draftRef.current, owner = ownerRef.current;
    if (!document || !owner || !ws.online || !projects.ready) throw Error("context_unavailable");
    const valid = () => ownerRef.current === owner && draftRef.current?.id === document.id;
    setContextSaving(true);
    resetAIContext();
    try {
      if (choice === "selected" && !(await projects.flush())) throw Error("context_projects_pending");
      if (!valid()) throw Error("context_changed");
      // Context permissions save atomically with the document's revision. They do
      // not move the document or change project/session attribution.
      const matches = document.ai_allowed === (choice !== "off") && !!document.ai_context_all_projects === (choice === "all")
        && (choice !== "selected" || (document.ai_context_project_ids != null && JSON.stringify([...document.ai_context_project_ids].sort()) === JSON.stringify([...ids].sort())));
      // Reuse a pending mutation on retry, including a lost-response retry.
      if (!matches) ws.update(document.id, { ai_allowed: choice !== "off", ai_context_all_projects: choice === "all",
        ...(choice === "selected" ? { ai_context_project_ids: ids } : {}) });
      if (!(await ws.flushWrites()) || !valid()) throw Error("context_save_failed");
    } finally { setContextSaving(false); }
  }
  const homeLaunchAction = useRef({ ws, createDocument, language, navigate });
  homeLaunchAction.current = { ws, createDocument, language, navigate };
  useEffect(() => {
    const { ws, createDocument, language, navigate } = homeLaunchAction.current;
    const params = new URLSearchParams(routeLocation.search);
    const kind = params.has("blank") ? "blank" : "prompt";
    const nonce = params.get(kind);
    if (!nonce || !userId || !ws.user?.ai_access || ws.loading || !documentInitialized || documentBusy) return;
    const request = userId + ":" + nonce;
    if (homeLaunch.current === request) return;
    homeLaunch.current = request;
    const chosen = readDraftLaunch(nonce, userId, kind);
    if (!chosen) { ws.setError(language === "es" ? "Esta solicitud ya se usó o caducó. Vuelve a Inicio e inténtalo de nuevo." : "This request was already used or expired. Return Home to try again."); return; }
    void (async () => {
      if (!(await ws.flushWrites())) return;
      const document = await createDocument(chosen.kind === "blank" ? (language === "es" ? "Sin título" : "Untitled") : chosen.text);
      if (!document || ownerRef.current !== userId) return;
      consumeDraftLaunch(nonce);
      if (chosen.kind === "prompt") { setQuickPrompt(chosen.text); setAssistantMode("prompts"); setRight(true); }
      navigate(recoveryPath("/editor?document=" + encodeURIComponent(document.id)), { replace:true });
    })().catch(()=>ws.setError(language === "es" ? "No se pudo abrir el borrador. Tu escritura se conserva." : "The draft could not be opened. Your writing is preserved."));
  }, [userId, ws.user?.ai_access, ws.loading, documentInitialized, documentBusy, routeLocation.search, setRight]);
  async function resolveWritingConflict(id:string,keepLocal:boolean) {
    const memberships=projects.ids('document',id);
    const recovered=await ws.resolveConflict(id,keepLocal);
    if(recovered)await projects.assign('document',recovered.id,memberships);
  }
  async function openEvidence(source: {
    source_id: string;
    title: string;
    kind: string;
  }) {
    if (["profile", "onboarding"].includes(source.kind)) {
      openWritingProfile();
      return;
    }
    const kind = (
      {
        file: "source",
        link: "source",
        document: "document",
        editor_document: "document",
        source: "source",
        memory: "memory",
        writing_session: "writing_session",
      } as Record<string, string>
    )[source.kind];
    if (!kind) return;
    const owner = userId;
    try {
      const value = await apiGet<{ title: string; text: string }>(
        `/workspace/projects/resources/${kind}/${source.source_id}/preview`,
      );
      if (ownerRef.current === owner) {
        setEvidencePreview(value);
        evidenceDialog.current?.showModal();
      }
    } catch {
      setAiError(
        language === "es"
          ? "No se pudo abrir la fuente."
          : "The source could not be opened.",
      );
    }
  }
  const openWritingProfile = useCallback(() => {
    const values = Object.fromEntries(
      profileFields.map(([key, _label, list]) => [
        key,
        list
          ? Array.isArray(profile?.[key])
            ? (profile![key] as string[]).join(", ")
            : ""
          : String(profile?.[key] || ""),
      ]),
    );
    values.prompt_themes = Array.isArray(profile?.ai_preferences?.prompt_themes)
      ? (profile!.ai_preferences.prompt_themes as string[]).join(", ")
      : "";
    setProfileEdits(values);
    setProjectOpen(false);
    setProfileOpen(true);
    window.dispatchEvent(new CustomEvent("unoword-tour-action",{detail:"ai_profile_started"}));
  }, [profile]);
  const profileLinkOpened = useRef(false);
  useEffect(() => {
    if (
      profile &&
      !profileLinkOpened.current &&
      new URLSearchParams(location.search).get("profile") === "1"
    ) {
      profileLinkOpened.current = true;
      openWritingProfile();
    }
  }, [profile, openWritingProfile]);
  const progressSessions = [
    ...ws.activities.map((a) => ({
      id: `editor:${a.id}`,
      startedAt: Date.parse(a.started_at),
      typedWords: a.typed_words,
    })),
    ...extensionSessions,
  ];
  const streakQuery = useAccountWriting(
    userId,
    Boolean(ws.user?.ai_access),
    timeZone,
    ws.activities.map((a) => `${a.id}:${a.sequence}`).join(","),
  );
  const accountSummary =
    streakQuery.data &&
    streakQuery.data.user_id === userId &&
    streakQuery.data.reportingDate ===
      writingDates.dayKey(now, streakQuery.data.timezone)
      ? streakQuery.data
      : undefined;
  const todayWords =
    accountSummary?.dailyWordCount ??
    writingProgress.total(progressSessions, now, timeZone);
  const preferences = useWritingPreferences(userId, {
    daily_goal: goal,
    timezone: timeZone,
    language,
  });
  const savePreferencesRef = useRef(preferences.change);
  savePreferencesRef.current = preferences.change;
  useEffect(() => {
    const value = preferences.value;
    if (!value || value.user_id !== userId) return;
    setGoal(value.daily_goal);
    if (value.timezone) setTimeZone(value.timezone);
    setLanguage(value.language);
  }, [preferences.value, userId]);
  const streak =
    streakQuery.isError || !ws.online
      ? "—"
      : (streakQuery.data?.displayedStreak ?? "—");
  const totalWords = writingEngine.countWords(activeDocument?.plain_text || "");
  const totalWritten = ws.activities.reduce((sum, a) => sum + a.typed_words, 0);
  const sessionWords = session.current?.typed_words || 0;
  const sessionTime = sessionClock.read(session.current?.timer, now);
  const seconds = Math.floor(sessionTime.active_ms / 1000);
  const conflict = activeDocument && ws.conflicts[activeDocument.id];

  const guidedInFlight = useRef(false);
  const guidedRetry = useRef<{ key: string; id: string } | null>(null);
  async function generateGuided(requested: GuidedGeneration) {
    if (!ws.user?.ai_access || !activeDocument || !editor || aiBusy || guidedInFlight.current || documentBusy || contextSaving || !projects.ready || aiProjectLinkPending) throw Error("Wait for the editor and AI context to finish loading.");
    guidedInFlight.current = true;setAiBusy(true);
    const request = ++aiRequest.current, owner = ws.user.id, id = activeDocument.id;
    try {
      if (!(await ws.flushWrites()) || !(await projects.flush())) throw Error("Save and sync your writing before using AI. Manual sessions remain available.");
      if (request !== aiRequest.current || ownerRef.current !== owner || draftRef.current?.id !== id) throw Error("The document or AI context changed. Please try again.");
      const share = sharesCurrentDraft(contextScope, selectedResources, id) && documentContextIncludesProject(draftRef.current!, suggestionProject, projects.ids("document", id));
      const parts: string[] = [];
      if (requested.adaptive && share && session.current?.document_id === id) editor.state.doc.descendants(node => {
        if (node.isBlock) parts.push("\n");
        if (node.isText && node.marks.some(mark => mark.type.name === "sessionCredit" && mark.attrs.session === session.current?.id && mark.attrs.kind === "typed")) parts.push(node.text || "");
      });
      const { adaptive, ...guided } = requested;
      const payload = { expected_user_id: owner, document_id: id, project_id: suggestionProject, context_scope: contextScope, selected_resources: selectedResources,
        action: adaptive ? "session_continue" : "session_direction", consent: true, language,
        current_text: share ? editor.getText({blockSeparator:"\n"}).slice(-6000) : "",
        guided_session: { ...guided, session_text: share ? parts.join("").slice(-4000) : "" } };
      const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(payload)));
      const key = Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
      const recoveryKey = `uno-guided-request:${owner}:${id}`;
      if (guidedRetry.current?.key !== key) {
        let saved: {key:string;id:string}|null = null;
        try { saved = JSON.parse(localStorage.getItem(recoveryKey)||"null"); } catch { /* A corrupt recovery token cannot be reused. */ }
        guidedRetry.current = saved?.key===key && typeof saved.id==='string' ? saved : {key,id:crypto.randomUUID()};
      }
      // Persist only a fingerprint and idempotency token, never document text.
      localStorage.setItem(recoveryKey,JSON.stringify(guidedRetry.current));
      if (request !== aiRequest.current || ownerRef.current !== owner || draftRef.current?.id !== id) throw Error("The document or AI context changed. Please try again.");
      const result = await apiPost<{items:AssistantItem[]}>("/workspace/assistant", {...payload,request_id:guidedRetry.current.id});
      if (request !== aiRequest.current || ownerRef.current !== owner || draftRef.current?.id !== id) throw Error("The document or AI context changed. Please try again.");
      const item = result.items[0];
      if (!item || !validGuidedDirection(item.guided_direction)) throw Error("The writing direction could not be validated. You can still write manually.");
      // Keep the last token until the next distinct request. A crash before
      // the panel persists its result can replay without consuming credit twice.
      guidedRetry.current = null;
      return {title:item.title,text:item.text,guided_direction:item.guided_direction};
    } catch (error) { throw Error(editorError(error)); }
    finally { guidedInFlight.current = false;if(request === aiRequest.current)setAiBusy(false);if(ownerRef.current===owner)void aiUsage.refetch(); }
  }
  async function generate() {
    if (!ws.user || !activeDocument || !editor || !consent || aiBusy || guidedInFlight.current || documentBusy || contextSaving || !projects.ready || aiProjectLinkPending) return;
    const request = ++aiRequest.current;
    const owner = ws.user.id,
      id = activeDocument.id;
    aiOwner.current = owner;
    setAiBusy(true);
    setAiError("");
    setAiItems([]);
    try {
      if (!(await ws.flushWrites()) || !(await projects.flush()))
        throw Error("Save and sync your writing before using AI.");
      if (
        request !== aiRequest.current ||
        ownerRef.current !== owner ||
        draftRef.current?.id !== id
      )
        return;
      const shareDraft = sharesCurrentDraft(contextScope,selectedResources,id)
        && documentContextIncludesProject(draftRef.current!, suggestionProject, projects.ids("document", id));
      const progressTime = Date.now();
      const result = await apiPost<{ items: AssistantItem[] }>(
        "/workspace/assistant",
        {
          expected_user_id: owner,
          document_id: id,
          project_id: suggestionProject,
          context_scope: contextScope,
          selected_resources: selectedResources,
          action,
          consent,
          current_text: shareDraft
            ? editor.getText({ blockSeparator: "\n" })
            : "",
          request_id: crypto.randomUUID(),
          language,
          writing_progress: writingProgress.snapshot(
            goal,
            accountSummary?.dailyWordCount ??
              writingProgress.total(progressSessions, progressTime, timeZone),
            timeZone,
            progressTime,
          ),
        },
      );
      if (
        request !== aiRequest.current ||
        ownerRef.current !== owner ||
        draftRef.current?.id !== id
      )
        return;
      setAiItems(result.items);
    } catch (failure) {
      if (
        request === aiRequest.current &&
        ownerRef.current === owner &&
        draftRef.current?.id === id
      )
        setAiError(editorError(failure));
    } finally {
      if (ownerRef.current === owner) void aiUsage.refetch();
      if (request === aiRequest.current) setAiBusy(false);
    }
  }
  function anotherPrompt() {
    const themes = profile?.ai_preferences?.prompt_themes;
    const picked = prompts.pickPrompt(
      Array.isArray(themes) && themes.length ? themes : ["ideas"],
      language,
      quickHistory,
    );
    setQuickPrompt(picked.text);
    window.dispatchEvent(
      new CustomEvent("unoword-tour-action", { detail: "suggestion_explored" }),
    );
    setQuickHistory((all) => [picked.id, ...all].slice(0, 12));
  }
  async function importFile(file: File) {
    const owner = ownerRef.current, scope = importScope.current;
    if (!owner || !editor || importBusy || documentBusy) return;
    const request = ++importRequest.current;
    setImportBusy(true); setImportPreview(null);
    try {
      if (file.size > 5 * 1024 * 1024) throw new ApiError(413, {});
      let result: ImportPreview;
      if (/\.(txt|md|markdown)$/i.test(file.name)) result = await importTextFile(file, editor);
      else if (/\.docx$/i.test(file.name)) {
        importAbort.current = new AbortController();
        const form = new FormData(); form.append("file", file);
        const response = await fetch("/api/workspace/import", { method: "POST", body: form, signal: importAbort.current.signal });
        if (!response.ok) throw new ApiError(response.status, await response.json());
        const parsed = await response.json();
        result = { title: parsed.title, content: validateImportedDocument(parsed.content, editor), warnings: parsed.warnings || ["docx_compatibility"] };
      } else throw Error("unsupported_import_format");
      if (ownerRef.current !== owner || importScope.current !== scope || request !== importRequest.current) return;
      setImportPreview(result);
    } catch (failure) {
      const detail = failure instanceof ApiError ? (failure.body as { detail?: string })?.detail : failure instanceof Error ? failure.message : "";
      if (ownerRef.current === owner && importScope.current === scope && request === importRequest.current)
        ws.setError(detail === "invalid_document_table" ? (language === "es" ? "No se puede conservar la estructura de esta tabla. Simplifica las tablas anidadas o irregulares e inténtalo de nuevo." : "This table structure cannot be preserved. Simplify nested or irregular tables and import again.") :(language === "es" ? "No se pudo importar el archivo. Usa TXT/Markdown UTF-8 o un DOCX compatible, dentro de los límites del documento." : "This file could not be imported. Use UTF-8 TXT/Markdown or a supported DOCX within the document limits."));
    } finally { if (request === importRequest.current) setImportBusy(false); }
  }
  async function confirmImport(title: string) {
    if (!importPreview || importBusy || documentBusy) return;
    const preview = importPreview, scope = importScope.current, request = importRequest.current;
    setImportBusy(true);
    try {
      if (!(await ws.flushWrites(!ws.online))) return;
      if (scope !== importScope.current || request !== importRequest.current) return;
      const created = await createDocument(title, { content: preview.content, plain_text: toPlain(preview.content) });
      if (created && scope === importScope.current && request === importRequest.current) { setImportPreview(null); setFilter("active"); }
    } finally { if (request === importRequest.current) setImportBusy(false); }
  }
  function closeImageDialog() {
    imageRequest.current++;
    setImageOpen(false);
    setImageFile(null);
    setImageAlt("");
    setImageError("");
    setImageBusy(false);
    imagePosition.current = null;
    if (imageFileInput.current) imageFileInput.current.value = "";
  }
  function openImageDialog() {
    if (
      !editor?.isEditable ||
      !draftRef.current ||
      !ws.user ||
      loadedDocument.current !== draftRef.current.id
    )
      return;
    imagePosition.current = {
      owner: ws.user.id,
      documentId: draftRef.current.id,
      bookmark: editor.state.selection.getBookmark(),
    };
    setImageFile(null);
    setImageAlt("");
    setImageError("");
    setImageOpen(true);
  }
  async function insertDocumentImage() {
    if (!imageFile || !editor || imageBusy || !imagePosition.current) return;
    const request = ++imageRequest.current,
      position = imagePosition.current;
    setImageBusy(true);
    setImageError("");
    try {
      const image = await prepareDocumentImage(imageFile);
      if (request !== imageRequest.current) return;
      const doc = draftRef.current;
      if (
        position.owner !== ownerRef.current ||
        position.documentId !== doc?.id ||
        doc.status !== "active" ||
        doc.completion_status === "completed" ||
        !editor.isEditable
      )
        throw new Error("image_document_changed");
      const selection = position.bookmark.resolve(editor.state.doc);
      const resolved = editor.state.doc.resolve(selection.to);
      // Images are blocks: keep the current paragraph's writing intact rather
      // than splitting a word or replacing selected text.
      const insertion =
        resolved.depth > 0 && resolved.parent.isTextblock
          ? resolved.after(resolved.depth)
          : selection.to;
      const node = {
        type: "image",
        attrs: { ...image, alt: imageAlt, title: null },
      };
      const candidate = {
        ...editor.getJSON(),
        content: [...(editor.getJSON().content || []), node],
      };
      if (!imageDocumentFits(candidate))
        throw new Error("image_document_limit");
      const inserted = editor
        .chain()
        .focus()
        .command(({ tr }) => {
          tr.setMeta("unoImageInsertion", true);
          return true;
        })
        .insertContentAt(insertion, node)
        .run();
      if (!inserted) throw new Error("image_document_changed");
      closeImageDialog();
    } catch (error) {
      if (request !== imageRequest.current) return;
      const code = error instanceof Error ? error.message : "image_invalid";
      setImageError(
        t(
          code === "image_format"
            ? "Choose a PNG, JPEG or WebP image."
            : code === "image_too_large"
              ? "Choose an image smaller than 10 MB."
              : code === "image_document_limit"
                ? "The image would exceed this document’s size limit. Try a smaller image or another document."
                : code === "image_document_changed"
                  ? "The document changed while preparing the image. Open your draft and try again."
                  : "This image could not be opened. Try another image.",
        ),
      );
      setImageBusy(false);
    }
  }
  async function copyDocumentPart(part: "title" | "subtitle" | "body") {
    const document = draftRef.current;
    if (!document || !editor || copyBusy) return;
    const owner = ownerRef.current;
    const text =
      part === "title"
        ? document.title
        : part === "subtitle"
          ? documentSubtitle(document.content)
          : editor.getText({ blockSeparator: "\n\n" });
    if (!text && (part !== "body" || !containsDocumentImage(editor.getJSON())))
      return;
    setCopyBusy(true);
    setCopyResult(null);
    try {
      await copyWriting(
        text,
        part === "body" ? DOMPurify.sanitize(editor.getHTML()) : undefined,
      );
      if (ownerRef.current === owner && draftRef.current?.id === document.id)
        setCopyResult({
          documentId: document.id,
          part,
          message: {
            title: "Title copied",
            subtitle: "Subtitle copied",
            body: "Body copied",
          }[part],
        });
    } catch {
      if (ownerRef.current === owner && draftRef.current?.id === document.id)
        setCopyResult({
          documentId: document.id,
          part: "error",
          message: "Could not copy. Select the text and copy it manually.",
        });
    } finally {
      setCopyBusy(false);
    }
  }
  function copyButton(part: "title" | "subtitle" | "body", empty: boolean) {
    const label = {
      title: "Copy title",
      subtitle: "Copy subtitle",
      body: "Copy body",
    }[part];
    return (
      <button
        type="button"
        className="uw-editor-copy"
        title={t(label)}
        aria-label={t(label)}
        disabled={
          copyBusy ||
          empty ||
          (part === "body" &&
            (!editor || loadedDocument.current !== activeDocument?.id))
        }
        onClick={() => void copyDocumentPart(part)}
      >
        {copyResult &&
        copyResult.documentId === activeDocument?.id &&
        copyResult.part === part ? (
          <Check size={16} />
        ) : (
          <Copy size={16} />
        )}
        <span className="uw-sr-only">
          {t(label)}
        </span>
      </button>
    );
  }
  async function exportFile(format: string) {
    if (!activeDocument || !editor || exportBusy) return;
    const owner = ownerRef.current, id = activeDocument.id, title = activeDocument.title, content = editor.getJSON();
    const request = ++exportRequest.current; setExportBusy(true);
    try {
      // Text and Markdown exports use the latest editor content, including offline edits.
      let blob: Blob;
      if (format === "txt")
        blob = new Blob(
          [
            (documentSubtitle(editor.getJSON())
              ? documentSubtitle(editor.getJSON()) + "\n\n"
              : "") + editor.getText({ blockSeparator: "\n\n" }),
          ],
          {
            type: "text/plain;charset=utf-8",
          },
        );
      else if (format === "md") {
        blob = new Blob([exportMarkdown(content)], {
          type: "text/markdown;charset=utf-8",
        });
      } else {
        // Export unsynced content directly: do not accidentally export an older cloud revision.
        const response = await fetch(`/api/workspace/export/${format}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expected_user_id: ws.user!.id,
            title,
            content,
          }),
        });
        if (!response.ok)
          throw new ApiError(response.status, await response.json());
        blob = await response.blob();
      }
      if (ownerRef.current !== owner || draftRef.current?.id !== id || request !== exportRequest.current) return;
      const url = URL.createObjectURL(blob),
        anchor = document.createElement("a");
      anchor.href = url;
      const filename =
        Array.from(title)
          .map((character) =>
            '<>:"/\\|?*'.includes(character) || character.codePointAt(0)! < 32
              ? "_"
              : character,
          )
          .join("") || "document";
      anchor.download = `${filename}.${format}`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      if (ownerRef.current === owner && request === exportRequest.current) ws.setError(editorError(failure));
    } finally { if (request === exportRequest.current) setExportBusy(false); }
  }
  async function saveProfile() {
    if (!profile || !ws.user) return;
    const owner = ws.user.id;
    setProfileBusy(true);
    try {
      const changes = Object.fromEntries(
        profileFields.map(([key, _label, list]) => [
          key,
          list
            ? (profileEdits[key] || "")
                .split(/[,\n]/)
                .map((value) => value.trim())
                .filter(Boolean)
            : profileEdits[key] || "",
        ]),
      );
      const saved = await apiPut<Profile>("/ai/profile", {
        ...profile,
        ...changes,
        ai_preferences: {
          ...profile.ai_preferences,
          prompt_themes: (profileEdits.prompt_themes || "")
            .split(/[,\n]/)
            .map((value) => value.trim())
            .filter(Boolean),
        },
        expected_user_id: owner,
      });
      if (ownerRef.current === owner) {
        setProfile(saved);
        setProfileOpen(false);
      }
    } catch (failure) {
      ws.setError(editorError(failure));
    } finally {
      setProfileBusy(false);
    }
  }
  async function openSources() {
    if (!ws.user) return;
    const owner = ws.user.id;
    setSourcesOpen(!sourcesOpen);
    try {
      const items = await apiGet<Source[]>("/workspace/sources");
      if (ownerRef.current === owner) setSources(items);
    } catch (failure) {
      setAiError(editorError(failure));
    }
  }
  function toolbarButton(
    label: string,
    icon: React.ReactNode,
    run: () => void,
    selected = false,
  ) {
    return (
      <button
        type="button"
        disabled={
          activeDocument?.status !== "active" ||
          activeDocument?.completion_status === "completed" ||
          ws.completionBusy ||
          (Boolean(editor?.isActive("image")) && ["Bullet list", "Numbered list", "Checklist", "Lista de tareas", "Blockquote", "Divider"].includes(label))
        }
        aria-label={label}
        title={label}
        aria-pressed={selected}
        onMouseDown={(event) => event.preventDefault()}
        onClick={run}
      >
        {icon}
      </button>
    );
  }

  if (ws.loading)
    return (
      <main className="uw-writing-gate" role="status">
        Opening your writing space…
      </main>
    );
  if (!ws.user)
    return (
      <main className="uw-writing-gate">
        <Brand />
        <h1>{t("Sign in to write")}</h1>
        <p>
          {t(
            "Your documents belong to your account. Sign in to open your writing space.",
          )}
        </p>
        {ws.error && <p role="alert">{ws.error}</p>}
        <Link to={recoveryPath("/account?next=%2Feditor")}>
          {t("Sign in to write")} <ArrowRight size={16} />
        </Link>
        <Link to="/">UnoWord</Link>
      </main>
    );

  if (!ws.user.ai_access)
    return (
      <main className="uw-writing-gate">
        <Brand />
        <h1>{t("Unlock Your Writing Space")}</h1>
        <p>
          {t(
            "Create, format, and organize your writing in one dedicated workspace with UnoWord Pro. Your saved writing is preserved.",
          )}
        </p>
        <WritingRecovery owner={ws.user.id} />
        <Link to="/account?plan=pro">
          {t("Unlock UnoWord Pro")} <ArrowRight size={16} />
        </Link>
        <Link to="/account?plan=pro">{t("View Plans")}</Link>
      </main>
    );

  const es = language === "es";
  const showCurrent = desktop && activeDocument && !filtered.some(row => row.id === activeDocument.id);
  const assistantContext = right && (
    <div className="uw-assistant-context" hidden={desktop && assistantMode === "prompts"}>
      <label className="uw-suggestion-project">{language === "es" ? "Sugerencia para" : "Suggestion for"}
        <select aria-label={language === "es" ? "Proyecto de la sugerencia" : "Suggestion project"}
          value={suggestionProject || ""} disabled={!projects.ready || aiBusy || aiProjectLinkPending}
          onChange={event => setSuggestionProject(event.target.value || null)}>
          <option value="">{aiProjectLinkPending ? (language === "es" ? "Abriendo proyecto…" : "Opening project…") : (language === "es" ? "Escritura general" : "General writing")}</option>
          {projects.state?.projects.filter(project => project.status !== "archived").map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
      </label>
      <button type="button" className="uw-ai-project-manage" onClick={() => setProjectOpen(true)}>{language === "es" ? "Gestionar proyectos de IA" : "Manage AI projects"}</button>
      {activeDocument && <DocumentAIContext key={`${userId}:${activeDocument.id}`} document={activeDocument}
        projects={projects.state?.projects || []} assigned={activeDocument.ai_context_project_ids ?? projects.ids("document", activeDocument.id)}
        ready={projects.ready && ws.online && !documentBusy} spanish={language === "es"} onSave={saveDocumentAIContext} />}
      <details className="uw-ai-context-options" data-ai-context-options>
        <summary>{language === "es" ? "Más opciones de contexto" : "More context options"}</summary>
        <ProjectControls contextOnly workspace={projects} active={suggestionProject} scope={contextScope}
          selected={selectedResources} busy={documentBusy} theme={theme} language={language}
          onSwitch={setSuggestionProject} onScope={setContextScope} onSelected={setSelectedResources} onManage={() => setProjectOpen(true)} />
      </details>
    </div>
  );
  function reviewContext() {
    const options = assistantRef.current?.querySelector<HTMLDetailsElement>('[data-ai-context-options]');
    if (options) {
      options.open = true;
      options.querySelector<HTMLSelectElement>('select')?.focus();
    }
  }
  function returnToDraft() {
    if (compact) setRight(false);
    editor?.commands.focus();
  }

  return (
    <AppShell user={ws.user} editor ideaDocumentId={activeDocument?.id} ideaBookmark={ideaBookmark} focusMode={focus} beforeNavigate={ws.flushWrites}
      theme={theme === "dark" ? "dark" : "light"} language={language === "es" ? "es" : "en"}>
    <main
      ref={focusRoot}
      onKeyDownCapture={(event) => {
        // ProseMirror consumes Escape. Handle the Focus exit before it reaches
        // the editor, while leaving dialogs and IME candidate dismissal alone.
        if (focus && event.key === "Escape" && !event.nativeEvent.isComposing &&
          event.target instanceof HTMLElement && event.target.closest(".uw-writing-canvas") &&
          !document.querySelector("dialog[open]")) {
          event.preventDefault();
          event.stopPropagation();
          setFocus(false);
        }
      }}
      className={`uw-editor ${focus ? "uw-editor-focus" : ""}${overlayOpen ? " uw-editor-panel-open" : ""}`}
      data-theme={theme}
      data-page-width={pageWidth}
      data-project-state="idle"
      aria-busy={documentBusy || activeDocument?.content_loaded === false}
      lang={language}
      data-testid="writing-workspace"
    >
      <header className="uw-editor-header">
        <div className="uw-editor-header-brand" inert={focus} aria-hidden={focus || undefined}>
          <span className="uw-editor-writing-mark"><PenLine size={19} aria-hidden="true" /></span>
          <span className="uw-editor-workspace-label">
            {t("Your writing space")}
          </span>
        </div>
        <div className="uw-editor-header-actions">
          <span className="uw-editor-save">
            <StudioStatus tone={ws.status==="Not saved on this device" || ws.status.includes("sync paused") ? "error" : ws.online && ws.status==="All changes saved" ? "success" : "pending"}>{t(ws.status)}</StudioStatus>
          </span>
          <div className="uw-editor-header-tools">
          <button
            className="uw-editor-icon"
            data-focus-essential
            title={t("Refresh / retry sync")}
            aria-label={t("Refresh / retry sync")}
            onClick={() => ws.sync()}
          >
            <RefreshCw size={17} />
          </button>
          <button
            className="uw-editor-icon uw-editor-focus-optional" inert={focus} aria-hidden={focus || undefined}
            aria-label={t(theme === "dark" ? "Light theme" : "Dark theme")}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <select
            className="uw-editor-language uw-editor-focus-optional" inert={focus} aria-hidden={focus || undefined}
            aria-label={t("Language")}
            value={language}
            onChange={(event) => {
              setLanguage(event.target.value);
              preferences.change({ language: event.target.value });
            }}
          >
            <option value="en">EN</option>
            <option value="es">ES</option>
          </select>
          <Link className="uw-editor-account uw-editor-focus-optional" inert={focus} aria-hidden={focus || undefined} to={recoveryPath("/account")}>
            {ws.user.email?.slice(0, 1).toUpperCase() || "U"}
            <span className="uw-sr-only">{t("Account")}</span>
          </Link>
          </div>
        </div>
      </header>
      {ws.error && (
        <div className="uw-editor-notice" role="alert">
          <span>{ws.error}</span>
          <button onClick={() => ws.setError("")} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}
      <div className="uw-editor-layout">
        {overlayOpen && <button className="uw-editor-panel-backdrop" tabIndex={-1} aria-label={language==="es"?"Cerrar panel lateral":"Close side panel"} onClick={closePanel} />}
        {(
          <aside
            inert={focus || documentBusy} aria-hidden={focus || undefined}
            ref={libraryRef}
            id="editor-library"
            className={`uw-editor-library ${left ? "is-open" : ""}`}
            aria-label={t("Library")}
            role={compact && left ? "dialog" : undefined}
            aria-modal={compact && left ? true : undefined}
          >
            <div className="uw-editor-sidebar-heading">
              <span>{t("Library")}</span>
              <button type="button" className="uw-editor-icon uw-library-density"
                aria-label={language === "es" ? "Lista compacta" : "Compact document list"}
                aria-pressed={compactLibrary}
                title={compactLibrary
                  ? (language === "es" ? "Mostrar vistas previas" : "Show document previews")
                  : (language === "es" ? "Ocultar vistas previas" : "Hide document previews")}
                onClick={() => setCompactLibrary(!compactLibrary)}>
                <ListCollapse size={17} aria-hidden="true" />
              </button>
              <button
                className="uw-editor-icon uw-mobile-only"
                onClick={() => setLeft(false)}
                aria-label={t("Close library")}
              >
                <X size={18} />
              </button>
            </div>
            <button
              className="uw-editor-primary"
              disabled={!documentReady.current || documentBusy}
              onClick={() => {
                void createDocument(t("Untitled"));
                setFilter("active");
                if(compact)setLeft(false);
              }}
            >
              <Plus size={17} />
              {t("New document")}
            </button>
            <div className="uw-project-actions">
              <button type="button" onClick={openWritingProfile}>
                {t("My Writing Profile")}
              </button>
            </div>
            <div className="uw-editor-search">
              <Search size={16} />
              <input
                ref={librarySearch}
                value={search}
                onKeyDown={event => {
                  if (desktop && event.key === "Escape" && search) {
                    event.preventDefault();
                    setSearch("");
                  }
                }}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("Search your writing")}
                aria-label={t("Search your writing")}
              />
              {desktop && search && <button type="button" aria-label={es ? "Borrar búsqueda" : "Clear search"}
                onClick={() => { setSearch(""); librarySearch.current?.focus(); }}><X size={15} /></button>}
            </div>
            <nav className="uw-editor-filters" aria-label={es ? "Filtros de documentos" : "Document filters"}>
              {[
                [
                  "active",
                  "All documents",
                  <FileText key="active" size={16} />,
                ],
                ["favorites", "Favorites", <Star key="favorites" size={16} />],
                ["archived", "Archive", <Archive key="archived" size={16} />],
                ["trashed", "Trash", <Trash2 key="trashed" size={16} />],
              ].map(([value, label, icon]) => (
                <button
                  key={value as string}
                  aria-current={filter === value ? "page" : undefined}
                  onClick={() => setFilter(value as string)}
                >
                  {icon}
                  {t(label as string)}
                  <span>{library.counts.get(value as string) || 0}</span>
                </button>
              ))}
            </nav>
            {filter === "trashed" && (
              <button
                className="uw-editor-empty-trash"
                disabled={
                  !ws.online ||
                  ws.trashBusy ||
                  ws.completionBusy ||
                  !ws.documents.some((d) => d.status === "trashed")
                }
                onClick={() =>
                  setTrashSelection(
                    ws.documents
                      .filter((d) => d.status === "trashed")
                      .map((d) => d.id),
                  )
                }
              >
                <Trash2 size={15} />
                {t("Empty Trash")}
              </button>
            )}
            {filter === "trashed" && trashNotice && (
              <p role="status">{t("Trash emptied.")}</p>
            )}
            <div className="uw-library-controls">
              <label className="uw-editor-completion-filter">
                {desktop ? (es ? "Estado" : "Status") : t("Completion status")}
                <select
                  aria-label={t("Completion status")}
                  value={completionFilter}
                  onChange={(event) => setCompletionFilter(event.target.value)}
                >
                  <option value="all">{desktop ? (es ? "Todos" : "All") : t("All documents")}</option>
                  <option value="draft">{t("Drafts")}</option>
                  <option value="completed">{t("Completed")}</option>
                </select>
              </label>
              {desktop && <label className="uw-library-sort">
                <span><ArrowDownUp size={12} />{es ? "Ordenar" : "Sort by"}</span>
                <select aria-label={es ? "Ordenar documentos" : "Sort documents"} value={library.order}
                  onChange={event => library.sort(event.target.value as typeof library.order)}>
                  <option value="edited">{es ? "Editados" : "Last edited"}</option>
                  <option value="created">{es ? "Nuevos" : "Newest"}</option>
                  <option value="title">{es ? "Título" : "Title A–Z"}</option>
                </select>
              </label>}
            </div>
            <div className="uw-editor-folder-heading">
              {desktop && ws.folders.length > 0 ?
                <button type="button" className="uw-folder-toggle" aria-expanded={library.foldersOpen}
                  onClick={() => library.setFoldersOpen(!library.foldersOpen)}>
                  <ChevronRight size={14} />{t("Folders")} ({ws.folders.length})
                </button> : <span>{t("Folders")}</span>}
              <button
                className="uw-editor-icon"
                onClick={() => {
                  setFolderError("");
                  setRenameFolderId(null);
                  library.setFoldersOpen(true);
                  setFolderName("");
                  setNewFolderOpen(true);
                }}
                aria-label={t("New folder")}
              >
                <FolderPlus size={16} />
              </button>
            </div>
            <div className="uw-library-folders">
              {(!desktop || library.foldersOpen) && ws.folders.map((folder) => (
                <div className="uw-editor-folder-row" key={folder.id}>
                  <button
                    className="uw-editor-folder"
                    aria-pressed={filter === `folder:${folder.id}`}
                    onClick={() => setFilter(`folder:${folder.id}`)}
                  >
                    {desktop ? <Folder size={15} /> : <span aria-hidden="true">▱</span>}
                    <span className="uw-editor-folder-name">{folder.name}</span>
                    {desktop && <small aria-hidden="true">{library.counts.get("folder:" + folder.id) || 0}</small>}
                  </button>
                  <details className="uw-editor-folder-menu" onKeyDown={event => {
                    if (event.key === "Escape" && event.currentTarget.open) {
                      event.preventDefault(); event.stopPropagation(); event.currentTarget.open = false;
                      event.currentTarget.querySelector("summary")?.focus();
                    }
                  }}>
                    <summary aria-label={`${language === "es" ? "Opciones de carpeta" : "Folder options"}: ${folder.name}`}><span aria-hidden="true">⋯</span></summary>
                    <button
                      type="button"
                      disabled={!ws.online || folderBusy}
                      onClick={event => {
                        event.currentTarget.closest("details")?.removeAttribute("open");
                        setRenameFolderId(folder.id);
                        setFolderName(folder.name);
                        setFolderError("");
                        setNewFolderOpen(true);
                      }}
                    >
                      {language === "es" ? "Renombrar" : "Rename"}
                    </button>
                  </details>
                </div>
              ))}
            </div>
            {desktop && <div className="uw-library-results">
              <span role="status">{library.searching ? (es ? "Buscando…" : "Searching…")
                : library.partial ? (es ? "En el dispositivo" : "On device")
                : filter.startsWith("folder:") ? ws.folders.find(f => f.id === filter.slice(7))?.name
                : library.query ? (es ? "Resultados" : "Results") : (es ? "Documentos" : "Documents")} · {filtered.length}</span>
              {showCurrent && <button type="button" onClick={() => {
                library.reset(activeDocument.status);
                requestAnimationFrame(() => libraryList.current?.querySelector('[aria-current]')?.scrollIntoView({block:"nearest"}));
              }}>{es ? "Ver actual" : "Show current"}</button>}
            </div>}
            <div ref={libraryList} role="group" className="uw-editor-document-list" data-compact={compactLibrary} aria-label={es ? "Documentos" : "Documents"}>
              {filtered.map((d) => (
                <div key={d.id} className="uw-editor-library-item">
                  <button
                    className="uw-editor-document"
                    key={d.id}
                    aria-current={d.id === ws.selected ? "page" : undefined}
                    onClick={() => {
                      ws.setSelected(d.id);
                      updateDraftLink(d.status === "active" ? d.id : null);
                      if(compact)setLeft(false);
                    }}
                  >
                    <span>
                      {d.favorite ? <Star size={14} /> : <FileText size={14} />}
                      <strong>{d.title}</strong>
                      {d.dirty && <i aria-label="Unsynced changes" />}
                    </span>
                    {(!desktop || d.content_loaded !== false) && <small className="uw-document-excerpt">
                      {documentSubtitle(d.content) && desktop ? documentSubtitle(d.content) :
                        d.plain_text.trim().slice(0, 65) || t("A little space for your next idea.")}
                    </small>}
                    <small className="uw-editor-completion-badge">
                      {d.completion_status === "completed" && (
                        <CheckCircle2 size={12} />
                      )}
                      {t(
                        d.completion_status === "completed"
                          ? "Completed"
                          : "Draft",
                      )}
                    </small>
                    <time dateTime={d.updated_at}>
                      {new Date(d.updated_at).toLocaleDateString(language)}
                    </time>
                  </button>
                </div>
              ))}
              {!filtered.length && (!desktop || !library.searching) && (
                <p className="uw-editor-muted">
                  {t(
                    library.query || completionFilter !== "all"
                      ? "No matching documents."
                      : "No documents here yet.",
                  )}
                  {desktop && (library.query || completionFilter !== "all" || filter !== "active") &&
                    <button className="uw-library-reset" type="button" onClick={() => library.reset()}>
                      {es ? "Ver todos los documentos" : "Show all documents"}
                    </button>}
                </p>
              )}
            </div>
            {ws.recovery.length > 0 && (
              <details className="uw-editor-recovery">
                <summary>
                  {t("Recovered drafts")} ({ws.recovery.length})
                </summary>
                {ws.recovery.map((d) => (
                  <button
                    disabled={!documentReady.current || documentBusy}
                    key={`${d.tab_id}:${d.id}`}
                    onClick={async () => {
                      const recovered = await createDocument(`${d.title} (recovered)`, {
                        content: d.content,
                        plain_text: d.plain_text,
                      });
                      if (!recovered) return;
                      await cacheDelete(
                        recovered.user_id,
                        "draft",
                        `${d.tab_id}:${d.id}`,
                      );
                      ws.setRecovery((all) =>
                        all.filter((other) => other !== d),
                      );
                    }}
                  >
                    {t("Recover as a new document")}: {d.title}
                  </button>
                ))}
              </details>
            )}
            <button
              className="uw-editor-import"
              disabled={importBusy || documentBusy}
              onClick={() => importInput.current?.click()}
            >
              <Upload size={16} />
              {importBusy ? (language === "es" ? "Preparando…" : "Preparing…") : t("Import")} TXT, MD, DOCX
            </button>
            <input
              ref={importInput}
              type="file"
              data-testid="document-import"
              accept=".txt,.md,.markdown,.docx"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importFile(file);
                event.target.value = "";
              }}
            />
            <p className="uw-editor-tagline">
              {t("Every idea starts with UnoWord.")}
            </p>
          </aside>
        )}
        <section className="uw-editor-main" aria-label="Writing document">
          <div className="uw-editor-document-bar">
            <div>
              <button
                disabled={documentBusy}
                ref={libraryTrigger}
                className="uw-editor-icon"
                aria-label={t("Open library")}
                aria-expanded={!focus && left}
                aria-controls="editor-library"
                onClick={toggleLibrary}
              >
                <PanelLeft size={18} />
              </button>
              <button type="button" className="uw-editor-icon uw-editor-ideas" disabled={documentBusy}
                aria-haspopup="dialog" aria-label={language === "es" ? "Abrir ideas" : "Open ideas"}
                title="Idea Studio" onPointerDown={event=>{if(event.button===0) event.preventDefault();}}
                onClick={openIdeaDrawer}>
                <Lightbulb size={17} aria-hidden="true" />
                <span>Ideas</span>
              </button>
              <span>{activeDocument?.title || t("Your writing space")}</span>
            </div>
            <div>
              {activeDocument && (
                <>
                  {activeDocument.completion_status === "completed" ? (
                    <button
                      className="uw-editor-complete"
                      aria-label={t("Mark as Draft")}
                      disabled={ws.completionBusy || documentBusy}
                      onClick={() =>
                        void ws.changeCompletion(activeDocument.id, "draft")
                      }
                    >
                      <CheckCircle2 size={16} />
                      <span>{t("Mark as Draft")}</span>
                    </button>
                  ) : (
                    <button
                      className="uw-editor-icon"
                      title={t("Mark Document as Complete")}
                      aria-label={t("Mark Document as Complete")}
                      disabled={
                        ws.completionBusy || documentBusy ||
                        activeDocument.status !== "active" ||
                        activeDocument.content_loaded === false
                      }
                      onClick={() => {
                        if (
                          session.current?.document_id === activeDocument.id &&
                          session.current.timer?.status !== "ended"
                        )
                          setCompletionConfirm(true);
                        else void completeDocument();
                      }}
                    >
                      <CheckCircle2 size={18} />
                    </button>
                  )}
                  <button
                    className="uw-editor-icon"
                    aria-label={t("Favorites")}
                    disabled={documentBusy}
                    aria-pressed={activeDocument.favorite}
                    onClick={() =>
                      ws.update(activeDocument.id, {
                        favorite: !activeDocument.favorite,
                      })
                    }
                  >
                    <Star
                      size={17}
                      fill={activeDocument.favorite ? "currentColor" : "none"}
                    />
                  </button>
                  <div className="uw-editor-focus-optional" inert={focus} aria-hidden={focus || undefined}>
                    <EditorViewMenu width={pageWidth} onChange={setPageWidth} spanish={language === "es"} />
                  </div>
                  <details className="uw-editor-export" onToggle={event => {
                    if (!event.currentTarget.open) return;
                    const menu = event.currentTarget.querySelector<HTMLElement>(":scope > div");
                    const box = event.currentTarget.querySelector("summary")?.getBoundingClientRect();
                    if (menu && box) { Object.assign(menu.style, { position: "fixed", left: `${Math.max(12, Math.min(box.right - 280, innerWidth - 292))}px`, right: "auto", top: `${box.bottom + 8}px`, width: `${Math.min(280, innerWidth - 24)}px`, maxHeight: `${Math.max(80, innerHeight - box.bottom - 24)}px`, overflowY: "auto" }); }
                  }} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.currentTarget.open = false; event.currentTarget.querySelector("summary")?.focus(); } }}>
                    <summary aria-label={t("Export")} aria-busy={exportBusy}>
                      <Download size={17} />
                      <span>{t("Export")}</span>
                    </summary>
                    <div>
                      <p className="uw-export-note">{language === "es" ? "PDF/DOCX conservan el formato compatible y los márgenes. Markdown usa HTML seguro para estilos avanzados; TXT contiene solo texto. PDF usa fuentes incluidas; algunos alfabetos o emoji pueden requerir Imprimir del navegador. Pueden variar diseños Word complejos." : "PDF/DOCX retain supported formatting and margins. Markdown uses safe HTML for advanced styles; TXT is text only. PDF uses bundled fonts; some scripts or emoji may need browser Print. Complex Word layouts can differ."}</p>
                      {exportBusy && <p role="status" className="uw-export-note">{language === "es" ? "Preparando descarga…" : "Preparing download…"}</p>}
                      {["md", "txt", "docx", "pdf"].map((format) => (
                        <button
                          key={format}
                          disabled={exportBusy}
                          onClick={(event) => {
                            event.currentTarget
                              .closest("details")
                              ?.removeAttribute("open");
                            void exportFile(format);
                          }}
                        >
                          {format.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </details>
                </>
              )}
              <button
                className="uw-editor-icon uw-editor-focus-toggle"
                aria-label={t(focus ? "Exit focus mode" : "Enter focus mode")}
                aria-pressed={focus}
                title={t(focus ? "Exit focus mode" : "Enter focus mode") + (focus ? " (Esc)" : "")}
                onPointerDown={(event) => { if (event.button === 0) event.preventDefault(); }}
                onClick={(event) => {
                  if (event.detail === 0) editor?.view.focus();
                  setFocus(!focus);
                }}
              >
                {focus ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
                <span>{focus ? t("Exit focus mode") : language === "es" ? "Enfoque" : "Focus"}</span>
              </button>
              <button
                disabled={documentBusy}
                ref={assistantTrigger}
                className="uw-editor-assistant-toggle"
                aria-label={t("Writing assistant")}
                aria-expanded={!focus && right}
                aria-controls="editor-assistant"
                onClick={toggleAssistant}
              >
                <Sparkles size={16} />
                <span>{t("Writing assistant")}</span>
              </button>
            </div>
          </div>
          {activeDocument?.content_loaded === false ? (
            <div className="uw-editor-empty" role="status">
              Opening document…
            </div>
          ) : activeDocument ? (
            <>
              {(
                <div
                  inert={focus || documentBusy} aria-hidden={focus || undefined}
                  className="uw-editor-toolbar"
                  role="toolbar"
                  aria-label="Text formatting"
                  aria-orientation="horizontal"
                  onKeyDown={event=>{
                    if(!(event.target instanceof HTMLButtonElement) || !["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
                    if(event.target.closest('[popover]'))return;
                    const controls=[...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter(button=>button.getClientRects().length>0&&!button.closest('[popover]'));
                    const index=controls.indexOf(event.target);
                    const next=event.key==="Home"?0:event.key==="End"?controls.length-1:(index+(event.key==="ArrowRight"?1:-1)+controls.length)%controls.length;
                    event.preventDefault();controls[next]?.focus();
                  }}
                  data-version={toolbarVersion}
                >
                  <select
                    aria-label="Heading level"
                    disabled={activeDocument.status !== "active" || activeDocument.completion_status === "completed" || editor?.isActive("image")}
                    value={
                      editor?.getAttributes(editor.isActive("heading") ? "heading" : "paragraph").styleVariant ||
                      (editor?.isActive("heading")
                        ? String(editor.getAttributes("heading").level)
                        : "paragraph")
                    }
                    onChange={(event) => {
                      const level = event.target.value;
                      if (level === "paragraph" || level === "subtitle")
                        editor?.chain().focus().setParagraph().updateAttributes("paragraph", { styleVariant: level === "subtitle" ? "subtitle" : null }).run();
                      else
                        editor?.chain().focus().setHeading({ level: level === "title" ? 1 : Number(level) as 1 | 2 | 3 }).updateAttributes("heading", { styleVariant: level === "title" ? "title" : null }).run();
                    }}
                  >
                    <option value="paragraph">
                      {language === "es" ? "Texto" : "Text"}
                    </option>
                    <option value="title">{language === "es" ? "Título" : "Title"}</option>
                    <option value="subtitle">{language === "es" ? "Subtítulo" : "Subtitle"}</option>
                    <option value="1">{language === "es" ? "Encabezado 1" : "Heading 1"}</option>
                    <option value="2">{language === "es" ? "Encabezado 2" : "Heading 2"}</option>
                    <option value="3">{language === "es" ? "Encabezado 3" : "Heading 3"}</option>
                  </select>
                  {editor && <EditorWritingTools editor={editor} documentId={`${userId}:${activeDocument.id}`} title={activeDocument.title} subtitle={documentSubtitle(activeDocument.content)} focus={focus} busy={documentBusy} spanish={language === "es"} onSave={ws.flushWrites} onFocus={() => setFocus(!focus)} onLink={() => { setLinkHref(editor.getAttributes("link").href || ""); setLinkOpen(true); }} />}
                  {editor && <ImageControls editor={editor} documentId={`${userId}:${activeDocument.id}`} disabled={!editor.isEditable || documentBusy} spanish={language === "es"} />}
                  {editor && <TableControls editor={editor} documentId={`${userId}:${activeDocument.id}`} disabled={!editor.isEditable || documentBusy} spanish={language === "es"} />}
                  {editor && <EditorFormatting editor={editor} documentId={activeDocument.id} disabled={!editor.isEditable || documentBusy} spanish={language === "es"} selectionTools={selectionTools} onSelectionTools={setSelectionTools} />}
                  <span className="uw-toolbar-break" aria-hidden="true" />
                  {toolbarButton(
                    "Bold (Ctrl/⌘ B)",
                    <Bold size={16} />,
                    () => editor?.chain().focus().toggleBold().run(),
                    editor?.isActive("bold"),
                  )}
                  {toolbarButton(
                    "Italic (Ctrl/⌘ I)",
                    <Italic size={16} />,
                    () => editor?.chain().focus().toggleItalic().run(),
                    editor?.isActive("italic"),
                  )}
                  {toolbarButton(
                    "Underline (Ctrl/⌘ U)",
                    <Underline size={16} />,
                    () => editor?.chain().focus().toggleUnderline().run(),
                    editor?.isActive("underline"),
                  )}
                  {toolbarButton(
                    "Strikethrough",
                    <Strikethrough size={16} />,
                    () => editor?.chain().focus().toggleStrike().run(),
                    editor?.isActive("strike"),
                  )}
                  <span />
                  {toolbarButton(
                    "Bullet list",
                    <List size={17} />,
                    () => editor?.chain().focus().toggleBulletList().run(),
                    editor?.isActive("bulletList"),
                  )}
                  {toolbarButton(
                    "Numbered list",
                    <ListOrdered size={17} />,
                    () => editor?.chain().focus().toggleOrderedList().run(),
                    editor?.isActive("orderedList"),
                  )}
                  {toolbarButton(
                    language === "es" ? "Lista de tareas" : "Checklist",
                    <ListChecks size={17} />,
                    () => { editor?.chain().focus().toggleTaskList().run(); },
                    editor?.isActive("taskList"),
                  )}
                  {toolbarButton(
                    "Blockquote",
                    <Quote size={16} />,
                    () => editor?.chain().focus().toggleBlockquote().run(),
                    editor?.isActive("blockquote"),
                  )}
                  {toolbarButton(
                    "Link",
                    <Link2 size={16} />,
                    () => {
                      setLinkHref(editor?.getAttributes("link").href || "");
                      setLinkOpen(true);
                    },
                    editor?.isActive("link"),
                  )}
                  {toolbarButton(
                    t("Add image"),
                    <ImagePlus size={16} />,
                    openImageDialog,
                  )}
                  {toolbarButton("Divider", <Minus size={17} />, () =>
                    editor?.chain().focus().setHorizontalRule().run(),
                  )}
                  <span />
                  {toolbarButton(
                    "Align left",
                    <AlignLeft size={16} />,
                    () => editor?.chain().focus().setTextAlign("left").run(),
                    editor?.isActive({ textAlign: "left" }),
                  )}
                  {toolbarButton(
                    "Align center",
                    <AlignCenter size={16} />,
                    () => editor?.chain().focus().setTextAlign("center").run(),
                    editor?.isActive({ textAlign: "center" }),
                  )}
                  {toolbarButton(
                    "Align right",
                    <AlignRight size={16} />,
                    () => editor?.chain().focus().setTextAlign("right").run(),
                    editor?.isActive({ textAlign: "right" }),
                  )}
                  <span />
                  {toolbarButton("Undo (Ctrl/⌘ Z)", <Undo2 size={16} />, () =>
                    editor?.chain().focus().undo().run(),
                  )}
                  {toolbarButton(
                    "Redo (Ctrl/⌘ Shift Z)",
                    <Redo2 size={16} />,
                    () => editor?.chain().focus().redo().run(),
                  )}
                </div>
              )}
              {conflict && (
                <section className="uw-editor-conflict" role="alert">
                  <h2>{t("Different versions found")}</h2>
                  <div>
                    <section>
                      <strong>{t("Your local draft")}</strong>
                      <p>{activeDocument.plain_text.slice(0, 1500)}</p>
                    </section>
                    <section>
                      <strong>{t("Version saved elsewhere")}</strong>
                      <p>{conflict.plain_text.slice(0, 1500)}</p>
                    </section>
                  </div>
                  <button
                    className="uw-editor-primary"
                    onClick={() =>
                      void resolveWritingConflict(activeDocument.id, true)
                    }
                  >
                    {t("Keep both copies")}
                  </button>
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "Replace this local draft with the cloud version? Export or keep both copies first if you need your edits.",
                        )
                      )
                        void resolveWritingConflict(activeDocument.id, false);
                    }}
                  >
                    {t("Use cloud version")}
                  </button>
                </section>
              )}
              <div ref={paperScroll} className="uw-editor-paper-scroll" inert={documentBusy}>
                <article className="uw-editor-paper" ref={revealPaper} style={typographyStyle(activeDocument?.content.attrs?.typography)}>
                  <div className="uw-editor-heading-field">
                    <textarea
                      ref={titleInput}
                      rows={1}
                      className="uw-editor-title"
                      aria-label={t("Rename document")}
                      value={activeDocument.title}
                      maxLength={300}
                      readOnly={
                        activeDocument.status !== "active" ||
                        activeDocument.completion_status === "completed" ||
                        ws.completionBusy ||
                        documentBusy
                      }
                      onChange={(event) =>
                        ws.update(activeDocument.id, {
                          title: event.target.value,
                        })
                      }
                      placeholder={t("Untitled")}
                    />
                    {copyButton("title", !activeDocument.title)}
                  </div>
                  <div className="uw-editor-heading-field uw-editor-subtitle-field">
                    <textarea
                      ref={subtitleInput}
                      rows={1}
                      className="uw-editor-subtitle"
                      aria-label={t("Subtitle")}
                      value={documentSubtitle(activeDocument.content)}
                      maxLength={500}
                      readOnly={
                        !editor ||
                        loadedDocument.current !== activeDocument.id ||
                        activeDocument.status !== "active" ||
                        activeDocument.completion_status === "completed" ||
                        ws.completionBusy ||
                        documentBusy
                      }
                      placeholder={t("Add a subtitle…")}
                      onChange={(event) =>
                        editor
                          ?.chain()
                          .command(({ tr }) => {
                            tr.setDocAttribute(
                              "subtitle",
                              event.target.value || null,
                            );
                            return true;
                          })
                          .run()
                      }
                    />
                    {copyButton(
                      "subtitle",
                      !documentSubtitle(activeDocument.content),
                    )}
                  </div>
                  {activeDocument.completion_status === "completed" && (
                    <p className="uw-editor-completion-badge">
                      <CheckCircle2 size={15} />
                      {t("Completed")}
                      {activeDocument.completed_at &&
                        ` · ${new Date(activeDocument.completed_at).toLocaleDateString(language)}`}
                    </p>
                  )}
                  <div className="uw-editor-document-info">
                    <div className="uw-editor-document-meta" aria-hidden={focus || undefined}>
                      <span>
                        {t("Modified")}{" "}
                        {new Date(activeDocument.updated_at).toLocaleDateString(
                          language,
                        )}
                      </span>
                      <span>·</span>
                      <span>
                        {t("Created")}{" "}
                        {new Date(activeDocument.created_at).toLocaleDateString(
                          language,
                        )}
                      </span>
                    </div>
                    <div className="uw-editor-body-actions">
                      <span
                        role="status"
                        aria-live="polite"
                        className="uw-editor-copy-status"
                      >
                        {copyResult?.documentId === activeDocument.id
                          ? t(copyResult.message)
                          : ""}
                      </span>
                      {copyButton(
                        "body",
                        !activeDocument.plain_text &&
                          !containsDocumentImage(activeDocument.content),
                      )}
                    </div>
                  </div>
                  <EditorContent editor={editor} />
                  {editor && <SelectionFormatting editor={editor} enabled={selectionTools && !documentBusy && activeDocument.status === "active" && activeDocument.completion_status !== "completed"} spanish={language === "es"} onLink={() => { setLinkHref(editor.getAttributes("link").href || ""); setLinkOpen(true); }} />}
                  {(
                    <div className="uw-editor-document-options" inert={focus} aria-hidden={focus || undefined}>
                      <label>
                        {t("Document folder")}
                        <select
                          value={activeDocument.folder_id || ""}
                          onChange={(event) =>
                            ws.update(activeDocument.id, {
                              folder_id: event.target.value || null,
                            })
                          }
                        >
                          <option value="">{t("No folder")}</option>
                          {ws.folders.map((f) => (
                            <option value={f.id} key={f.id}>
                              {f.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div>
                        <button
                          disabled={!documentReady.current || documentBusy}
                          onClick={() =>
                            void createDocument(
                              `${activeDocument.title} (copy)`,
                              {
                                content: activeDocument.content,
                                plain_text: activeDocument.plain_text,
                                folder_id: activeDocument.folder_id,
                              },
                            )
                          }
                        >
                          <Copy size={14} />
                          {t("Duplicate document")}
                        </button>
                        {activeDocument.status !== "active" ? (
                          <button
                            onClick={() => {
                              ws.update(activeDocument.id, {
                                status: "active",
                              });
                              setFilter("active");
                            }}
                          >
                            {t("Restore document")}
                          </button>
                        ) : (
                          <button
                            onClick={() =>
                              ws.update(activeDocument.id, {
                                status: "archived",
                              })
                            }
                          >
                            <Archive size={14} />
                            {t("Move to archive")}
                          </button>
                        )}
                        {activeDocument.status !== "trashed" && (
                          <button
                            onClick={() => {
                              if (
                                confirm(
                                  language === "es"
                                    ? "¿Mover este documento a la papelera? Puedes restaurarlo después."
                                    : "Move this document to trash? You can restore it later.",
                                )
                              )
                                ws.update(activeDocument.id, {
                                  status: "trashed",
                                  ai_allowed: false,
                                });
                            }}
                          >
                            <Trash2 size={14} />
                            {t("Move to trash")}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              </div>
            </>
          ) : completionNotice ? null : (
            <div className="uw-editor-empty">
              <span className="uw-editor-empty-mark">
                <FileText size={34} />
              </span>
              <p className="uw-editor-eyebrow">
                UnoWord ·{" "}
                {language === "es"
                  ? "TU PRÓXIMO CAPÍTULO"
                  : "YOUR NEXT CHAPTER"}
              </p>
              <h1>{t("Ready for Your Next Idea?")}</h1>
              <RewardsWidget
                owner={ws.user.id}
                language={language}
                celebrate={session.current?.timer?.status !== "active"}
              />
              <p>{t("Every idea starts with UnoWord.")}</p>
              <button
                className="uw-editor-primary"
                disabled={!documentReady.current || documentBusy}
                onClick={() => void createDocument(t("Untitled"))}
              >
                <Plus size={17} />
                {t("Start New Document")}
              </button>
              <p className="uw-editor-empty-note">
                {language === "es"
                  ? "Sin prisa. Sin página perfecta. Solo empieza."
                  : "No rush. No perfect first draft. Just begin."}
              </p>
            </div>
          )}
          {completionNotice && (
            <section className="uw-editor-completion-notice" role="status">
              <CheckCircle2 size={22} />
              <h2>{t("Document Completed!")}</h2>
              <p>
                {t("Your writing has been saved and marked as complete.")}{" "}
                {t("You can find it anytime in your document library.")}
              </p>
              <button
                className="uw-editor-primary"
                disabled={!documentReady.current || documentBusy}
                onClick={() => {
                  setCompletionNotice(false);
                  setCompletionFilter("all");
                  void createDocument(t("Untitled"));
                }}
              >
                {t("Start New Document")}
              </button>
              <button
                onClick={() => {
                  setCompletionNotice(false);
                  setFilter("active");
                  setCompletionFilter("all");
                  setLeft(true);
                }}
              >
                {t("View Document Library")}
              </button>
            </section>
          )}
          {!activeDocument && (
            <button
              className="uw-editor-browse"
              onClick={() => {
                setFilter("active");
                setCompletionFilter("all");
                setLeft(true);
              }}
            >
              {t("Browse Documents")}
            </button>
          )}
          <div className="uw-editor-session-strip">
          {activeDocument && (
            <section
              className="uw-editor-session-controls"
              aria-label={t("Session details")}
              data-session-state={session.current?.timer?.status || "ready"}
            >
              <span role="status">
                {t(
                  session.current?.timer?.status === "paused"
                    ? "Paused"
                    : session.current?.timer?.status === "active"
                      ? "Active"
                      : session.current
                        ? "Ended"
                        : "Ready",
                )}
              </span>
              {session.current?.timer &&
              session.current.timer.status !== "ended" ? (
                <>
                  <button
                    disabled={documentBusy}
                    onClick={() =>
                      changeSessionStatus(
                        session.current?.timer?.status === "paused"
                          ? "active"
                          : "paused",
                      )
                    }
                  >
                    {session.current.timer.status === "paused" ? (
                      <Play size={15} />
                    ) : (
                      <Pause size={15} />
                    )}
                    {t(
                      session.current.timer.status === "paused"
                        ? "Resume Session"
                        : "Pause Session",
                    )}
                  </button>
                  <button disabled={documentBusy} onClick={() => changeSessionStatus("ended")}>
                    <Square size={14} />
                    {t("End Session")}
                  </button>
                </>
              ) : (
                <button
                  disabled={
                    activeDocument.completion_status === "completed" ||
                    activeDocument.status !== "active"
                  }
                  onClick={startEditorSession}
                >
                  <Play size={15} />
                  {t("Start Session")}
                </button>
              )}
              <details>
                <summary>{t("Session details")}</summary>
                <p>
                  {t("Active time")}:{" "}
                  {Math.floor(sessionTime.active_ms / 60000)}m{" "}
                  {Math.floor(sessionTime.active_ms / 1000) % 60}s
                </p>
                <p>
                  {t("Paused time")}:{" "}
                  {Math.floor(sessionTime.paused_ms / 60000)}m{" "}
                  {Math.floor(sessionTime.paused_ms / 1000) % 60}s
                </p>
                <p>
                  {t("Total elapsed time")}:{" "}
                  {Math.floor(sessionTime.elapsed_ms / 60000)}m{" "}
                  {Math.floor(sessionTime.elapsed_ms / 1000) % 60}s
                </p>
              </details>
              {session.current?.timer?.status === "ended" && (
                <p className="uw-editor-session-summary">
                  {language === "es" ? "Resumen de la sesión" : "Session summary"}: {sessionWords}{" "}
                  {language === "es" ? "palabras escritas" : "typed words"} · {t("Active time")}: {Math.floor(sessionTime.active_ms / 60000)}m{" "}
                  {Math.floor(sessionTime.active_ms / 1000) % 60}s
                </p>
              )}
            </section>
          )}
          {(!ws.online || streakQuery.isError) && (
            <p role="status" className="uw-editor-muted">
              {language === "es"
                ? "Los totales de la cuenta muestran la última sincronización. La actividad local se sincronizará al reconectar."
                : "Account totals show the last sync. Local activity will sync when the connection returns."}
            </p>
          )}
          {preferences.status && (
            <p role="status" className="uw-editor-muted">
              {preferences.status}
            </p>
          )}
          <footer
            data-tour="stats"
            className="uw-editor-stats"
            aria-label="Writing statistics"
          >
            <div data-tour="words" title={t("Words in document")}>
              <strong>{totalWords.toLocaleString(language)}</strong>{" "}
              {t("Words in document")}
            </div>
            <div
              data-tour="session"
              title="New typed words only; pasted text is excluded"
            >
              <strong>{sessionWords}</strong> {t("Session words")}
            </div>
            <div className="uw-editor-daily">
              <progress aria-label={language === "es" ? "Meta diaria" : "Daily goal"} max={Math.max(1, goal)} value={todayWords} />
              <strong>
                {todayWords}/{goal}
              </strong>{" "}
              {t("Today")}
            </div>
            <div>
              <strong>{streak}</strong> {t("Streak")}
            </div>
            {!focus && (
              <>
                <div title="Account-wide saved active time; overlapping sessions count once">
                  <strong>
                    {accountSummary
                      ? formatWritingTime(
                          accountSummary.dailyActiveWritingSeconds,
                        )
                      : "—"}
                  </strong>{" "}
                  {language === "es"
                    ? "Tiempo de escritura de hoy"
                    : "Today’s Writing Time"}
                </div>
                <div>
                  <strong>
                    {accountSummary
                      ? formatWritingTime(
                          accountSummary.lifetimeActiveWritingSeconds,
                        )
                      : "—"}
                  </strong>{" "}
                  {language === "es"
                    ? "Tiempo total de escritura"
                    : "Total Writing Time"}
                </div>
                <div>
                  <strong>
                    {String(Math.floor(seconds / 60)).padStart(2, "0")}:
                    {String(seconds % 60).padStart(2, "0")}
                  </strong>{" "}
                  {t("Session time")}
                </div>
                <div>
                  <strong>
                    {seconds > 0
                      ? Math.round(sessionWords / (seconds / 60))
                      : 0}
                  </strong>{" "}
                  {t("words/min")}
                </div>
                <div>
                  <strong>{Math.ceil(totalWords / 200)}</strong> {t("min read")}
                </div>
              </>
            )}
            {!focus && (
              <div>
                <strong>
                  {accountSummary?.lifetimeWordCount ??
                    totalWritten +
                      extensionSessions.reduce(
                        (sum, session) => sum + session.typedWords,
                        0,
                      )}
                </strong>{" "}
                {t("Total written")}
              </div>
            )}
          </footer>
          </div>
        </section>
        {right && (
          <aside
            inert={focus || documentBusy} aria-hidden={focus || undefined}
            ref={assistantRef}
            id="editor-assistant"
            className="uw-editor-assistant"
            aria-label={t("Writing assistant")}
            role={compact ? "dialog" : undefined}
            aria-modal={compact ? true : undefined}
          >
            <div className="uw-editor-sidebar-heading">
              <span>
                <Sparkles size={18} />
                {t("Writing assistant")}
              </span>
              <button
                className="uw-editor-icon"
                onClick={() => setRight(false)}
                aria-label={t("Close assistant")}
              >
                <X size={17} />
              </button>
            </div>
            {desktop && <>
              <AssistantModes mode={assistantMode} spanish={language === "es"} onChange={mode => {
                if (mode === "prompts" && !quickPrompt) anotherPrompt();
                setAssistantMode(mode);
                if (assistantRef.current) assistantRef.current.scrollTop = 0;
              }} />
              {ws.user.ai_access && assistantContext}
              {ws.user.ai_access && assistantMode === "guided" && !activeDocument && <p className="uw-editor-muted">
                {language === "es" ? "Abre o crea un documento para empezar una sesión guiada." : "Open or create a document to start a guided session."}
              </p>}
            </>}
            <div className="uw-assistant-pane" hidden={desktop && assistantMode !== "guided"}>
            {ws.user?.ai_access && activeDocument && <GuidedWritingSession desktop={desktop && assistantMode === "guided"} key={`${userId}:${activeDocument.id}`} owner={userId!} documentId={activeDocument.id}
              currentSession={session.current} sessions={ws.activities.filter(row=>row.document_id===activeDocument.id)} language={language} focus={focus}
              disabled={documentBusy || ws.completionBusy || activeDocument.status!=="active" || activeDocument.completion_status==="completed"}
              suggestionsExhausted={suggestionsExhausted} guidanceExhausted={guidanceExhausted}
              aiDisabled={!ws.online || aiBusy || contextSaving || !projects.ready || aiProjectLinkPending}
              contextKey={JSON.stringify([suggestionProject,contextScope,selectedResources,activeDocument.ai_allowed,activeDocument.ai_context_all_projects,activeDocument.ai_context_project_ids])}
              contextLabel={`${projects.state?.projects.find(p=>p.id===suggestionProject)?.name || (language==='es'?'Escritura general':'General writing')} · ${(language==='es'?{current_project:'Proyecto actual',selected_resources:'Recursos seleccionados',all_projects:'Todos los proyectos',profile_only:'Solo perfil de escritura',none:'Sin contexto de biblioteca'}:{current_project:'Current Project',selected_resources:'Selected Resources',all_projects:'All Projects',profile_only:'Writing Profile Only',none:'No Library Context'})[contextScope]}`}
              onGenerate={generateGuided}
              onStart={()=>{if(session.current?.timer?.status!=="ended")changeSessionStatus("ended");startEditorSession();return session.current?.document_id===activeDocument.id?session.current.id:null;}}
              onStatus={(id,status)=>{if(session.current?.id===id && session.current.document_id===activeDocument.id)changeSessionStatus(status);}}
              draftShared={sharesCurrentDraft(contextScope, selectedResources, activeDocument.id) &&
                documentContextIncludesProject(activeDocument, suggestionProject, projects.ids("document", activeDocument.id))}
              onFocus={returnToDraft} onReview={reviewContext} />}
            </div>
            <div data-tour="prompt" className="uw-editor-prompt" hidden={desktop && assistantMode !== "prompts"}>
              <p className="uw-editor-eyebrow">
                {t("Quick Prompt")} <span>FREE + PRO</span>
              </p>
              <small className="uw-coach-static-note">{language==="es"?"Sin IA · sin créditos":"No AI · no credits"}</small>
              <p>
                {quickPrompt ||
                  t(
                    "Start with a question, follow a thought, see where it takes you.",
                  )}
              </p>
              <button data-tour="prompt-action" onClick={anotherPrompt}>
                <RefreshCw size={14} />
                {t("Another prompt")}
              </button>
            </div>
            {desktop && assistantMode === "prompts" && activeDocument && editor?.isEditable &&
              <button className="uw-editor-primary uw-prompt-return" onClick={returnToDraft}>
                <PenLine size={16} />{language === "es" ? "Volver a escribir" : "Return to writing"}
              </button>}
            <div className="uw-editor-ai-intro" hidden={desktop}>
              <span className="uw-editor-pro">PRO</span>
              <h2>
                {language === "es"
                  ? "Tus ideas. Nuevas posibilidades."
                  : "Your ideas. New possibilities."}
              </h2>
              <p>
                {t(
                  "AI only reads this draft when you ask. Your coach offers questions and directions; every sentence stays yours.",
                )}
              </p>
            </div>
            {ws.user.ai_access ? (
              <>
                {!desktop && <AIUsage usage={usage} language={language} compact />}
                {!desktop && assistantContext}
                <div className="uw-assistant-pane" hidden={desktop && assistantMode !== "suggestions"}>
                <label className="uw-editor-tool-label">
                  {language==="es"?"Elige un modo":"Choose a mode"}
                  <select
                    aria-label="AI writing tool"
                    aria-describedby="editor-coach-mode-description editor-coach-mode-allowance"
                    value={action}
                    disabled={aiBusy}
                    onChange={(event) => {
                      aiRequest.current++;
                      setAiBusy(false);
                      setAction(event.target.value);
                      setAiItems([]);
                    }}
                  >
                    {coachingModes.map(mode=><option key={mode.id} value={mode.id}>{mode.label[language==="es"?1:0]}</option>)}
                  </select>
                </label>
                <p key={action} id="editor-coach-mode-description" className="uw-coach-mode-description">{coachingModes.find(mode=>mode.id===action)?.description[language==="es"?1:0]}</p>
                <p id="editor-coach-mode-allowance" className="uw-coach-allowance">{usage?.legacy_shared?(language==="es"?"Usa 1 solicitud de tu asignación diaria compartida protegida.":"Uses 1 request from your protected shared daily allowance."):usesGuidanceAllowance(action)?(language==="es"?"Usa 1 solicitud de Guía de escritura.":"Uses 1 Writing Guidance request."):(language==="es"?"Usa 1 solicitud de sugerencias para estas alternativas.":"Uses 1 suggestion request for these alternatives.")}</p>
                <CoachingContext scope={contextScope} selected={selectedResources} documentId={activeDocument?.id}
                  draftAllowed={!!activeDocument && documentContextIncludesProject(activeDocument, suggestionProject, projects.ids("document", activeDocument.id))}
                  project={projects.state?.projects.find(project=>project.id===suggestionProject)?.name || (language==="es"?"Escritura general":"General Writing")}
                  language={language} onReview={reviewContext}/>
                <label className="uw-editor-consent">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(event) => setConsent(event.target.checked)}
                  />
                  {activeDocument && sharesCurrentDraft(contextScope,selectedResources,activeDocument.id)
                    && documentContextIncludesProject(activeDocument, suggestionProject, projects.ids("document", activeDocument.id))
                    ? t("Share this draft for this AI request.")
                    : language==="es"?"Permitir esta solicitud de IA con el contexto seleccionado.":"Allow this AI request with the selected context."}
                </label>
                <button
                  className="uw-editor-primary"
                  disabled={
                    !consent || documentBusy || contextSaving || !projects.ready || aiProjectLinkPending ||
                    !activeDocument ||
                    activeDocument.revision === 0 ||
                    ws.documents.some((document) => document.dirty) ||
                    sourceBusy.size > 0 ||
                    aiBusy ||
                    (usesGuidanceAllowance(action) ? guidanceExhausted : suggestionsExhausted) ||
                    !ws.online
                  }
                  onClick={() => void generate()}
                >
                  <Sparkles size={15} />
                  {t(aiBusy ? "Preparing guidance…" : "Generate")}
                </button>
                {aiBusy && (
                  <p className="uw-editor-ai-pending" role="status">
                    <span aria-hidden="true" />{t("Preparing guidance…")}
                  </p>
                )}
                {ws.documents.some((document) => document.dirty) && (
                  <p className="uw-editor-muted">
                    {language === "es"
                      ? "Sincroniza los cambios pendientes antes de usar la IA."
                      : "Sync pending changes before using AI."}
                  </p>
                )}
                {!ws.online && <p>{t("AI needs an internet connection.")}</p>}
                {aiError && (
                  <p className="uw-editor-ai-error" role="alert">
                    {aiError}
                  </p>
                )}
                <div className="uw-editor-ai-results" aria-live="polite" aria-busy={aiBusy}>
                  {aiItems.length > 1 &&
                    aiItems.some((item) => item.writing_task) && (
                      <p className="uw-editor-muted">
                        {language === "es"
                          ? "Elige una dirección. Son alternativas para la misma meta pendiente."
                          : "Choose one direction. These are alternatives for the same remaining goal."}
                      </p>
                    )}
                  {aiItems.map((item, index) => (
                    <article className="uw-coach-result" key={item.id || index}>
                      <span className="uw-coach-result-label">{language==="es"?"Orientación de IA · separada de tu escritura":"AI guidance · separate from your writing"}</span>
                      <h3>{item.title}</h3>
                      <p>{item.text}</p>
                      {item.inspired_by?.length ? (
                        <div
                          className="uw-project-actions"
                          aria-label={
                            language === "es"
                              ? "Fuentes utilizadas"
                              : "Sources used"
                          }
                        >
                          {item.inspired_by.map((source) => (
                            <button
                              type="button"
                              key={source.kind + source.source_id}
                              title={source.kind}
                              onClick={() => void openEvidence(source)}
                            >
                              {source.title}
                            </button>
                          ))}
                        </div>
                      ) : null}
                      <WritingTask
                        task={item.writing_task}
                        owner={ws.user!.id}
                        id={item.id || `${index}`}
                        language={language}
                      />
                      {item.id && <SaveGuidanceButton key={ws.user!.id+":"+item.id} id={item.id} owner={ws.user!.id} online={ws.online} language={language}/>}
                    </article>
                  ))}
                </div>
                </div>
              </>
            ) : (
              <div className="uw-editor-pro-gate">
                <p>{t("Personalized assistance is included in Pro.")}</p>
                <Link to="/account?plan=pro">
                  {t("View plans")}
                  <ArrowRight size={15} />
                </Link>
              </div>
            )}
            {desktop && ws.user.ai_access && assistantMode !== "prompts" && <AIUsage usage={usage} language={language} compact />}
            <div className="uw-editor-personalize">
              <button
                data-tour="profile"
                onClick={() => {
                  openWritingProfile();
                }}
                disabled={!profile}
              >
                <Settings2 size={16} />
                {t("My Writing Profile")}
                <ArrowRight size={14} />
              </button>
              {ws.user.ai_access && (
                <>
                  <button onClick={() => void openSources()}>
                    <FileText size={16} />
                    {t("Writing knowledge")}
                    <ArrowRight size={14} />
                  </button>
                  {sourcesOpen && (
                    <div className="uw-editor-source-list">
                      {sources.map((source) => (
                        <label key={source.id}>
                          <input
                            type="checkbox"
                            checked={source.enabled}
                            disabled={sourceBusy.has(source.id)}
                            onChange={async (event) => {
                              const enabled = event.target.checked,
                                owner = ws.user!.id;
                              setSourceBusy((all) =>
                                new Set(all).add(source.id),
                              );
                              setSources((all) =>
                                all.map((s) =>
                                  s.id === source.id ? { ...s, enabled } : s,
                                ),
                              );
                              try {
                                await apiPatch(
                                  `/workspace/sources/${source.id}`,
                                  { expected_user_id: owner, enabled },
                                );
                                if (ownerRef.current === owner)
                                  setSources((all) =>
                                    all.map((s) =>
                                      s.id === source.id
                                        ? { ...s, enabled }
                                        : s,
                                    ),
                                  );
                              } catch (failure) {
                                if (ownerRef.current === owner)
                                  setSources((all) =>
                                    all.map((s) =>
                                      s.id === source.id
                                        ? { ...s, enabled: !enabled }
                                        : s,
                                    ),
                                  );
                                setAiError(editorError(failure));
                              } finally {
                                setSourceBusy((all) => {
                                  const next = new Set(all);
                                  next.delete(source.id);
                                  return next;
                                });
                              }
                            }}
                          />
                          {source.document_title}
                          {["pending", "processing", "failed"].includes(
                            source.processing_status || "",
                          ) && (
                            <span className="uw-editor-muted">
                              {source.processing_status === "failed"
                                ? language === "es"
                                  ? "No se pudo procesar. Reintenta desde la extensión."
                                  : "Processing failed. Retry from the extension."
                                : `${language === "es" ? "Procesando" : "Processing"} · ${source.processing_progress || 0}%`}
                            </span>
                          )}
                        </label>
                      ))}
                      <p className="uw-editor-muted">
                        {language === "es"
                          ? "Los archivos y sitios web de tu biblioteca de escritura."
                          : "Your existing Writing Library documents and websites. Manage uploads from the extension."}
                      </p>
                    </div>
                  )}
                </>
              )}
              <label data-tour="goal" className="uw-editor-goal">
                {t("Daily goal")}
                <input
                  type="number"
                  min="1"
                  max="1000000"
                  value={goal}
                  onChange={(event) =>
                    saveWritingGoal(Number(event.target.value))
                  }
                />
              </label>
            </div>
          </aside>
        )}
      </div>
      <WritingTour
        key={ws.user.id}
        owner={ws.user.id}
        enabled={ws.user.ai_access && documentReady.current && !documentBusy}
        documentId={activeDocument?.id || null}
        documentIds={ws.documents.map((document) => document.id)}
        select={ws.setSelected}
        create={() =>
          createDocument(
            language === "es" ? "Mi primera frase" : "My first sentence",
          )
        }
        observation={tourObservation}
        words={totalWords}
        sessionActive={session.current?.timer?.status === "active"}
        goal={goal}
        saveGoal={saveWritingGoal}
        openAssistant={step => {
          setAssistantMode(step === "suggestion" ? "prompts" : "suggestions");
          setRight(true);
          setFocus(false);
        }}
      />
      <dialog
        ref={imageDialog}
        aria-label={t("Add image")}
        className="uw-editor-dialog"
        onCancel={closeImageDialog}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void insertDocumentImage();
          }}
        >
          <h2>{t("Add image")}</h2>
          <p>
            {t(
              "PNG, JPEG or WebP · up to 10 MB. Large images are resized automatically.",
            )}
          </p>
          <label>
            {t("Image file")}
            <input
              ref={imageFileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={imageBusy}
              onChange={(event) => {
                const file = event.target.files?.[0] || null;
                setImageFile(file);
                setImageError("");
                if (file)
                  setImageAlt(file.name.replace(/\.[^.]+$/, "").slice(0, 500));
              }}
            />
          </label>
          <label>
            {t("Image description (alt text)")}
            <input
              value={imageAlt}
              maxLength={500}
              disabled={imageBusy}
              onChange={(event) => setImageAlt(event.target.value)}
            />
          </label>
          <p>
            {t(
              "Images save privately with your document and remain available offline.",
            )}
          </p>
          {imageError && <p role="alert">{imageError}</p>}
          <div>
            <button type="button" onClick={closeImageDialog}>
              {t("Cancel")}
            </button>
            <button
              className="uw-editor-primary"
              type="submit"
              disabled={!imageFile || imageBusy}
            >
              {t(imageBusy ? "Preparing image…" : "Insert image")}
            </button>
          </div>
        </form>
      </dialog>
      <DocumentImportReview preview={importPreview} busy={importBusy} spanish={language === "es"} onCancel={() => setImportPreview(null)} onCreate={title => void confirmImport(title)} />
      <dialog
        ref={linkDialog}
        aria-label={language === "es" ? "Añadir enlace" : "Add a link"}
        className="uw-editor-dialog"
        onCancel={() => setLinkOpen(false)}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!linkHref.trim()) editor?.chain().focus().unsetLink().run();
            else {
              try {
                const url = new URL(linkHref);
                if (!["http:", "https:", "mailto:"].includes(url.protocol))
                  throw new Error();
                editor
                  ?.chain()
                  .focus()
                  .extendMarkRange("link")
                  .setLink({ href: url.href })
                  .run();
              } catch {
                ws.setError("Enter a valid HTTPS, HTTP or mailto link.");
                return;
              }
            }
            setLinkOpen(false);
          }}
        >
          <h2>{language === "es" ? "Añadir enlace" : "Add a link"}</h2>
          <label>
            URL
            <input
              autoFocus
              type="text"
              value={linkHref}
              onChange={(event) => setLinkHref(event.target.value)}
              placeholder="https://"
            />
          </label>
          <div>
            <button type="button" onClick={() => setLinkOpen(false)}>
              {t("Cancel")}
            </button>
            <button className="uw-editor-primary" type="submit">
              {language === "es" ? "Guardar enlace" : "Save link"}
            </button>
          </div>
        </form>
      </dialog>
      <dialog
        ref={folderDialog}
        aria-label={renameFolderId ? (language === "es" ? "Renombrar carpeta" : "Rename folder") : t("New folder")}
        className="uw-editor-dialog"
        onCancel={(event) => {
          if (folderBusy) event.preventDefault();
          if (!folderBusy) setNewFolderOpen(false);
        }}
      >
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (folderBusy) return;
            setFolderError("");
            if (!folderName.trim()) {
              setFolderError(
                language === "es"
                  ? "Escribe un nombre para la carpeta."
                  : "Enter a folder name.",
              );
              return;
            }
            setFolderBusy(true);
            try {
              if (renameFolderId) await ws.renameFolder(renameFolderId, folderName);
              else await ws.createFolder(folderName);
              setFolderName("");
              setNewFolderOpen(false);
            } catch {
              setFolderError(
                language === "es"
                  ? "No se pudo guardar la carpeta en este dispositivo. Inténtalo de nuevo."
                  : renameFolderId ? "Could not rename the folder. Check your connection and try again." : "Could not save the folder on this device. Please try again.",
              );
            } finally {
              setFolderBusy(false);
            }
          }}
        >
          <h2>{renameFolderId ? (language === "es" ? "Renombrar carpeta" : "Rename folder") : t("New folder")}</h2>
          {folderError && <p role="alert">{folderError}</p>}
          <label>
            {language === "es" ? "Nombre" : "Name"}
            <input
              autoFocus
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              maxLength={100}
              required
            />
          </label>
          <div>
            <button
              type="button"
              disabled={folderBusy}
              onClick={() => setNewFolderOpen(false)}
            >
              {t("Cancel")}
            </button>
            <button
              className="uw-editor-primary"
              type="submit"
              disabled={folderBusy}
            >
              {renameFolderId ? (folderBusy ? (language === "es" ? "Guardando…" : "Saving…") : (language === "es" ? "Guardar" : "Save")) : t("New folder")}
            </button>
          </div>
        </form>
      </dialog>
      <dialog
        ref={trashDialog}
        aria-label={t("Empty Trash")}
        className="uw-editor-dialog"
        onCancel={() => {
          if (!ws.trashBusy) setTrashSelection(null);
        }}
      >
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (trashSelection && (await ws.emptyTrash(trashSelection))) {
              setTrashSelection(null);
              setTrashNotice(true);
            }
          }}
        >
          <h2>{t("Empty Trash")}</h2>
          <p>
            {language === "es"
              ? `¿Eliminar permanentemente ${trashSelection?.length || 0} documento(s)?`
              : `Permanently delete ${trashSelection?.length || 0} document(s)?`}
          </p>
          <p>
            {language === "es"
              ? "Esta acción no se puede deshacer. Solo se eliminan los documentos que siguen en la papelera. Las sesiones de estos documentos finalizarán; tu actividad y tus rachas se conservarán."
              : "This cannot be undone. Only documents still in Trash are removed. Sessions for those documents will end; your writing activity and streaks stay saved."}
          </p>
          <div>
            <button
              type="button"
              disabled={ws.trashBusy}
              onClick={() => setTrashSelection(null)}
            >
              {t("Cancel")}
            </button>
            <button
              type="submit"
              className="uw-editor-primary"
              disabled={ws.trashBusy}
            >
              {t("Permanently Delete")}
            </button>
          </div>
        </form>
      </dialog>
      <dialog
        ref={completionDialog}
        aria-label={t("Mark Document as Complete")}
        className="uw-editor-dialog"
        onCancel={() => setCompletionConfirm(false)}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void completeDocument();
          }}
        >
          <h2>{t("Mark Document as Complete")}</h2>
          <p>
            {language === "es"
              ? "Este documento tiene una sesión abierta. Puedes guardar y completar el documento y finalizar esta sesión, o seguir escribiendo."
              : "This document has an open writing session. Save and complete it and end this session, or keep writing."}
          </p>
          <div>
            <button
              type="button"
              disabled={ws.completionBusy}
              onClick={() => setCompletionConfirm(false)}
            >
              {t("Keep Writing")}
            </button>
            <button
              className="uw-editor-primary"
              type="submit"
              disabled={ws.completionBusy}
            >
              {t("Complete & End Session")}
            </button>
          </div>
        </form>
      </dialog>
      <dialog
        ref={evidenceDialog}
        className="uw-editor-dialog"
        aria-label={language === "es" ? "Fuente utilizada" : "Source used"}
      >
        <div className="uw-project-dialog-inner">
          <h2>{evidencePreview?.title}</h2>
          <p style={{ whiteSpace: "pre-wrap" }}>{evidencePreview?.text}</p>
          <button
            type="button"
            onClick={() => {
              evidenceDialog.current?.close();
              setEvidencePreview(null);
            }}
          >
            {language === "es" ? "Cerrar" : "Close"}
          </button>
        </div>
      </dialog>
      <dialog
        ref={projectDialog}
        className="uw-editor-dialog uw-project-dialog"
        aria-label={language === "es" ? "Proyectos" : "Projects"}
        onCancel={() => setProjectOpen(false)}
      >
        <div
          className="uw-project-actions"
          style={{ padding: "12px 24px", justifyContent: "space-between" }}
        >
          <strong>{language === "es" ? "Proyectos de IA" : "AI projects"}</strong>
          <button
            type="button"
            onClick={() => setProjectOpen(false)}
            aria-label={
              language === "es" ? "Cerrar proyectos" : "Close projects"
            }
          >
            <X size={18} />
          </button>
        </div>
        <ProjectManager
          workspace={projects}
          active={suggestionProject}
          language={language}
          onOpen={(id) => { setSuggestionProject(id); setProjectOpen(false); }}
        />
      </dialog>
      <dialog
        ref={profileDialog}
        aria-label={t("My Writing Profile")}
        className="uw-editor-dialog uw-editor-profile-dialog"
        onCancel={() => setProfileOpen(false)}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void saveProfile();
          }}
        >
          <h2>{t("My Writing Profile")}</h2>
          <p>
            {language === "es"
              ? "Este es el mismo perfil que usa tu extensión. Los cambios se aplican a futuras sugerencias."
              : "The same profile used by your extension. Changes guide future suggestions."}
          </p>
          {userId && (
            <GuidedWritingProfile
              key={userId}
              owner={userId}
              language={language}
              workspace={projects}
              onSaved={() =>
                void apiGet<Profile>("/ai/profile")
                  .then(setProfile)
                  .catch(() => {})
              }
            />
          )}
          <h3>
            {language === "es"
              ? "Tu perfil de texto libre"
              : "Your free-text profile"}
          </h3>
          {profileFields.map(([key, label]) => (
            <label key={key}>
              {t(label)}
              <textarea
                rows={2}
                value={profileEdits[key] || ""}
                onChange={(event) =>
                  setProfileEdits((value) => ({
                    ...value,
                    [key]: event.target.value,
                  }))
                }
              />
            </label>
          ))}
          <label>
            {language === "es"
              ? "Temas de sugerencias (separados por comas)"
              : "Prompt themes (comma separated)"}
            <input
              value={profileEdits.prompt_themes || ""}
              onChange={(event) =>
                setProfileEdits((value) => ({
                  ...value,
                  prompt_themes: event.target.value,
                }))
              }
            />
          </label>
          <div>
            <button type="button" onClick={() => setProfileOpen(false)}>
              {t("Cancel")}
            </button>
            <button
              className="uw-editor-primary"
              type="submit"
              disabled={profileBusy}
            >
              {t("Save profile")}
            </button>
          </div>
        </form>
      </dialog>
    </main>
    </AppShell>
  );
}
