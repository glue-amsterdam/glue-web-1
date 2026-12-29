"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useDeferredValue,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent,
} from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { config } from "@/config";
import {
  findUnknownTemplateVariables,
  getEmailTemplateCatalogEntry,
} from "@/lib/email/email-template-catalog";
import { buildEmailTemplatePreview } from "@/lib/email/build-email-template-preview";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
  FormDescription,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  EmailHtmlEditor,
  type EmailHtmlEditorApi,
} from "@/components/admin/email-templates/email-html-editor";
import {
  EmailTemplatePreview,
  type EmailPreviewViewport,
} from "@/components/admin/email-templates/email-template-preview";

const emailTemplateSchema = z.object({
  subject: z.string().min(1, "Subject is required"),
  html_content: z.string().min(1, "HTML content is required"),
  description: z.string().nullable().optional(),
});

export type EmailTemplateFormValues = z.infer<typeof emailTemplateSchema>;

type InsertTarget = "subject" | "html";

interface EmailTemplateFormProps {
  template: {
    id: string;
    slug: string;
    subject: string;
    html_content: string;
    description: string | null;
  };
}

const insertIntoInput = (
  input: HTMLInputElement,
  text: string
): { nextValue: string; caret: number } => {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  const nextValue = `${input.value.slice(0, start)}${text}${input.value.slice(end)}`;
  return { nextValue, caret: start + text.length };
};

export default function EmailTemplateForm({ template }: EmailTemplateFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [testEmail, setTestEmail] = useState("");
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [viewport, setViewport] = useState<EmailPreviewViewport>("desktop");
  const [insertTarget, setInsertTarget] = useState<InsertTarget>("html");
  const { toast } = useToast();
  const router = useRouter();
  const catalogEntry = getEmailTemplateCatalogEntry(template.slug);
  const subjectInputRef = useRef<HTMLInputElement | null>(null);
  const htmlEditorApiRef = useRef<EmailHtmlEditorApi | null>(null);
  const htmlFileInputRef = useRef<HTMLInputElement | null>(null);

  const form = useForm<EmailTemplateFormValues>({
    resolver: zodResolver(emailTemplateSchema),
    defaultValues: {
      subject: template.subject,
      html_content: template.html_content,
    },
  });
  const subject = form.watch("subject");
  const htmlContent = form.watch("html_content");
  const deferredSubject = useDeferredValue(subject ?? "");
  const deferredHtmlContent = useDeferredValue(htmlContent ?? "");
  const unknownVariables = findUnknownTemplateVariables(
    template.slug,
    subject ?? "",
    htmlContent ?? ""
  );
  const preview = useMemo(
    () =>
      buildEmailTemplatePreview({
        slug: template.slug,
        subject: deferredSubject,
        htmlContent: deferredHtmlContent,
        baseUrl: config.baseUrl || "",
      }),
    [deferredHtmlContent, deferredSubject, template.slug]
  );

  const handleInsertVariable = (name: string) => {
    const token = `{{${name}}}`;
    const subjectInput =
      subjectInputRef.current ??
      document.querySelector<HTMLInputElement>('input[name="subject"]');
    const shouldInsertInSubject =
      insertTarget === "subject" || document.activeElement === subjectInput;

    if (shouldInsertInSubject && subjectInput) {
      const { nextValue, caret } = insertIntoInput(subjectInput, token);
      form.setValue("subject", nextValue, {
        shouldDirty: true,
        shouldValidate: true,
      });
      requestAnimationFrame(() => {
        subjectInput.focus();
        subjectInput.setSelectionRange(caret, caret);
      });
      return;
    }

    if (htmlEditorApiRef.current) {
      htmlEditorApiRef.current.insertText(token);
      return;
    }

    form.setValue("html_content", `${form.getValues("html_content")}${token}`, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const handleVariableMouseDown = (
    event: MouseEvent<HTMLButtonElement>
  ) => {
    event.preventDefault();
  };

  const handleHtmlFileChange = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const html = await file.text();
      if (!html.trim()) {
        toast({
          title: "Empty file",
          description: "Choose an HTML file that contains the email template.",
          variant: "destructive",
        });
        return;
      }

      form.setValue("html_content", html, {
        shouldDirty: true,
        shouldValidate: true,
      });
      toast({
        title: "HTML loaded",
        description: "The uploaded file replaced the email body. Save to keep it.",
      });
    } catch {
      toast({
        title: "Could not read file",
        description: "Upload a plain .html file and try again.",
        variant: "destructive",
      });
    }
  };

  const handleSubmit = async (data: EmailTemplateFormValues) => {
    setIsSubmitting(true);
    try {
      const response = await fetch(
        `/api/admin/email-templates/${template.slug}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subject: data.subject,
            html_content: data.html_content,
            description: template.description || null,
          }),
        }
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to update email template");
      }

      toast({
        title: "Email template updated",
        description: "The email template has been successfully updated.",
      });
      router.refresh();
    } catch (error) {
      toast({
        title: "Error",
        description:
          error instanceof Error
            ? error.message
            : "Failed to update email template.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendTest = async () => {
    if (!testEmail || !testEmail.includes("@")) {
      toast({
        title: "Invalid email",
        description: "Please enter a valid email address",
        variant: "destructive",
      });
      return;
    }

    setIsSendingTest(true);
    try {
      const formValues = form.getValues();
      const response = await fetch(
        `/api/admin/email-templates/${template.slug}/test`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            testEmail,
            subject: formValues.subject,
            html_content: formValues.html_content,
          }),
        }
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to send test email");
      }

      toast({
        title: "Test email sent",
        description: `Test email has been sent to ${testEmail}`,
      });
      setTestEmail("");
    } catch (error) {
      toast({
        title: "Error",
        description:
          error instanceof Error
            ? error.message
            : "Failed to send test email.",
        variant: "destructive",
      });
    } finally {
      setIsSendingTest(false);
    }
  };

  const handleCancel = () => {
    router.push("/admin/email-templates");
  };

  const handleUploadClick = () => {
    htmlFileInputRef.current?.click();
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(handleSubmit)}
        className="space-y-6 text-black"
      >
        {catalogEntry?.sent ? (
          <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
            <p className="text-sm font-medium text-black">
              Variables you can insert in the subject or the body
            </p>
            <p className="mt-1 text-xs text-gray-600">
              Click a variable to insert it at the cursor. Focus the subject or
              the HTML first.
            </p>
            <ul className="mt-2 space-y-2">
              {catalogEntry.variables.map((variable) => (
                <li
                  key={variable.name}
                  className="flex flex-wrap items-center gap-2"
                >
                  <button
                    type="button"
                    className="rounded bg-gray-100 px-2 py-1 font-mono text-sm text-black"
                    aria-label={`Insert {{${variable.name}}}`}
                    onMouseDown={handleVariableMouseDown}
                    onClick={() => handleInsertVariable(variable.name)}
                  >
                    {`{{${variable.name}}}`}
                  </button>
                  <span className="text-sm text-black">
                    {variable.description}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-black">
            This template is not sent. Placeholders in the subject or body are
            not replaced.
          </p>
        )}

        {unknownVariables.length > 0 ? (
          <p className="text-sm text-amber-800" role="status">
            These placeholders are not replaced when the email is sent:{" "}
            {unknownVariables.map((name, index) => (
              <span key={name}>
                {index > 0 ? ", " : null}
                <code className="rounded bg-amber-100 px-1">{`{{${name}}}`}</code>
              </span>
            ))}
            .
          </p>
        ) : null}

        <FormField
          control={form.control}
          name="subject"
          render={({ field }) => (
            <FormItem className="w-full">
              <FormLabel className="text-black">Subject Line</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  ref={(element) => {
                    field.ref(element);
                    subjectInputRef.current = element;
                  }}
                  placeholder="Email subject"
                  className="w-full text-black"
                  onFocus={() => setInsertTarget("subject")}
                />
              </FormControl>
              <FormDescription className="text-black">
                {catalogEntry?.sent
                  ? "Shown in the inbox. You can use the variables listed above."
                  : "Shown in the inbox. This template is not sent."}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="html_content"
          render={({ field }) => (
            <FormItem className="w-full">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <FormLabel className="text-black">Email HTML</FormLabel>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleUploadClick}
                  disabled={isSubmitting || isSendingTest}
                >
                  Upload .html
                </Button>
              </div>
              <FormControl>
                <div className="grid gap-4 lg:grid-cols-2">
                  <EmailHtmlEditor
                    value={field.value || ""}
                    onChange={field.onChange}
                    onReady={(api) => {
                      htmlEditorApiRef.current = api;
                    }}
                    onFocus={() => setInsertTarget("html")}
                    disabled={isSubmitting}
                  />
                  <EmailTemplatePreview
                    subject={preview.subject}
                    html={preview.html}
                    viewport={viewport}
                    onViewportChange={setViewport}
                  />
                </div>
              </FormControl>
              <FormDescription className="text-black">
                {catalogEntry?.sent
                  ? "Paste or upload the full email HTML. The preview uses sample values for the variables."
                  : "Shown in the email body. This template is not sent."}
              </FormDescription>
              <FormMessage />
              <input
                ref={htmlFileInputRef}
                type="file"
                accept=".html,text/html"
                className="hidden"
                aria-hidden="true"
                tabIndex={-1}
                onChange={handleHtmlFileChange}
              />
            </FormItem>
          )}
        />

        <div className="border-t pt-4">
          <div className="space-y-3">
            <div>
              <label
                htmlFor="test-email"
                className="mb-2 block text-sm font-medium text-black"
              >
                Send Test Email
              </label>
              <div className="flex w-full max-w-xl gap-2">
                <Input
                  id="test-email"
                  type="email"
                  placeholder="Enter email address to send test"
                  value={testEmail}
                  onChange={(event) => setTestEmail(event.target.value)}
                  className="min-w-0 flex-1 text-black"
                  disabled={isSendingTest || isSubmitting}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSendTest}
                  disabled={isSendingTest || isSubmitting || !testEmail}
                  className="flex-shrink-0"
                >
                  {isSendingTest ? "Sending..." : "Send Test"}
                </Button>
              </div>
              <p className="mt-1 text-xs text-black">
                Send a test email with the current template content, including
                unsaved edits.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={handleCancel}
            disabled={isSubmitting || isSendingTest}
          >
            Back to templates
          </Button>
          <Button type="submit" disabled={isSubmitting || isSendingTest}>
            {isSubmitting ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
