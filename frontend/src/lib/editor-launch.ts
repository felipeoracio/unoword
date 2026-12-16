/** One-use, account-bound draft handoff. Never carries writing or credentials. */
const prefix = "uno-home-prompt:";
type Prompt = { id: string; text: string };
type Launch = { kind: "blank" } | ({ kind: "prompt" } & Prompt);

export function preparePromptDraft(owner: string, prompt: Prompt) {
  return prepareDraft(owner, { kind: "prompt", id: prompt.id, text: prompt.text });
}

export function prepareBlankDraft(owner: string) {
  return prepareDraft(owner, { kind: "blank" });
}

function prepareDraft(owner: string, launch: Launch) {
  const nonce = crypto.randomUUID();
  sessionStorage.setItem(prefix + nonce, JSON.stringify({ owner, ...launch, created: Date.now() }));
  return "/editor?" + launch.kind + "=" + nonce;
}
export function readDraftLaunch(nonce: string, owner: string, kind: Launch["kind"]): Launch | null {
  if (!/^[a-f0-9-]{36}$/i.test(nonce)) return null;
  try {
    const value = JSON.parse(sessionStorage.getItem(prefix + nonce) || "null");
    if (value?.owner !== owner || typeof value.created !== "number"
      || value.created > Date.now() + 30000 || value.created < Date.now() - 1800000) return null;
    // Older prompt handoffs have no kind field.
    if ((value.kind ?? "prompt") !== kind) return null;
    if (kind === "blank") return { kind };
    if (typeof value.text !== "string" || !value.text.trim() || value.text.length > 300
      || typeof value.id !== "string" || value.id.length > 200) return null;
    return { kind, id: value.id, text: value.text };
  } catch { return null; }
}
export function consumeDraftLaunch(nonce: string) { sessionStorage.removeItem(prefix + nonce); }
