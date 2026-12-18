import { useLayoutEffect, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useState } from "react";

// Installed tracking extensions observe document-level input in the capture
// phase. A non-editable shadow host keeps brainstorming out of their counters.
// The native control, label and accessibility tree remain in the same root.
export default function ThoughtField({
  label,
  value,
  change,
  search,
  numeric,
  rows,
  showLabel,
  maxLength,
  disabled,
  input,
  submit,
  autoFocus,
}: {
  label: string;
  value: string;
  change: (text: string) => void;
  search?: boolean;
  numeric?: boolean;
  rows?: number;
  showLabel?: boolean;
  maxLength?: number;
  disabled?: boolean;
  input?: RefObject<HTMLTextAreaElement | null>;
  submit?: () => void;
  autoFocus?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [root, setRoot] = useState<ShadowRoot>();
  useLayoutEffect(() => {
    const node = host.current!;
    setRoot(node.shadowRoot || node.attachShadow({ mode: "open" }));
  }, []);
  return (
    <div ref={host} className="uw-thought-field">
      {root &&
        createPortal(
          <>
            <style>{`
      textarea,input { box-sizing:border-box; display:block; width:100%; font:inherit; font-size:16px;
        padding:11px 14px; line-height:1.55; color:var(--studio-text); background:var(--studio-surface);
        border:1px solid var(--studio-line); border-radius:12px; }
      textarea { font-family:var(--studio-font-editorial); resize:vertical; min-height:100px; }
      :focus { outline:2px solid var(--studio-link); outline-offset:2px; }
      ::placeholder { color:var(--studio-muted); opacity:1; }
    `}</style>
            {showLabel && (
              <label
                htmlFor="field"
                style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 5 }}
              >
                {label}
              </label>
            )}
            {search ? (
              <input
                type={numeric ? "text" : "search"}
                inputMode={numeric ? "numeric" : undefined}
                id="field"
                aria-label={label}
                placeholder={showLabel ? undefined : label}
                disabled={disabled}
                maxLength={maxLength ?? 200}
                value={value}
                onChange={(e) => change(e.target.value)}
              />
            ) : (
              <textarea
                ref={input}
                id="field"
                aria-label={label}
                autoFocus={autoFocus}
                rows={rows ?? 3}
                disabled={disabled}
                maxLength={maxLength ?? 20000}
                value={value}
                onChange={(e) => change(e.target.value)}
                onKeyDown={(e) => {
                  if (submit && !e.nativeEvent.isComposing && e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
            )}
          </>,
          root,
        )}
    </div>
  );
}
