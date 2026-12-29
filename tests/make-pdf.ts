/** Builds a small text PDF for tests, one string array per page. */
export function makePdf(pages: string[][]): Uint8Array {
  const escape = (s: string) => s.replace(/[\\()]/g, "\\$&");
  const pageIds = pages.map((_, i) => 4 + i * 2);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  pages.forEach((lines, i) => {
    const stream = lines.map((l, n) => `BT /F1 11 Tf 50 ${780 - n * 16} Td (${escape(l)}) Tj ET`).join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[i] + 1} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  });
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

/** A made-up resume. */
export const SAMPLE_RESUME = [
  "Asha Verma",
  "asha.verma@example.com | +91 98765 43210",
  "linkedin.com/in/asha-example | github.com/asha-example",
  "12 MG Road, Indiranagar, Bengaluru 560038",
  "Experience",
  "Software Engineer, Acme Retail, 2023 - 2025",
  "Built an order pipeline with Kafka and Node.js handling 2,000 orders a minute",
  "Cut checkout latency 40% by caching with Redis",
  "Projects",
  "Splitwise Lite: expense sharing app using React and PostgreSQL",
  "Skills",
  "Java, Kafka, Redis, Node.js, PostgreSQL, React, Socket.io",
];
