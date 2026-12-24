import { Document, Packer, Paragraph } from "docx";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractOpportunityFile, MAX_OPPORTUNITY_FILE_BYTES } from "./opportunity-file";

afterEach(() => {
  vi.doUnmock("pdfjs-dist");
  vi.resetModules();
});

describe("opportunity document extraction", () => {
  it("extracts UTF-8 text and DOCX text without truncating it", async () => {
    const text = "Funding opportunity for community programs.";
    expect((await extractOpportunityFile(new File([text], "opportunity.txt"))).text).toBe(text);
    const bytes = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph(text)] }] }));
    const docx = new File([new Uint8Array(bytes)], "opportunity.docx");
    expect((await extractOpportunityFile(docx)).text).toContain(text);
  });

  it("reports unsupported, oversized, empty, and invalid text files", async () => {
    await expect(extractOpportunityFile(new File(["text"], "opportunity.doc"))).rejects.toThrow("PDF, DOCX, or UTF-8");
    await expect(extractOpportunityFile(new File([new Uint8Array(MAX_OPPORTUNITY_FILE_BYTES + 1)], "large.txt"))).rejects.toThrow("5 MB");
    await expect(extractOpportunityFile(new File([], "empty.txt"))).rejects.toThrow("empty");
    await expect(extractOpportunityFile(new File([new Uint8Array([0xff])], "bad.txt"))).rejects.toThrow("UTF-8");
    await expect(extractOpportunityFile(new File([" ".repeat(20)], "blank.txt"))).rejects.toThrow("No readable text");
  });

  it("preserves text over the analysis limit for review but rejects over 200,000 characters", async () => {
    const text = "a".repeat(30001);
    expect((await extractOpportunityFile(new File([text], "long.txt"))).text).toBe(text);
    await expect(extractOpportunityFile(new File(["a".repeat(200001)], "long.txt"))).rejects.toThrow("200,000");
  });

  it("rejects PDFs over 100 pages and releases the reader", async () => {
    const destroy = vi.fn();
    vi.doMock("pdfjs-dist", () => ({ GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.resolve({ numPages: 101 }), destroy }) }));
    await expect(extractOpportunityFile(new File(["PDF"], "long.pdf"))).rejects.toThrow("100 pages");
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("warns when PDF pages have no extractable text", async () => {
    const destroy = vi.fn();
    vi.doMock("pdfjs-dist", () => ({ GlobalWorkerOptions: {}, getDocument: () => ({
      promise: Promise.resolve({ numPages: 2, getPage: async (index: number) => ({
        getTextContent: async () => ({ items: index === 1 ? [{ str: "Readable page", hasEOL: true }] : [] }),
        cleanup: vi.fn(),
      }) }),
      destroy,
    }) }));
    const result = await extractOpportunityFile(new File(["PDF"], "scan.pdf"));
    expect(result.text).toBe("Readable page");
    expect(result.notice).toContain("1 page had no readable text");
    expect(destroy).toHaveBeenCalledOnce();
  });
});
