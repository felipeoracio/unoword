import { useSyncExternalStore } from "react";

const desktopQuery = "(min-width: 900px) and (pointer: fine)";
function watchDesktop(update: () => void) {
  const query = matchMedia(desktopQuery);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}
const isDesktop = () => matchMedia(desktopQuery).matches;

export function useStudioDesktop() {
  return useSyncExternalStore(watchDesktop, isDesktop, () => false);
}
