import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { containsLikelySecret } from "./security.ts";

export type SupportedDocType = "text" | "markdown" | "note" | "pdf" | "docx" | "csv" | "json";

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 MB raw file limit
export const MAX_EXTRACTED_CHARS = 120_000;

export interface ParsedDocumentResult {
  title: string;
  fileName: string;
  sourceType: SupportedDocType;
  byteSize: number;
  content: string;
  pageCount?: number;
  truncated: boolean;
  warnings: string[];
}

const ALLOWED_EXT_TO_TYPE: Record<string, SupportedDocType> = {
  ".txt": "text",
  ".text": "text",
  ".md": "markdown",
  ".markdown": "markdown",
  ".csv": "csv",
  ".json": "json",
  ".pdf": "pdf",
  ".docx": "docx",
};

function sanitizeExtractedText(raw: string): string {
  // Remove null bytes and non-printable control chars while preserving newlines/tabs/Unicode (incl. Devanagari)
  return raw
    .replace(/\u0000/g, "")
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]{3,}/g, "  ")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

function getFileExtension(fileName: string): string {
  const clean = fileName.trim().toLowerCase();
  const dot = clean.lastIndexOf(".");
  if (dot < 0) return "";
  return clean.slice(dot);
}

function inferTypeFromMimeOrExt(fileName: string, mimeType?: string): SupportedDocType | null {
  const ext = getFileExtension(fileName);
  if (ext && ALLOWED_EXT_TO_TYPE[ext]) return ALLOWED_EXT_TO_TYPE[ext];

  const m = (mimeType || "").toLowerCase().split(";")[0].trim();
  if (m === "application/pdf") return "pdf";
  if (
    m === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    m === "application/msword"
  ) {
    return "docx";
  }
  if (m === "text/markdown") return "markdown";
  if (m === "text/csv") return "csv";
  if (m === "application/json") return "json";
  if (m === "text/plain") return "text";
  return null;
}

function isPdfMagic(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
}

function isZipMagic(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
}

export function cleanSafeFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() || "document.txt";
  return base.replace(/[^\p{L}\p{N}._ -]+/gu, "_").slice(0, 120) || "document.txt";
}

export async function parseUploadedDocumentBuffer(options: {
  fileName: string;
  mimeType?: string;
  buffer: Buffer;
  titleOverride?: string;
}): Promise<ParsedDocumentResult> {
  const safeName = cleanSafeFileName(options.fileName);
  const { buffer } = options;

  if (!buffer || buffer.length === 0) {
    throw Object.assign(new Error("Uploaded file is empty."), { status: 400, code: "EMPTY_FILE" });
  }
  if (buffer.length > MAX_DOCUMENT_BYTES) {
    throw Object.assign(
      new Error(`File exceeds maximum allowed size (${Math.round(MAX_DOCUMENT_BYTES / (1024 * 1024))} MB).`),
      { status: 413, code: "FILE_TOO_LARGE" }
    );
  }

  const detectedType = inferTypeFromMimeOrExt(safeName, options.mimeType);
  if (!detectedType) {
    throw Object.assign(
      new Error("Unsupported file format. Allowed: PDF, DOCX, TXT, MD, CSV, JSON."),
      { status: 400, code: "UNSUPPORTED_FILE_TYPE" }
    );
  }

  const warnings: string[] = [];
  let extracted = "";
  let pageCount: number | undefined;

  if (detectedType === "pdf") {
    if (!isPdfMagic(buffer)) {
      throw Object.assign(
        new Error("Invalid PDF file signature. Upload a genuine PDF document."),
        { status: 400, code: "INVALID_PDF" }
      );
    }
    try {
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      pageCount = pdf.numPages;
      const result = await extractText(pdf, { mergePages: true });
      extracted = Array.isArray(result.text) ? result.text.join("\n\n") : String(result.text || "");
      await (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.();
      if (!extracted.trim()) {
        throw Object.assign(
          new Error(
            "No selectable text found in this PDF (it may be a scanned image PDF). Try a text-based PDF or OCR it first."
          ),
          { status: 422, code: "PDF_NO_TEXT" }
        );
      }
    } catch (err) {
      if ((err as { status?: number }).status) throw err;
      throw Object.assign(
        new Error(`Unable to parse PDF document: ${err instanceof Error ? err.message : "corrupt file"}`),
        { status: 422, code: "PDF_PARSE_FAILED" }
      );
    }
  } else if (detectedType === "docx") {
    if (!isZipMagic(buffer)) {
      throw Object.assign(
        new Error("Invalid DOCX file signature. Only modern .docx files are supported (not legacy .doc)."),
        { status: 400, code: "INVALID_DOCX" }
      );
    }
    try {
      const res = await mammoth.extractRawText({ buffer });
      extracted = res.value || "";
      if (res.messages?.length) {
        warnings.push(...res.messages.slice(0, 3).map((m) => m.message));
      }
      if (!extracted.trim()) {
        throw Object.assign(new Error("No readable text found inside the DOCX file."), {
          status: 422,
          code: "DOCX_NO_TEXT",
        });
      }
    } catch (err) {
      if ((err as { status?: number }).status) throw err;
      throw Object.assign(
        new Error(`Unable to parse DOCX document: ${err instanceof Error ? err.message : "corrupt file"}`),
        { status: 422, code: "DOCX_PARSE_FAILED" }
      );
    }
  } else if (detectedType === "json") {
    const rawText = buffer.toString("utf8");
    try {
      const parsed = JSON.parse(rawText);
      extracted = JSON.stringify(parsed, null, 2);
    } catch {
      warnings.push("JSON could not be strictly parsed; indexed as plain text.");
      extracted = rawText;
    }
  } else {
    extracted = buffer.toString("utf8");
  }

  let clean = sanitizeExtractedText(extracted);
  if (!clean) {
    throw Object.assign(new Error("Document contains no readable text after cleaning."), {
      status: 422,
      code: "EMPTY_EXTRACTED_TEXT",
    });
  }

  let truncated = false;
  if (clean.length > MAX_EXTRACTED_CHARS) {
    clean = clean.slice(0, MAX_EXTRACTED_CHARS);
    truncated = true;
    warnings.push(`Document exceeded ${MAX_EXTRACTED_CHARS.toLocaleString()} characters and was truncated for indexing.`);
  }

  if (containsLikelySecret(clean)) {
    throw Object.assign(
      new Error("Document rejected for security: potential password, OTP, private key, or API key pattern detected."),
      { status: 400, code: "SECRET_DETECTED" }
    );
  }

  const baseTitle = options.titleOverride?.trim() || safeName.replace(/\.[^.]+$/, "");
  const title = baseTitle.slice(0, 120) || safeName;

  return {
    title,
    fileName: safeName,
    sourceType: detectedType,
    byteSize: buffer.length,
    content: clean,
    pageCount,
    truncated,
    warnings,
  };
}
