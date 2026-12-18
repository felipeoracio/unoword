import type { Repository } from "./repository";

type Card = { id: string; body: string };
type State = {
  pending: Card[];
  ready: boolean;
  busy: boolean;
  error: boolean;
  confirmed: number;
};
const inboxes = new WeakMap<Repository, IdeaInbox>();
const key = "idea-inbox-pending-v1";

// One serialized outbox per authenticated repository. Persist confirmed taps
// before sending and replay the same IDs after interruption or a lost response.
export function inboxFor(repo: Repository) {
  let inbox = inboxes.get(repo);
  if (!inbox) {
    inbox = new IdeaInbox(repo);
    inboxes.set(repo, inbox);
  }
  return inbox;
}
class IdeaInbox {
  constructor(private repo: Repository) {}
  private listeners = new Set<() => void>();
  private state: State = {
    pending: [],
    ready: false,
    busy: false,
    error: false,
    confirmed: 0,
  };
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(change: Partial<State>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }
  private tail = Promise.resolve();
  run(online: boolean, body?: string): Promise<boolean> {
    let recorded = false;
    this.tail = this.tail.then(async () => {
      this.update({ busy: true, error: false });
      try {
        const { owner, store, api, uuid } = this.repo;
        if (!this.state.ready) {
          const pending = (await store.get<Card[]>(key)) ?? [];
          this.update({ pending, ready: true });
        }
        if (body !== undefined) {
          if (!body.trim() || body.length > 20000) throw Error("invalid_idea");
          const pending = [...this.state.pending, { id: uuid(), body }];
          await store.set(key, pending);
          recorded = true;
          this.update({ pending });
        }
        while (online && this.state.pending.length) {
          // A single card per request also respects the backend's total character cap.
          const [card, ...pending] = this.state.pending;
          const result = await api<{ user_id: string; count: number }>(
            "POST",
            "/workspace/ideas/batch",
            { expected_user_id: owner, project_id: null, cards: [card] },
          );
          if (result.user_id !== owner || result.count !== 1)
            throw Error("unconfirmed");
          await store.set(key, pending);
          this.update({ pending, confirmed: this.state.confirmed + 1 });
        }
      } catch {
        this.update({ error: true });
      } finally {
        this.update({ busy: false });
      }
    });
    return this.tail.then(() => recorded);
  }
}
