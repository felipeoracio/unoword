import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { cachePut, cacheDelete, cachedKind } from "@/lib/writing-cache";
import { StudioButton } from "./StudioPrimitives";
import type { Translate } from "./ThoughtCapture";

type Clip = { id: string; idea: string; file: File; transcript: string };
type LocalRecognition = {
  processLocally: boolean;
  lang: string;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onend: () => void;
  onerror: () => void;
  onresult: (event: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void;
};
type Speech = {
  new (): LocalRecognition;
  available?: (options: { langs: string[]; processLocally: true }) => Promise<string>;
};
const kind = "idea-recording";
function stop(r: MediaRecorder) {
  if (r.state !== "inactive") r.stop();
  r.stream.getTracks().forEach((track) => track.stop());
}
export default function VoiceCapture({
  owner,
  idea,
  t,
  es,
  upload,
  busy,
  append,
}: {
  owner: string;
  idea: string;
  t: Translate;
  es: boolean;
  upload: (file: File, id: string) => Promise<boolean>;
  busy: boolean;
  append: (text: string) => void;
}) {
  const [clips, setClips] = useState<Clip[]>([]);
  const [recording, setRecording] = useState(false),
    [starting, setStarting] = useState(false);
  const [message, setMessage] = useState(""),
    [local, available] = useState(false),
    [transcribe, enable] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null),
    mounted = useRef(false);
  const browser = window as Window & { SpeechRecognition?: Speech; webkitSpeechRecognition?: Speech };
  const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  const lang = es ? "es-ES" : "en-US";
  useEffect(() => {
    mounted.current = true;
    let cancel = false;
    void cachedKind<Clip>(owner, kind)
      .then((list) => {
        if (!cancel) setClips(list.filter((c) => c.idea === idea));
      })
      .catch(() => {});
    if (Recognition?.available && "processLocally" in Recognition.prototype) {
      void Recognition.available({ langs: [lang], processLocally: true })
        .then((s) => {
          if (!cancel) available(s === "available");
        })
        .catch(() => {});
    }
    return () => {
      mounted.current = false;
      cancel = true;
      if (recorder.current) stop(recorder.current);
    };
  }, [owner, idea, lang, Recognition]);
  async function begin() {
    if (starting || recorder.current) return;
    setMessage("");
    setStarting(true);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((s) =>
        MediaRecorder.isTypeSupported(s),
      );
      if (!mimeType) throw Error();
      const r = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64000 });
      const blobs: Blob[] = [];
      let finishSpeech: Promise<void> | undefined;
      let bytes = 0,
        transcript = "",
        speech: LocalRecognition | undefined;
      r.ondataavailable = (e) => {
        if (e.data.size) {
          blobs.push(e.data);
          bytes += e.data.size;
          if (bytes > 2700000) stop(r);
        }
      };
      r.onerror = () => {
        setMessage(t("Recording interrupted.", "Grabación interrumpida."));
        stop(r);
      };
      r.start(1000);
      recorder.current = r;
      setRecording(true);
      const timer = setTimeout(() => stop(r), 120000);
      if (transcribe && local && Recognition) {
        const failed = () =>
          setMessage(
            t(
              "On-device transcription unavailable. The recording is separate.",
              "Transcripción local no disponible. La grabación es independiente.",
            ),
          );
        try {
          speech = new Recognition();
          speech.processLocally = true;
          if (!speech.processLocally) throw Error();
          speech.lang = lang;
          speech.continuous = true;
          speech.onerror = failed;
          speech.onresult = (e) => {
            for (let i = e.resultIndex; i < e.results.length; i++) {
              const result = e.results[i];
              if (result.isFinal) transcript += result[0].transcript + " ";
            }
          };
          finishSpeech = new Promise((resolve) => {
            speech!.onend = () => resolve();
          });
          speech.start();
        } catch {
          failed();
        }
      }
      r.onstop = async () => {
        clearTimeout(timer);
        stream?.getTracks().forEach((track) => track.stop());
        try {
          speech?.stop();
        } catch {
          /* already finished */
        }
        // Allow the on-device recognizer to deliver its final words. A stalled
        // recognizer must never prevent reviewing the original recording.
        if (finishSpeech)
          await Promise.race([finishSpeech, new Promise((resolve) => setTimeout(resolve, 1500))]);
        recorder.current = null;
        const suffix = mimeType.split("/")[1].split(";")[0];
        const clip = {
          id: crypto.randomUUID(),
          idea,
          transcript: transcript.trim(),
          file: new File(
            blobs,
            "Voice-" + new Date().toISOString().slice(0, 19).replaceAll(":", "-") + "." + suffix,
            { type: mimeType },
          ),
        };
        if (clip.file.size) {
          try {
            await cachePut(owner, kind, clip.id, clip);
          } catch {
            setMessage(
              t(
                "Local storage unavailable. Download before closing.",
                "Descarga la grabación antes de cerrar.",
              ),
            );
          }
          if (mounted.current) setClips((rows) => [...rows, clip]);
        } else setMessage(t("No audio was recorded.", "No se grabó audio."));
        setRecording(false);
      };
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      setMessage(
        t(
          "Check microphone access or attach an audio file.",
          "Revisa el micrófono o adjunta un archivo de audio.",
        ),
      );
    } finally {
      setStarting(false);
    }
  }
  async function remove(clip: Clip) {
    try {
      await cacheDelete(owner, kind, clip.id);
    } catch {
      /* unavailable storage */
    }
    setClips((rows) => rows.filter((r) => r.id !== clip.id));
  }
  return (
    <div className="rich-stack">
      <small>
        {t(
          "Record up to two minutes. Review on this device before attaching.",
          "Graba hasta dos minutos. Revisa en este dispositivo antes de adjuntar.",
        )}
      </small>
      {local ? (
        <label>
          <input
            type="checkbox"
            checked={transcribe}
            disabled={recording || starting}
            onChange={(e) => enable(e.target.checked)}
          />
          {t("Transcribe on this device while recording", "Transcribir en este dispositivo al grabar")}
        </label>
      ) : (
        <small>
          {t(
            "On-device transcription requires a supported browser and installed language pack.",
            "La transcripción local requiere un navegador compatible y el idioma instalado.",
          )}
        </small>
      )}
      <StudioButton
        variant="outline"
        disabled={starting || busy}
        onClick={() => (recording ? recorder.current && stop(recorder.current) : void begin())}
      >
        {recording ? (
          <>
            <Square size={14} />
            {t("Stop recording", "Detener grabación")}
          </>
        ) : (
          <>
            <Mic size={16} />
            {t("Record voice note", "Grabar nota de voz")}
          </>
        )}
      </StudioButton>
      {message && <small role="status">{message}</small>}
      {clips.map((c) => (
        <div key={c.id} className="rich-item">
          <ClipReview file={c.file} t={t} />
          {c.transcript && (
            <>
              <p>{c.transcript}</p>
              <StudioButton variant="ghost" onClick={() => append(c.transcript)}>
                {t("Copy transcript to notes", "Copiar transcripción a notas")}
              </StudioButton>
            </>
          )}
          <div className="rich-row">
            <StudioButton
              disabled={busy}
              onClick={async () => {
                if (await upload(c.file, c.id)) await remove(c);
              }}
            >
              {t("Attach recording", "Adjuntar grabación")}
            </StudioButton>
            <StudioButton
              variant="ghost"
              disabled={busy}
              onClick={() => {
                if (confirm(t("Discard this local recording?", "¿Descartar esta grabación local?")))
                  void remove(c);
              }}
            >
              {t("Discard", "Descartar")}
            </StudioButton>
          </div>
        </div>
      ))}
    </div>
  );
}
function ClipReview({ file, t }: { file: File; t: Translate }) {
  const [url, show] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(file);
    show(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url ? (
    <>
      <audio controls src={url} />
      <a href={url} download={file.name}>
        {t("Download original", "Descargar original")}
      </a>
    </>
  ) : null;
}
