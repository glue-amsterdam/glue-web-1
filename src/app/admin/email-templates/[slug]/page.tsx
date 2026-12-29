import { notFound } from "next/navigation";
import EmailTemplateForm from "@/components/admin/email-templates/EmailTemplateForm";
import { getAdminSupabaseOrRedirect } from "@/lib/admin/get-admin-supabase";
import { getEmailTemplateCatalogEntry } from "@/lib/email/email-template-catalog";
import { fetchEmailTemplateBySlug } from "@/lib/email/fetch-email-templates-admin";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export const dynamic = "force-dynamic";

export default async function EmailTemplateEditorPage({ params }: PageProps) {
  const { slug } = await params;
  const supabase = await getAdminSupabaseOrRedirect();
  const catalogEntry = getEmailTemplateCatalogEntry(slug);

  if (catalogEntry?.sent === false) {
    notFound();
  }

  const template = await fetchEmailTemplateBySlug(slug, supabase);

  if (!template) {
    notFound();
  }

  return (
    <div className="space-y-6 rounded-lg bg-white p-4 shadow-md">
      <div>
        <h1 className="text-2xl font-semibold text-black">
          {catalogEntry?.label ?? template.slug}
        </h1>
        <p className="text-sm text-gray-600">
          {catalogEntry?.description ||
            template.description ||
            "Edit this email template."}
        </p>
      </div>
      <EmailTemplateForm template={template} />
    </div>
  );
}
