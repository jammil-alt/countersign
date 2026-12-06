import { describe, expect, it } from "vitest";
import { FORM_MESSAGE_WORDS } from "../i18n/forms";
import { emailHtml } from "./layout";

describe("a plain email's HTML part", () => {
  const text = FORM_MESSAGE_WORDS.en.text({
    client: "Sandbox",
    title: "UCC filings to explain",
    due: "December 17, 2026",
    link: "https://staging.mezonas.com/f/eyJ0Ijoi.abc_-1",
    name: "Dana",
  });

  it("greets by first name and puts the form's link on its own line", () => {
    expect(text.startsWith("Hi Dana,\n\n")).toBe(true);
    expect(text).toContain("\n\nOpen the form: https://staging.mezonas.com/f/eyJ0Ijoi.abc_-1");
  });

  it("shows the form's link as a button, the rest escaped", () => {
    const html = emailHtml(`${text}\n\nInes at Mezonas <&>\n\nRef: M-FA7VHC`) ?? "";
    expect(html).toContain('<a href="https://staging.mezonas.com/f/eyJ0Ijoi.abc_-1"');
    expect(html).toContain(">Open the form</a>");
    expect(html).toContain("Ines at Mezonas &lt;&amp;&gt;");
    expect(html).not.toContain("Open the form: ");
  });

  it("leaves every other email text only, and never makes a button of another site's link", () => {
    expect(emailHtml("Hi Dana,\n\nSee https://staging.mezonas.com/f/abc")).toBeNull();
    expect(emailHtml("Hi,\n\nOpen the form: https://mezonas.com.evil.example/f/abcd")).toBeNull();
    expect(emailHtml("Hi,\n\nOpen the form: https://evil.example/f/abcd")).toBeNull();
  });
});
