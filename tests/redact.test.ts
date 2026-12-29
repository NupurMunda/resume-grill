import { describe, expect, it } from "vitest";
import { redact } from "@/lib/redact";
import { SAMPLE_RESUME } from "./make-pdf";

describe("redact", () => {
  const out = redact(SAMPLE_RESUME.join("\n"));

  it("drops the header with name, contacts and address", () => {
    for (const secret of ["Asha", "Verma", "example.com", "98765", "linkedin", "github", "MG Road", "560038"]) {
      expect(out).not.toContain(secret);
    }
    expect(out.startsWith("Experience")).toBe(true);
  });

  it("keeps technologies, dates and measured claims", () => {
    for (const fact of ["Node.js", "Socket.io", "2023 - 2025", "2,000 orders", "40%"]) expect(out).toContain(fact);
  });

  it("redacts contacts and the name found further down", () => {
    const text = redact(
      ["Asha Verma", "Projects", "Portfolio at https://asha.dev and asha-verma.com", "Mail a.v@mail.co.in or call (987) 654-3210", "Built by Asha Verma"].join("\n"),
    );
    expect(text).toContain("[link removed]");
    expect(text).toContain("[email removed]");
    expect(text).toContain("[phone removed]");
    expect(text).toContain("[name removed]");
    expect(text).not.toMatch(/asha|654-3210/i);
  });

  it("still redacts when there are no section headings", () => {
    const text = redact("Asha Verma\nI build APIs. asha@example.com +919876543210");
    expect(text).toBe("I build APIs. [email removed] [phone removed]");
  });

  it("keeps a section written on one line", () => {
    const text = redact("Asha Verma\nasha@example.com\nSkills: Java, React\nProjects\nChat app");
    expect(text).toBe("Skills: Java, React\nProjects\nChat app");
  });

  it("doesn't throw away a long stretch before the first recognised heading", () => {
    const body = Array.from({ length: 20 }, (_, i) => `Shipped feature ${i}`);
    const text = redact(["Asha Verma", "Where I have worked", ...body, "Education", "B.Tech"].join("\n"));
    expect(text).toContain("Shipped feature 0");
    expect(text).not.toContain("Asha");
  });

  it("leaves year lists and ordinary numbers alone", () => {
    const text = redact("Education\n2019 2020 2021\nServed 1000000 requests");
    expect(text).toContain("2019 2020 2021");
    expect(text).toContain("1000000");
  });
});
