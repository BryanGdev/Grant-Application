import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";

export function buildDocx(title: string, body: string, meta: string[] = []): Document {
  const paragraphs = body.split(/\n{1,}/).map((line) => line.trim()).filter(Boolean);
  return new Document({
    creator: "KonnectGrant",
    title,
    sections: [{
      children: [
        new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: title })] }),
        ...meta.map((line) => new Paragraph({ children: [new TextRun({ text: line, italics: true, color: "666666" })] })),
        ...paragraphs.map((text) => new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 160 }, children: [new TextRun({ text })] })),
      ],
    }],
  });
}

export async function docxBlob(title: string, body: string, meta: string[] = []): Promise<Blob> {
  return Packer.toBlob(buildDocx(title, body, meta));
}

export async function docxBuffer(title: string, body: string, meta: string[] = []): Promise<Buffer> {
  return Packer.toBuffer(buildDocx(title, body, meta));
}

export function safeFileName(name: string): string {
  return (name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "document").slice(0, 60);
}
