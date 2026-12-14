import { describe, expect, it } from "vitest";

import {
  TriggerNodeConfigSchema,
  TriggerNodeInputSchema,
  TriggerNodeOutputSchema,
} from "./trigger.schema";

describe("TriggerNodeConfigSchema", () => {
  it("accepts a manual trigger", () => {
    expect(
      TriggerNodeConfigSchema.safeParse({
        triggerType: "manual",
      }).success,
    ).toBe(true);
  });

  it("accepts an event trigger with an event name", () => {
    expect(
      TriggerNodeConfigSchema.safeParse({
        triggerType: "event",
        eventName: "customer.created",
      }).success,
    ).toBe(true);
  });

  it("rejects an event trigger without an event name", () => {
    expect(
      TriggerNodeConfigSchema.safeParse({
        triggerType: "event",
      }).success,
    ).toBe(false);
  });

  it("accepts a webhook trigger with a path", () => {
    expect(
      TriggerNodeConfigSchema.safeParse({
        triggerType: "webhook",
        webhookPath: "/api/webhooks/customer",
      }).success,
    ).toBe(true);
  });

  it("rejects a webhook trigger without a path", () => {
    expect(
      TriggerNodeConfigSchema.safeParse({
        triggerType: "webhook",
      }).success,
    ).toBe(false);
  });

  it("rejects event-specific fields on manual triggers", () => {
    expect(
      TriggerNodeConfigSchema.safeParse({
        triggerType: "manual",
        eventName: "customer.created",
      }).success,
    ).toBe(false);
  });
});

describe("TriggerNodeInputSchema", () => {
  it("accepts valid trigger input", () => {
    expect(
      TriggerNodeInputSchema.safeParse({
        payload: { customerId: "customer-123" },
        triggeredAt: "2026-12-07T10:00:00.000Z",
        source: "manual",
      }).success,
    ).toBe(true);
  });

  it("rejects invalid timestamps", () => {
    expect(
      TriggerNodeInputSchema.safeParse({
        payload: {},
        triggeredAt: "invalid-date",
        source: "manual",
      }).success,
    ).toBe(false);
  });
});

describe("TriggerNodeOutputSchema", () => {
  it("accepts valid trigger output", () => {
    expect(
      TriggerNodeOutputSchema.safeParse({
        eventName: "workflow.manual",
        payload: { customerId: "customer-123" },
        triggeredAt: "2026-12-07T10:00:00.000Z",
      }).success,
    ).toBe(true);
  });

  it("rejects output without an event name", () => {
    expect(
      TriggerNodeOutputSchema.safeParse({
        payload: {},
        triggeredAt: "2026-12-07T10:00:00.000Z",
      }).success,
    ).toBe(false);
  });
});