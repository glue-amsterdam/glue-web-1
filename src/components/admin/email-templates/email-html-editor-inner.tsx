"use client";

import { html } from "@codemirror/lang-html";
import { EditorView } from "@codemirror/view";
import CodeMirror from "@uiw/react-codemirror";
import { useCallback, useMemo } from "react";

export type EmailHtmlEditorApi = {
  insertText: (text: string) => void;
};

type EmailHtmlEditorInnerProps = {
  value: string;
  onChange: (value: string) => void;
  onReady: (api: EmailHtmlEditorApi) => void;
  onFocus: () => void;
  disabled?: boolean;
};

export const EmailHtmlEditorInner = ({
  value,
  onChange,
  onReady,
  onFocus,
  disabled = false,
}: EmailHtmlEditorInnerProps) => {
  const extensions = useMemo(
    () => [
      html(),
      EditorView.lineWrapping,
      EditorView.theme({
        "&": {
          fontSize: "13px",
          backgroundColor: "#ffffff",
        },
        ".cm-scroller": {
          fontFamily:
            "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
        },
        ".cm-content": {
          minHeight: "360px",
        },
        "&.cm-focused": {
          outline: "none",
        },
      }),
    ],
    []
  );

  const handleCreateEditor = useCallback(
    (view: EditorView) => {
      onReady({
        insertText: (text: string) => {
          const selection = view.state.selection.main;
          view.dispatch({
            changes: { from: selection.from, to: selection.to, insert: text },
            selection: { anchor: selection.from + text.length },
          });
          view.focus();
        },
      });
    },
    [onReady]
  );

  return (
    <div
      className="overflow-hidden rounded-md border border-gray-200"
      onFocus={onFocus}
    >
      <CodeMirror
        value={value}
        height="420px"
        extensions={extensions}
        editable={!disabled}
        basicSetup={{
          lineNumbers: true,
          foldGutter: true,
          highlightActiveLine: true,
        }}
        onChange={onChange}
        onCreateEditor={handleCreateEditor}
        aria-label="Email HTML content"
      />
    </div>
  );
};
