
import { describe, expect, it } from "vitest";

import { validateJsonOutput } from "./json-schema-validator";

describe("validateJsonOutput", () => {
  const schema = {
    type: "object",
    properties: {
      businessName: { type: "string" },
      industry: { type: "string" },
    },
    required: ["businessName", "industry"],
    additionalProperties: false,
  };

  it("accepts valid JSON matching the schema", () => {
    const content = JSON.stringify({
      businessName: "Genpire",
      industry: "E-commerce",
    });

    expect(validateJsonOutput(content, schema)).toEqual({
      businessName: "Genpire",
      industry: "E-commerce",
    });
  });

  it("rejects invalid JSON syntax", () => {
    expect(() =>
      validateJsonOutput('{"businessName": "Genpire"', schema),
    ).toThrow("The AI provider returned invalid JSON.");
  });

  it("rejects JSON that does not match the schema", () => {
    const content = JSON.stringify({
      businessName: "Genpire",
    });

    expect(() =>
      validateJsonOutput(content, schema),
    ).toThrow("does not match the requested JSON Schema");
  });

  it("rejects incorrect property types", () => {
    const content = JSON.stringify({
      businessName: "Genpire",
      industry: 123,
    });

    expect(() =>
      validateJsonOutput(content, schema),
    ).toThrow("does not match the requested JSON Schema");
  });

  it("rejects additional properties", () => {
    const content = JSON.stringify({
      businessName: "Genpire",
      industry: "E-commerce",
      extra: true,
    });

    expect(() =>
      validateJsonOutput(content, schema),
    ).toThrow("does not match the requested JSON Schema");
  });
});
