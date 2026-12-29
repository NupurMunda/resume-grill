import { extractText, getDocumentProxy } from "unpdf";
import { UserError } from "./errors";

export const MAX_PDF_BYTES = 2 * 1024 * 1024;
export const MAX_PDF_PAGES = 4;

export async function extractResumeText(bytes: Uint8Array): Promise<string> {
  if (bytes.byteLength > MAX_PDF_BYTES) throw new UserError("That file is over 2 MB. Please upload a smaller PDF.");
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") throw new UserError("Please upload a PDF file.");

  let pages: string[];
  try {
    const pdf = await getDocumentProxy(bytes, { verbosity: 0 });
    try {
      if (pdf.numPages > MAX_PDF_PAGES) throw new UserError("Please upload a resume of 4 pages or fewer.");
      pages = (await extractText(pdf)).text;
    } finally {
      await pdf.loadingTask.destroy();
    }
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError("We couldn't open that PDF. It may be damaged or password protected.");
  }

  const text = pages.join("\n").trim();
  if (text.length < 100) {
    throw new UserError("We couldn't find text in that PDF. If it is a scan or an image, please upload another file.");
  }
  return text;
}
