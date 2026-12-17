import Brand from "@/components/marketing/Brand";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { currentWriter } from "@/lib/writing";
import { RewardsContent } from "@/components/rewards/Rewards";
import AppShell from "@/components/studio/AppShell";
import { StudioPageHeader } from "@/components/studio/StudioPrimitives";
import type { AuthUser } from "@/lib/auth-types";
import { useStudioPreferences } from "@/lib/studio-preferences";
export default function Rewards() {
  const [loading, setLoading] = useState(true),
    [user, setUser] = useState<AuthUser | null>(null);
  const { language } = useStudioPreferences();
  useEffect(() => {
    let alive = true;
    void currentWriter()
      .then((u) => {
        if (alive) setUser(u);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);
  if (!user) return (
    <main className="uw-rewards-gate" lang={language}>
      <Brand />
      <h1>{language === "es" ? "Tus logros" : "Your milestones"}</h1>
      {loading ? <p role="status">…</p> : <>
        <p>{language === "es" ? "Inicia sesión para ver tus recompensas de escritura." : "Sign in to view your private writing rewards."}</p>
        <Link to="/account?next=%2Frewards" aria-label={language === "es" ? "Iniciar sesión para ver tus recompensas de escritura." : "Sign in to view your private writing rewards."}>{language === "es" ? "Iniciar sesión" : "Sign in"}</Link>
        <Link to="/editor">{language === "es" ? "Editor de escritura" : "Writing editor"}</Link>
      </>}
    </main>
  );

  return <AppShell user={user}>
    <main>
      <StudioPageHeader title={language === "es" ? "Tus logros" : "Your milestones"}
        description={language === "es" ? "Celebra tu progreso, a tu propio ritmo." : "Celebrate your progress, at your own pace."} />
      <RewardsContent key={user.id} owner={user.id} language={language} />
    </main>
  </AppShell>;
}
