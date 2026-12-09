"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import {
  findUnknownTemplateVariables,
  getEmailTemplateCatalogEntry,
} from "@/lib/email/email-template-catalog";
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
import { PostRichTextEditor } from "@/components/admin/posts/post-rich-text-editor";

const emailTemplateSchema = z.object({
  subject: z.string().min(1, "Subject is required"),
  html_content: z.string().min(1, "HTML content is required"),
  description: z.string().nullable().optional(),
});

export type EmailTemplateFormValues = z.infer<typeof emailTemplateSchema>;

interface EmailTemplateFormProps {
  template: {
    id: string;
    slug: string;
    subject: string;
    html_content: string;
    description: string | null;
  };
  onSave: () => void;
  onCancel: () => void;
}

export default function EmailTemplateForm({
  template,
  onSave,
  onCancel,
}: EmailTemplateFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [testEmail, setTestEmail] = useState("");
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [copiedName, setCopiedName] = useState<string | null>(null);
  const { toast } = useToast();
  const router = useRouter();
  const catalogEntry = getEmailTemplateCatalogEntry(template.slug);

  const form = useForm<EmailTemplateFormValues>({
    resolver: zodResolver(emailTemplateSchema),
    defaultValues: {
      subject: template.subject,
      html_content: template.html_content,
    },
  });
  const subject = form.watch("subject");
  const htmlContent = form.watch("html_content");
  const unknownVariables = findUnknownTemplateVariables(
    template.slug,
    subject ?? "",
    htmlContent ?? ""
  );

  useEffect(() => {
    if (!copiedName) return;
    const timeout = window.setTimeout(() => setCopiedName(null), 1500);
    return () => window.clearTimeout(timeout);
  }, [copiedName]);

  const handleCopyVariable = async (name: string) => {
    try {
      await navigator.clipboard.writeText(`{{${name}}}`);
      setCopiedName(name);
    } catch {
      toast({
        title: "Could not copy",
        description: "Copy the variable from the list instead.",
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
      onSave();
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
      // Get current form values to test with current content (even if not saved)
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

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(handleSubmit)}
        className="space-y-6 text-black w-full max-w-full overflow-x-hidden px-1 md:px-4"
      >
        {catalogEntry?.sent ? (
          <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
            <p className="text-sm font-medium text-black">
              Variables you can use in the subject and the body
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
                    aria-label={`Copy {{${variable.name}}}`}
                    onClick={() => handleCopyVariable(variable.name)}
                  >
                    {copiedName === variable.name
                      ? "Copied"
                      : `{{${variable.name}}}`}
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
            <FormItem className="w-full max-w-full">
              <FormLabel className="text-black">Subject Line</FormLabel>
              <FormControl>
                <Input {...field} placeholder="Email subject" className="text-black w-full max-w-full" />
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
            <FormItem className="w-full max-w-full">
              <FormLabel className="text-black">Email Content</FormLabel>
              <FormControl>
                <div className="w-full max-w-full">
                  <PostRichTextEditor
                    variant="email"
                    value={field.value || ""}
                    onChange={field.onChange}
                  />
                </div>
              </FormControl>
              <FormDescription className="text-black">
                {catalogEntry?.sent
                  ? "Shown in the email body. You can use the same variables as the subject."
                  : "Shown in the email body. This template is not sent."}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="border-t pt-4 mt-6">
          <div className="space-y-3">
            <div>
              <label
                htmlFor="test-email"
                className="text-sm font-medium text-black mb-2 block"
              >
                Send Test Email
              </label>
              <div className="flex gap-2 w-full max-w-full">
                <Input
                  id="test-email"
                  type="email"
                  placeholder="Enter email address to send test"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  className="text-black flex-1 min-w-0"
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
              <p className="text-xs text-black mt-1">
                Send a test email with the current template content to verify
                how it looks.
              </p>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-4 w-full max-w-full flex-wrap">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isSubmitting || isSendingTest}
            className="flex-shrink-0"
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting || isSendingTest} className="flex-shrink-0">
            {isSubmitting ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </form>
    </Form>
  );
}
