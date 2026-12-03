import { Mark } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { closeHistory, isHistoryTransaction } from "@tiptap/pm/history";
import type { Node as ProseMirrorNode, Slice } from "@tiptap/pm/model";

export type Credit = { session: string; kind: "typed" | "pasted" };

// Invisible provenance travels with text through normal ProseMirror history.
// HTML export deliberately omits it, so external paste cannot import credit.
export const SessionCredit = Mark.create<{ credit: () => Credit | null; context: () => string }>({
  name: "sessionCredit",
  inclusive: false,
  addOptions: () => ({ credit: () => null, context: () => "" }),
  addAttributes: () => ({
    session: { default: null, rendered: false },
    kind: { default: null, rendered: false },
  }),
  parseHTML: () => [],
  renderHTML: () => ["span", {}, 0],
  addProseMirrorPlugins() {
    const type = this.type;
    const getCredit = this.options.credit;
    const context = this.options.context || (() => "");
    // Only this live editor can redeem a cut token, once. No provenance is
    // accepted from external HTML, another document, or a repeated paste.
    const mime = "application/x-unoword-cut";
    let cut: { token: string; context: string; text: string; slice: Slice } | null = null;
    return [new Plugin({
      props: {
        handleDOMEvents: {
          cut(view, event) {
            if (!view.editable || view.state.selection.empty || !context() || !event.clipboardData) return false;
            cut = null;
            const serialized = view.serializeForClipboard(view.state.selection.content());
            const token = crypto.randomUUID();
            try {
              event.clipboardData.clearData();
              event.clipboardData.setData("text/html", serialized.dom.innerHTML);
              event.clipboardData.setData("text/plain", serialized.text);
              event.clipboardData.setData(mime, token);
            } catch { return false; }
            cut = { token, context: context(), text: serialized.text, slice: view.state.selection.content() };
            event.preventDefault();
            view.dispatch(closeHistory(view.state.tr).deleteSelection().setMeta("uiEvent", "cut").scrollIntoView());
            return true;
          },
        },
        handlePaste(view, event) {
          const move = cut;
          cut = null;
          if (!view.editable || !move || move.context !== context() ||
              event.clipboardData?.getData(mime) !== move.token ||
              event.clipboardData.getData("text/plain") !== move.text) return false;
          event.preventDefault();
          view.dispatch(closeHistory(view.state.tr).replaceSelection(move.slice).setMeta("unoPreserveCredit", true)
            .setMeta("uiEvent", "paste").scrollIntoView());
          return true;
        },
      },
      appendTransaction(transactions, _oldState, state) {
        // Undoing a cut restores its source; its clipboard becomes a copy.
        // Loads and remote body replacements also invalidate the token, while
        // mark/attribute-only autosave normalization can keep a pending move.
        if ((cut && cut.context !== context()) || transactions.some(tr =>
          isHistoryTransaction(tr) || (tr.getMeta("preventUpdate") &&
            (tr.before.textContent !== tr.doc.textContent || tr.before.content.size !== tr.doc.content.size)))) cut = null;
        if (!transactions.some(tr => tr.docChanged) ||
            transactions.some(tr => isHistoryTransaction(tr) || tr.getMeta("preventUpdate") || tr.getMeta("sessionCredit") || tr.getMeta("unoPreserveCredit"))) return null;
        const ranges: { from: number; to: number }[] = [];
        transactions.forEach((transaction, transactionIndex) => {
          transaction.steps.forEach((_step, stepIndex) => {
            transaction.mapping.maps[stepIndex].forEach((_a, _b, from, to) => {
              if (from === to) return;
              const remaining = transaction.mapping.slice(stepIndex + 1);
              from = remaining.map(from, 1);
              to = remaining.map(to, -1);
              for (const later of transactions.slice(transactionIndex + 1)) {
                from = later.mapping.map(from, 1);
                to = later.mapping.map(to, -1);
              }
              if (from < to) ranges.push({ from, to });
            });
          });
        });
        // List/heading transforms insert structural boundaries, not new prose.
        // Do not start a writing session or relabel existing text for those edits.
        const textRanges = ranges.filter(({ from, to }) => {
          let hasText = false;
          state.doc.nodesBetween(from, to, node => { if (node.isText) hasText = true; });
          return hasText;
        });
        if (!textRanges.length) return null;
        const credit = getCredit();
        const tr = state.tr.setMeta("sessionCredit", true);
        for (const { from, to } of textRanges) {
          tr.removeMark(from, to, type);
          if (credit) tr.addMark(from, to, type.create(credit));
        }
        return tr.steps.length ? tr : null;
      },
    })];
  },
});

// Count complete tokens, across formatting boundaries. Existing text takes
// precedence in mixed words; pasted text cannot become typed credit by editing it.
export function sessionCreditWords(doc: ProseMirrorNode, session: string) {
  let typedWords = 0, pastedWords = 0;
  let hasWord = false, existing = false, pasted = false;
  const flush = () => {
    if (hasWord && !existing) {
      if (pasted) pastedWords++;
      else typedWords++;
    }
    hasWord = existing = pasted = false;
  };
  doc.descendants(node => {
    if (node.isBlock || node.type.name === "hardBreak") flush();
    if (!node.isText) return;
    const credit = node.marks.find(mark => mark.type.name === "sessionCredit");
    for (const char of node.text || "") {
      if (/\s/u.test(char)) { flush(); continue; }
      if (/[\p{L}\p{N}]/u.test(char)) {
        hasWord = true;
        if (credit?.attrs.session !== session) existing = true;
        else if (credit.attrs.kind === "pasted") pasted = true;
      }
    }
  });
  flush();
  return { typedWords, pastedWords };
}
