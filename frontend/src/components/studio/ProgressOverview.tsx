import { Clock3, Flame, Target } from "lucide-react";
import { Link } from "react-router-dom";
import { dailyGoalPercent, formatWritingTime, type AccountWritingSummary } from "@/lib/use-account-writing";
import { StudioCard } from "./StudioPrimitives";

export default function ProgressOverview({summary, language, paid}: {
  summary?: AccountWritingSummary; language:string; paid:boolean;
}) {
  const t = (en:string, es:string) => language === "es" ? es : en;
  const number = (n?:number) => n === undefined ? "—" : n.toLocaleString(language);
  const duration = (n?:number) => n === undefined ? "—" : formatWritingTime(n);
  const goal = summary?.dailyGoal;
  const words = summary?.dailyWordCount;
  const streak = summary && (paid ? summary.displayedStreak : Math.min(7,summary.displayedStreak));
  const remaining = goal && words !== undefined ? Math.max(0,goal-words) : undefined;
  const percent = dailyGoalPercent(words,goal);
  return <>
    <StudioCard className="uw-progress-goal">
      <h2><Target size={18}/>{t("Today’s writing","Tu escritura de hoy")}</h2>
      <div className="uw-overview-goal">
        <div className="uw-overview-ring" role="progressbar" aria-label={t("Daily writing goal","Meta diaria de escritura")}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <svg viewBox="0 0 72 72" aria-hidden="true">
            <circle cx="36" cy="36" r="32"/>
            <circle cx="36" cy="36" r="32" pathLength="100" strokeDasharray={`${percent || 0} 100`}/>
          </svg>
          <strong>{percent===undefined ? "—" : percent+"%"}</strong>
        </div>
        <div><strong className="uw-progress-value">{number(words)}</strong>
          <p>{t("of","de")} {number(goal)} {t("words","palabras")}</p>
        </div>
      </div>
      <div className="uw-overview-foot">
        <span>{remaining===undefined ? t("Goal unavailable","Meta no disponible")
          : remaining===0 ? t("Goal reached","Meta alcanzada")
          : language==="es" ? (remaining===1 ? "Falta 1 palabra" : "Faltan "+number(remaining)+" palabras")
          : number(remaining)+(remaining===1?" word to go":" words to go")}</span>
        <Link to="/app#home-progress">{t("Edit goal on Home","Editar meta en Inicio")}</Link>
      </div>
    </StudioCard>
    <StudioCard>
      <h2><Clock3 size={18}/>{t("Today’s active writing time","Tiempo de escritura activa de hoy")}</h2>
      <strong className="uw-progress-value" data-testid="daily-writing-time">{duration(summary?.dailyActiveWritingSeconds)}</strong>
      <div className="uw-overview-foot"><span>{t("Lifetime active time","Tiempo activo total")}</span>
        <strong data-testid="lifetime-writing-time">{duration(summary?.lifetimeActiveWritingSeconds)}</strong></div>
    </StudioCard>
    <StudioCard>
      <h2><Flame size={18}/>{t("Writing streak","Racha de escritura")}</h2>
      <div>
        <strong className="uw-progress-value" data-testid="progress-streak">{number(streak)} <span>{streak===1 ? t("day","día") : t("days","días")}</span></strong>
        <p>{!paid && streak===7 ? t("Free shows up to seven days. Tracking continues.","Free muestra hasta siete días. El registro continúa.")
          : t("One typed word keeps your streak going.","Una palabra escrita mantiene tu racha.")}</p>
      </div>
      <div className="uw-overview-foot"><span>{t("Lifetime typed words","Palabras escritas en total")}</span>
        <strong>{number(summary?.lifetimeWordCount)}</strong></div>
    </StudioCard>
  </>;
}
