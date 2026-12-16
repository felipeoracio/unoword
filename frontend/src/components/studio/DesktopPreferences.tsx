import { Check, ChartColumn, PenLine } from "lucide-react";
import { usePageWidth, type PageWidth } from "@/lib/use-page-width";
import { useSelectionTools } from "@/lib/use-selection-tools";
import { useChartView, useCompactLibrary, type ChartMeasure } from "@/lib/use-desktop-preferences";
import type { ProgressRange } from "@/lib/use-studio-progress";

const widths = [
  ["comfortable", "Comfortable", "Cómodo"],
  ["standard", "Standard Page", "Página estándar"],
  ["wide", "Wide", "Amplio"],
  ["full", "Full Width", "Ancho completo"],
] as const satisfies readonly [PageWidth, string, string][];

export default function DesktopPreferences({owner, spanish}: {owner:string; spanish:boolean}) {
  const t = (en:string, es:string) => spanish ? es : en;
  const [width, setWidth] = usePageWidth(owner);
  const [tools, setTools] = useSelectionTools(owner);
  const [compact, setCompact] = useCompactLibrary();
  const {view, choose} = useChartView(owner, true);
  return <div className="uw-desktop-preferences">
    <h3><PenLine size={17}/>{t("Writing space", "Espacio de escritura")}</h3>
    <p>{t("These choices apply in this browser. Your document formatting stays the same.",
      "Estas opciones se aplican en este navegador. El formato de tus documentos se conserva.")}</p>
    <fieldset className="uw-width-options">
      <legend>{t("Page width", "Ancho de página")}</legend>
      {widths.map(([value, en, es]) => <label key={value}>
        <input type="radio" name="desktop-width" checked={width===value} onChange={()=>setWidth(value)}/>
        <span className="uw-width-sample" data-width={value} aria-hidden="true"><i/></span>
        {t(en,es)}
        {width===value && <Check size={15} aria-hidden="true"/>}
      </label>)}
    </fieldset>
    <div className="uw-preference-checks">
      <label><input type="checkbox" checked={tools} onChange={e=>setTools(e.target.checked)}/>
        {t("Show formatting tools when I select text","Mostrar herramientas de formato al seleccionar texto")}</label>
      <label><input type="checkbox" checked={compact} onChange={e=>setCompact(e.target.checked)}/>
        {t("Use a compact document list","Usar una lista compacta de documentos")}</label>
    </div>
    <h3><ChartColumn size={18}/>{t("Progress chart", "Gráfico de progreso")}</h3>
    <p>{t("Progress remembers your last view. You can change it here or on the chart.",
      "Progreso recuerda tu última vista. Puedes cambiarla aquí o en el gráfico.")}</p>
    <div className="uw-preference-chart">
      <label>{t("Time range", "Periodo")}
        <select value={view.range} onChange={e=>choose({range:e.target.value as ProgressRange})}>
          <option value="today">{t("Today","Hoy")}</option>
          <option value="week">{t("This week","Esta semana")}</option>
          <option value="month">{t("This month","Este mes")}</option>
          <option value="year">{t("This year","Este año")}</option>
        </select>
      </label>
      <label>{t("Chart measure","Medida del gráfico")}
        <select value={view.measure} onChange={e=>choose({measure:e.target.value as ChartMeasure})}>
          <option value="words">{t("Typed words","Palabras escritas")}</option>
          <option value="time">{t("Active writing time","Tiempo de escritura activa")}</option>
        </select>
      </label>
    </div>
  </div>;
}
