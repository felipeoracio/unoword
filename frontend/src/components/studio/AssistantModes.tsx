import { Compass, Lightbulb, Sparkles } from "lucide-react";

const modes = [
  {id: "suggestions", icon: Sparkles, label: ["Suggestions", "Sugerencias"]},
  {id: "guided", icon: Compass, label: ["Guided session", "Sesión guiada"]},
  {id: "prompts", icon: Lightbulb, label: ["Quick Prompts", "Ideas rápidas"]},
] as const;

export type AssistantMode = typeof modes[number]["id"];

export default function AssistantModes({mode, spanish, onChange}: {
  mode: AssistantMode;
  spanish: boolean;
  onChange: (mode: AssistantMode) => void;
}) {
  return <div className="uw-assistant-modes" role="group" aria-label={spanish ? "Herramientas del asistente" : "Assistant tools"}>
    {modes.map(({id, label, icon: Icon}) => (
      <button key={id} type="button" aria-pressed={mode === id} onClick={() => onChange(id)}>
        <Icon size={17} aria-hidden="true" />
        {label[spanish ? 1 : 0]}
      </button>
    ))}
  </div>;
}
