import { api } from '@/lib/api-client';

// ── Types ────────────────────────────────────────────────────

interface DownloadUrlResponse {
  data: {
    url: string;
    expiresAt: string;
    contentType: string;
  };
}

// ── Content Type Mapping ─────────────────────────────────────

const FORMAT_CONTENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
};

const FORMAT_EXTENSIONS: Record<string, string> = {
  'application/pdf': '.pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'text/csv': '.csv',
};

// ── Download Report ──────────────────────────────────────────

/**
 * Downloads a report file by fetching a signed URL from the API
 * and triggering a browser download with the correct filename.
 *
 * @param reportId - The report ID to download
 * @param filename - The desired filename for the downloaded file
 * @param format - Optional format hint (pdf, xlsx, csv) for fallback content type
 */
export async function downloadReport(
  reportId: string,
  filename: string,
  format?: string
): Promise<void> {
  try {
    // Fetch signed download URL from the API
    const response = await api.get<DownloadUrlResponse>(
      `/reports/${reportId}/download`
    );

    const { url, contentType } = response.data.data;

    // Fetch the actual file content from the signed URL
    const fileResponse = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: contentType || FORMAT_CONTENT_TYPES[format?.toLowerCase() ?? 'pdf'] || 'application/octet-stream',
      },
    });

    if (!fileResponse.ok) {
      throw new Error(`Download failed with status ${fileResponse.status}`);
    }

    const blob = await fileResponse.blob();

    // Ensure filename has the correct extension
    const resolvedFilename = ensureExtension(
      filename,
      contentType || FORMAT_CONTENT_TYPES[format?.toLowerCase() ?? 'pdf']
    );

    // Trigger browser download
    triggerBrowserDownload(blob, resolvedFilename);
  } catch (error) {
    console.error('[Report Download] Failed:', error);
    throw error;
  }
}

// ── Client-Side Download (for locally generated reports) ─────

/**
 * Downloads a report from a Blob directly (for client-side generated content).
 *
 * @param blob - The file blob
 * @param filename - The desired filename
 */
export function downloadBlob(blob: Blob, filename: string): void {
  triggerBrowserDownload(blob, filename);
}

// ── Helpers ──────────────────────────────────────────────────

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';

  document.body.appendChild(link);
  link.click();

  // Cleanup after a short delay to ensure download starts
  setTimeout(() => {
    URL.revokeObjectURL(url);
    document.body.removeChild(link);
  }, 150);
}

function ensureExtension(filename: string, contentType?: string): string {
  if (!contentType) return filename;

  const extension = FORMAT_EXTENSIONS[contentType];
  if (!extension) return filename;

  // Check if filename already has the correct extension
  if (filename.toLowerCase().endsWith(extension)) return filename;

  // Check if filename has any extension
  const lastDot = filename.lastIndexOf('.');
  if (lastDot > 0) {
    // Replace existing extension
    return filename.substring(0, lastDot) + extension;
  }

  // Append extension
  return filename + extension;
}

// ── Format Helpers ───────────────────────────────────────────

export function getFormatIcon(format: string): 'pdf' | 'xlsx' | 'csv' {
  const lower = format.toLowerCase();
  if (lower === 'xlsx' || lower === 'xls') return 'xlsx';
  if (lower === 'csv') return 'csv';
  return 'pdf';
}

export function getFormatMimeType(format: string): string {
  return FORMAT_CONTENT_TYPES[format.toLowerCase()] || 'application/octet-stream';
}
