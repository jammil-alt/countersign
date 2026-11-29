import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { PhoneInput, phoneForApi, phoneForField } from "./PhoneInput";

function Harness() {
  const [v, setV] = useState("");
  return (
    <>
      <PhoneInput aria-label="Phone" value={v} onChange={setV} />
      <span data-testid="sent">{phoneForApi(v)}</span>
    </>
  );
}

describe("PhoneInput", () => {
  it("takes ten digits and shows them as (###) ###-####, sending E.164", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const field = screen.getByLabelText("Phone");
    await user.type(field, "5125550177");
    await user.tab();
    expect(field).toHaveValue("(512) 555-0177");
    expect(screen.getByTestId("sent")).toHaveTextContent("+15125550177");
  });

  it("leaves another country's number as typed, and shows a stored one formatted", () => {
    expect(phoneForApi("+44 7700 900123")).toBe("+447700900123");
    expect(phoneForApi("555")).toBe("555");
    expect(phoneForApi("  ")).toBe("");
    expect(phoneForField("+15125550177")).toBe("(512) 555-0177");
    expect(phoneForField(null)).toBe("");
  });
});
