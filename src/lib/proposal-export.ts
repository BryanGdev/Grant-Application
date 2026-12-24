import type { ProposalWorkspaceDraft } from "./proposal-workspace";

export async function downloadProposal(draft: ProposalWorkspaceDraft, format: "pdf" | "docx") {
  const { safeFileName } = await import("./docx");
  let blob: Blob;
  if (format === "docx") {
    const { docxBlob } = await import("./docx");
    blob = await docxBlob(draft.title, draft.text, draft.funder ? [`Funder: ${draft.funder}`] : []);
  } else {
    const [pdf, fonts] = await Promise.all([import("pdfmake/build/pdfmake"), import("pdfmake/build/vfs_fonts")]);
    const document = pdf.createPdf({
      info: { title: draft.title },
      content: [
        { text: draft.title, fontSize: 18, bold: true, margin: [0, 0, 0, 12] },
        ...(draft.funder ? [{ text: `Funder: ${draft.funder}`, italics: true, margin: [0, 0, 0, 12] as [number, number, number, number] }] : []),
        { text: draft.text, fontSize: 11 },
      ],
      defaultStyle: { font: "Roboto" },
    }, undefined, undefined, fonts.default);
    const stream = document.getStream();
    blob = await new Promise<Blob>((resolve, reject) => {
      const chunks: ArrayBuffer[] = [];
      stream.on("data", (chunk: Uint8Array) => chunks.push(Uint8Array.from(chunk).buffer));
      stream.on("error", reject);
      stream.on("end", () => resolve(new Blob(chunks, { type: "application/pdf" })));
      stream.end();
    });
    const reader = await import("pdfjs-dist");
    reader.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const loading = reader.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, useWorkerFetch: false });
    try {
      const pdfDocument = await loading.promise;
      let actual = "";
      for (let index = 1; index <= pdfDocument.numPages; index++) {
        const page = await pdfDocument.getPage(index);
        const content = await page.getTextContent();
        actual += content.items.map((item) => "str" in item ? item.str : "").join("");
        page.cleanup();
      }
      const normalize = (text: string) => text.normalize("NFKC").replace(/\s/g, "");
      const expected = `${draft.title}${draft.funder ? `Funder: ${draft.funder}` : ""}${draft.text}`;
      if (normalize(actual) !== normalize(expected)) throw new Error("The PDF could not faithfully represent all of this text. Download the Word document instead.");
    } finally {
      await loading.destroy();
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = `${safeFileName(draft.title)}.${format}`;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
