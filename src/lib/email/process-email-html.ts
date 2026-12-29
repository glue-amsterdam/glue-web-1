export type EmailTemplateVariables = {
  email?: string;
  user_name?: string;
  [key: string]: string | undefined;
};

/**
 * Processes image tags: converts <img link="..."/> to <img src="..."/>
 * If the image has clickable="true", wraps the image in an anchor tag
 * - If link attribute exists, uses it as the href
 * - If no link attribute, uses the image src as the href (links to itself)
 * This allows users to use a simpler syntax for images
 */
export const processImageTags = (html: string): string => {
  // Process all clickable images in one pass
  const imgClickableRegex = /<img\s+([^>]*?)clickable\s*=\s*["']true["']([^>]*?)\/?>/gi;

  let processed = html.replace(imgClickableRegex, (match, before, after) => {
    // Extract link and src attributes
    const linkMatch = before.match(/link\s*=\s*["']([^"']+)["']/) || after.match(/link\s*=\s*["']([^"']+)["']/);
    const srcMatch = before.match(/src\s*=\s*["']([^"']+)["']/) || after.match(/src\s*=\s*["']([^"']+)["']/);

    const linkUrl = linkMatch ? linkMatch[1] : null;
    const src = srcMatch ? srcMatch[1] : linkUrl; // Fallback to linkUrl if no src

    if (!src) {
      // No src or link found, return as-is (shouldn't happen)
      return match;
    }

    // If link equals src, it means redirect is unchecked (image links to itself)
    // Use src as href in this case
    const isRedirect = linkUrl && linkUrl !== src;
    const href = isRedirect ? linkUrl : src;

    // Remove clickable and link attributes
    const cleanedBefore = before.replace(/\s+/g, " ").trim();
    const cleanedAfter = after.replace(/\s+/g, " ").trim();

    const beforeWithoutAttrs = cleanedBefore
      .replace(/clickable\s*=\s*["'][^"']*["']/gi, "")
      .replace(/link\s*=\s*["'][^"']*["']/gi, "")
      .trim();
    const afterWithoutAttrs = cleanedAfter
      .replace(/clickable\s*=\s*["'][^"']*["']/gi, "")
      .replace(/link\s*=\s*["'][^"']*["']/gi, "")
      .trim();

    // Build the img tag
    let imgTag = "<img";
    if (beforeWithoutAttrs) {
      imgTag += ` ${beforeWithoutAttrs}`;
    }
    // Ensure src exists
    if (!beforeWithoutAttrs.includes('src=') && !afterWithoutAttrs.includes('src=')) {
      imgTag += ` src="${src}"`;
    }
    if (afterWithoutAttrs) {
      imgTag += ` ${afterWithoutAttrs}`;
    }
    imgTag += ">";

    // Use href (linkUrl if redirect, src if links to itself)
    return `<a href="${href}" target="_blank" rel="noopener noreferrer">${imgTag}</a>`;
  });

  // Handle images with link but no clickable (for backward compatibility, treat as non-clickable)
  // Match <img link="..." /> without clickable="true"
  const imgLinkRegex = /<img\s+([^>]*?)(?!clickable\s*=\s*["']true["'])link\s*=\s*["']([^"']+)["']([^>]*?)\/?>/gi;

  processed = processed.replace(imgLinkRegex, (match, before, linkUrl, after) => {
    // Remove the link attribute and add src attribute
    const cleanedBefore = before.replace(/\s+/g, " ").trim();
    const cleanedAfter = after.replace(/\s+/g, " ").trim();

    // Remove link attribute from the attributes string
    const beforeWithoutLink = cleanedBefore.replace(/link\s*=\s*["'][^"']*["']/gi, "").trim();
    const afterWithoutLink = cleanedAfter.replace(/link\s*=\s*["'][^"']*["']/gi, "").trim();

    // Build the img tag with src instead of link (NOT wrapped in anchor)
    let imgTag = "<img";
    if (beforeWithoutLink) {
      imgTag += ` ${beforeWithoutLink}`;
    }
    imgTag += ` src="${linkUrl}"`;
    if (afterWithoutLink) {
      imgTag += ` ${afterWithoutLink}`;
    }
    imgTag += ">";

    return imgTag;
  });

  return processed;
};

/**
 * Normalizes template placeholders so that {{<span>variable</span>}} (or any
 * HTML wrapping only the variable name) becomes {{variable}}. TipTap sometimes
 * wraps styled text in <span>, which breaks literal {{variable}} matching.
 */
const normalizeTemplatePlaceholders = (html: string): string => {
  return html.replace(/\{\{([\s\S]*?)\}\}/g, (_, inner) => {
    const variableName = inner.replace(/<[^>]+>/g, "").trim();
    return variableName ? `{{${variableName}}}` : `{{${inner}}}`;
  });
};

const escapeRegExp = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Replaces template variables in HTML content
 * Variables should be in the format {{variableName}}
 * - Normalizes placeholders first (strips HTML inside {{...}}, e.g. TipTap spans)
 * - Replaces literal {{key}} and HTML-entity-encoded form
 */
export const replaceTemplateVariables = (
  template: string,
  variables: EmailTemplateVariables
): string => {
  let result = normalizeTemplatePlaceholders(template);
  const replacement = (value: string | undefined) => value ?? "";

  Object.entries(variables).forEach(([key, value]) => {
    const val = replacement(value);

    // Literal {{key}}
    const literalRegex = new RegExp(`\\{\\{${escapeRegExp(key)}\\}\\}`, "g");
    result = result.replace(literalRegex, val);

    // HTML-entity-encoded {{key}} (&#123;&#123;key&#125;&#125;) - e.g. from TipTap saving href="{{reset_link}}"
    const encodedOpen = "&#123;&#123;";
    const encodedClose = "&#125;&#125;";
    const encodedPattern = encodedOpen + escapeRegExp(key) + encodedClose;
    result = result.split(encodedPattern).join(val);
  });

  return result;
};

/**
 * Processes email template content: replaces variables and processes image tags
 */
export const processEmailTemplate = (
  htmlContent: string,
  variables: EmailTemplateVariables
): string => {
  // First replace variables
  let processed = replaceTemplateVariables(htmlContent, variables);
  // Then process image tags
  processed = processImageTags(processed);
  return processed;
};

const FULL_HTML_DOCUMENT_PATTERN = /<!DOCTYPE|<html[\s>]/i;

/**
 * Wraps fragment HTML in a minimal document so the admin preview iframe
 * can render both house-style emails and legacy body snippets.
 */
export const wrapEmailHtmlForPreview = (html: string): string => {
  const trimmed = html.trim();
  if (!trimmed) {
    return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"></head><body></body></html>";
  }

  if (FULL_HTML_DOCUMENT_PATTERN.test(trimmed)) {
    return trimmed;
  }

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:16px;font-family:Arial,Helvetica,sans-serif;color:#111;}</style></head><body>${trimmed}</body></html>`;
};
