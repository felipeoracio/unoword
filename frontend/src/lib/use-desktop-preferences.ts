import { useEffect, useMemo, useState } from "react";
import type { ProgressRange } from "./use-studio-progress";

export type ChartMeasure = "words" | "time";
export type ChartView = {range: ProgressRange; measure: ChartMeasure};
const baseline: ChartView = {range:"week", measure:"words"};

function readChart(owner?: string): ChartView {
  if (!owner) return baseline;
  try {
    const value = JSON.parse(localStorage.getItem("uno-chart:"+owner) || "null");
    return {
      range: ["today","week","month","year"].includes(value?.range) ? value.range : "week",
      measure: value?.measure === "time" ? "time" : "words",
    };
  } catch { return baseline; }
}

// The visible range can be changed offline. Never write account statistics or
// issue history queries for a plan without access.
export function useChartView(owner: string | undefined, desktop: boolean) {
  const saved = useMemo(() => desktop ? readChart(owner) : baseline, [desktop, owner]);
  const [current, setCurrent] = useState({owner, desktop, view:saved});
  const view = current.owner === owner && current.desktop === desktop
    ? current.view : saved;
  function choose(change: Partial<ChartView>) {
    const next = {...view, ...change};
    setCurrent({owner, desktop, view:next});
    if (desktop && owner) {
      try { localStorage.setItem("uno-chart:"+owner, JSON.stringify(next)); }
      catch { /* The current page remains usable if storage is unavailable. */ }
    }
  }
  return {view, choose};
}

// Reuse the editor's existing browser preference, including previously saved values.
const densityKey = "uno-compact-document-list";
function readDensity() {
  try { return localStorage.getItem(densityKey) === "1"; }
  catch { return false; }
}
export function useCompactLibrary() {
  const [compact, setCompact] = useState(readDensity);
  useEffect(() => {
    const refresh = (e: StorageEvent) => {
      if (!e.key || e.key === densityKey) setCompact(readDensity());
    };
    window.addEventListener("storage",refresh);
    return () => window.removeEventListener("storage",refresh);
  }, []);
  return [compact, (next:boolean) => {
    setCompact(next);
    try { localStorage.setItem(densityKey,next?"1":"0"); }
    catch { /* Keep the current selection in memory. */ }
  }] as const;
}
