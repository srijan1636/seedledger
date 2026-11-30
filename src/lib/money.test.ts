import { describe, it, expect } from "vitest";
import { formatPaise } from "./money";

describe("formatPaise", () => {
  it("formats rupees with Indian grouping", () => {
    expect(formatPaise(150000)).toBe("₹1,500.00");
    expect(formatPaise(123456789)).toBe("₹12,34,567.89");
  });

  it("pads small paise amounts", () => {
    expect(formatPaise(5)).toBe("₹0.05");
    expect(formatPaise(0)).toBe("₹0.00");
  });

  it("handles negatives", () => {
    expect(formatPaise(-250)).toBe("-₹2.50");
  });
});
