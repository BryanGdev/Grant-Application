export const MAX_OPPORTUNITY_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_OPPORTUNITY_TEXT = 30000;
const MAX_EXTRACTED_TEXT = 200000;
const MAX_PDF_PAGES = 100;

export async function extractOpportunityFile(file: File): Promise<{ text: string; notice: string }> {
  if (!file.size) throw new Error("The file is empty. Choose a file containing an announcement.");
  if (file.size > MAX_OPPORTUNITY_FILE_BYTES) throw new Error("Choose a file no larger than 5 MB.");
  const extension = file.name.toLowerCase().split(".").pop();
  if (!["pdf", "docx", "txt"].includes(extension ?? "")) throw new Error("Choose a PDF, DOCX, or UTF-8 text file.");

  const buffer = await file.arrayBuffer();
  let text: string;
  let notice = "";
  if (extension === "txt") {
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
    catch { throw new Error("This text file is not valid UTF-8. Save it as UTF-8 and try again."); }
    if (text.includes("\0")) throw new Error("This text file contains unsupported binary data.");
  } else if (extension === "docx") {
    const { default: mammoth } = await import("mammoth/mammoth.browser.js");
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    text = result.value;
    notice = "Check the extracted text against the original; document formatting and images are not included.";
  } else {
    const pdf = await import("pdfjs-dist");
    pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const loading = pdf.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, useWorkerFetch: false });
    try {
      const document = await loading.promise;
      if (document.numPages > MAX_PDF_PAGES) throw new Error("This PDF has more than 100 pages. Upload a shorter document.");
      const pages: string[] = [];
      let total = 0;
      let emptyPages = 0;
      for (let index = 1; index <= document.numPages; index++) {
        const page = await document.getPage(index);
        const content = await page.getTextContent();
        const pageText = content.items.map((item) => "str" in item ? `${item.str}${item.hasEOL ? "\n" : " "}` : "").join("").trim();
        if (!pageText) emptyPages++;
        total += pageText.length;
        if (total > MAX_EXTRACTED_TEXT) throw new Error("This document contains more than 200,000 characters. Upload a shorter document.");
        pages.push(pageText);
        page.cleanup();
      }
      text = pages.join("\n\n");
      notice = emptyPages
        ? `${emptyPages} page${emptyPages === 1 ? "" : "s"} had no readable text. Scanned pages require OCR; check the original and add any missing text.`
        : "Check the extracted text against the original; document formatting and images are not included.";
    } finally {
      await loading.destroy();
    }
  }
  text = text.trim();
  if (!text) throw new Error("No readable text was found. Scanned documents require OCR; use a text-based file or paste the text.");
  if (text.length > MAX_EXTRACTED_TEXT) throw new Error("This document contains more than 200,000 characters. Upload a shorter document.");
  return { text, notice };
}
