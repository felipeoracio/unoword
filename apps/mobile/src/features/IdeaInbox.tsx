import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AppState, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Button, Card, Heading, Input, Label, Row } from "../components/ui";
import { inboxFor } from "../core/idea-inbox";
import type { Repository } from "../core/repository";

export function IdeaInbox({
  repo,
  online,
}: {
  repo: Repository;
  online: boolean;
}) {
  const [draft, edit] = useState("");
  const [expanded, toggle] = useState(false);
  const lock = useRef(false);
  const queue = inboxFor(repo);
  const state = useSyncExternalStore(queue.subscribe, queue.snapshot);
  const es = repo.preferences?.language === "es";
  const t = (en: string, spanish: string) => (es ? spanish : en);
  useEffect(() => {
    void queue.run(online);
    const sub = AppState.addEventListener("change", (status) => {
      if (status === "active" && online) void queue.run(true);
    });
    return () => sub.remove();
  }, [queue, online]);
  const recent = useQuery({
    queryKey: ["idea-inbox", repo.owner, state.confirmed],
    enabled: expanded && online,
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const data = await repo.api<{
        user_id: string;
        items: { id: string; user_id: string; body: string }[];
      }>("POST", "/workspace/ideas/search", {
        expected_user_id: repo.owner,
        inbox: true,
      });
      if (
        data.user_id !== repo.owner ||
        !data.items.every((c) => c.user_id === repo.owner)
      )
        throw Error("account_changed");
      return data.items.slice(0, 5);
    },
  });
  async function capture() {
    if (lock.current || state.busy || !draft.trim()) return;
    lock.current = true;
    try {
      if (await queue.run(online, draft)) edit("");
    } finally {
      lock.current = false;
    }
  }
  const prompt = t("What’s on your mind?", "¿En qué estás pensando?");
  return (
    <Card>
      <Heading>Idea Studio</Heading>
      <Input
        multiline
        accessibilityLabel={prompt}
        placeholder={prompt}
        maxLength={20000}
        value={draft}
        onChangeText={edit}
        editable={!state.busy}
        style={{ minHeight: 94, textAlignVertical: "top" }}
      />
      <Row>
        <Button
          title={t("Capture thought", "Guardar idea")}
          disabled={!draft.trim() || state.busy || !state.ready}
          onPress={() => void capture()}
        />
        <Button
          secondary
          title={
            expanded
              ? t("Hide Inbox", "Ocultar bandeja")
              : t("Ideas Inbox", "Bandeja de ideas")
          }
          onPress={() => toggle(!expanded)}
        />
      </Row>
      <View accessibilityLiveRegion="polite">
        <Label muted>
          {state.busy
            ? t("Saving…", "Guardando…")
            : state.error
              ? t(
                  "Save unconfirmed. Please retry.",
                  "Sin confirmar. Reintenta.",
                )
              : state.pending.length
                ? t("Waiting to sync", "Pendientes") +
                  " · " +
                  state.pending.length
                : state.confirmed
                  ? t("Saved to Ideas Inbox", "Guardada en la bandeja")
                  : t(
                      "Thoughts are separate from writing goals.",
                      "Las ideas no cuentan para tus metas.",
                    )}
        </Label>
      </View>
      {state.error && (
        <Button
          secondary
          title={t("Retry", "Reintentar")}
          onPress={() => void queue.run(online)}
        />
      )}
      {expanded && (
        <>
          {state.pending.map((c) => (
            <Label key={c.id}>
              {t("Pending", "Pendiente")} · {c.body}
            </Label>
          ))}
          {!online ? (
            <Label muted>
              {t(
                "Reconnect to see saved thoughts.",
                "Conéctate para ver tus ideas.",
              )}
            </Label>
          ) : recent.isError ? (
            <Label muted>
              {t("Couldn’t load your Inbox.", "No se pudo abrir la bandeja.")}
            </Label>
          ) : recent.isPending ? (
            <Label>{t("Opening…", "Abriendo…")}</Label>
          ) : recent.data.length ? (
            recent.data.map((c) => <Label key={c.id}>{c.body}</Label>)
          ) : (
            <Label muted>
              {t("Your Inbox is empty.", "Tu bandeja está vacía.")}
            </Label>
          )}
          {online && (
            <Button
              secondary
              disabled={recent.isFetching}
              title={t("Refresh recent thoughts", "Actualizar ideas recientes")}
              onPress={() => void recent.refetch()}
            />
          )}
        </>
      )}
    </Card>
  );
}
