import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function EmailTemplateNotFound() {
  return (
    <div className="space-y-4 rounded-lg bg-white p-4 shadow-md">
      <p className="text-sm text-gray-600">
        This email template does not exist or is no longer sent.
      </p>
      <Button type="button" variant="outline" asChild>
        <Link href="/admin/email-templates">Back to email templates</Link>
      </Button>
    </div>
  );
}
