"use client";

import dynamic from "next/dynamic";
import type { EmailHtmlEditorApi } from "./email-html-editor-inner";

type EmailHtmlEditorProps = {
  value: string;
  onChange: (value: string) => void;
  onReady: (api: EmailHtmlEditorApi) => void;
  onFocus: () => void;
  disabled?: boolean;
};

const EmailHtmlEditorInner = dynamic(
  () =>
    import("./email-html-editor-inner").then(
      (module) => module.EmailHtmlEditorInner
    ),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[420px] rounded-md border border-gray-200 bg-white" />
    ),
  }
);

export const EmailHtmlEditor = (props: EmailHtmlEditorProps) => {
  return <EmailHtmlEditorInner {...props} />;
};

export type { EmailHtmlEditorApi };
