"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getEmailTemplateCatalogEntry } from "@/lib/email/email-template-catalog";

type EmailTemplate = {
  id: string;
  slug: string;
  subject: string;
  html_content: string;
  description: string | null;
  created_at?: string;
  updated_at: string;
};

interface EmailTemplatesListProps {
  templates: EmailTemplate[];
}

const getTemplateDisplayInfo = (slug: string) => {
  const entry = getEmailTemplateCatalogEntry(slug);
  return {
    label: entry?.label ?? slug,
    description: entry?.description ?? "Email template",
    color: entry?.color ?? "bg-gray-500",
  };
};

const isVisibleTemplate = (slug: string) =>
  getEmailTemplateCatalogEntry(slug)?.sent !== false;

export default function EmailTemplatesList({
  templates,
}: EmailTemplatesListProps) {
  const visibleTemplates = templates.filter((template) =>
    isVisibleTemplate(template.slug)
  );

  return (
    <div className="space-y-4">
      <p className="mb-4 text-sm text-gray-600">
        Manage email templates sent to users. Open a template to edit the HTML,
        preview it, and send a test.
      </p>
      <div className="grid gap-4">
        {visibleTemplates.map((template) => {
          const displayInfo = getTemplateDisplayInfo(template.slug);
          return (
            <Link
              key={template.id}
              href={`/admin/email-templates/${template.slug}`}
              className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Card className="cursor-pointer transition-shadow hover:shadow-lg">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-lg">{displayInfo.label}</CardTitle>
                    <Badge className={displayInfo.color}>{template.slug}</Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="mb-2 text-sm text-gray-600">
                    {getEmailTemplateCatalogEntry(template.slug)?.description ||
                      template.description ||
                      displayInfo.description}
                  </p>
                  <p className="text-sm font-medium">Subject:</p>
                  <p className="mb-2 text-sm text-gray-700">{template.subject}</p>
                  <p className="text-xs text-gray-500">
                    Last updated: {new Date(template.updated_at).toLocaleString()}
                  </p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
