
import { describe, expect, it } from "vitest";

import {
  canTransitionAgentState,
  transitionAgentState,
} from "@/modules/agents/services/agent-state-transition.service";

describe("Agent State Transition Service", () => {
  describe("canTransitionAgentState", () => {
    it("allows valid lifecycle transitions", () => {
      expect(canTransitionAgentState("idle", "planning")).toBe(true);
      expect(canTransitionAgentState("planning", "executing")).toBe(true);
      expect(
        canTransitionAgentState("executing", "awaiting_approval"),
      ).toBe(true);
      expect(canTransitionAgentState("executing", "verifying")).toBe(true);
      expect(canTransitionAgentState("verifying", "completed")).toBe(true);
    });

    it("allows clarification and retry transitions", () => {
      expect(
        canTransitionAgentState("planning", "waiting_for_clarification"),
      ).toBe(true);
      expect(
        canTransitionAgentState("waiting_for_clarification", "planning"),
      ).toBe(true);
      expect(canTransitionAgentState("verifying", "retrying")).toBe(true);
      expect(canTransitionAgentState("retrying", "executing")).toBe(true);
    });

    it("allows cancellation from active states", () => {
      expect(canTransitionAgentState("idle", "cancelled")).toBe(true);
      expect(canTransitionAgentState("planning", "cancelled")).toBe(true);
      expect(canTransitionAgentState("executing", "cancelled")).toBe(true);
      expect(canTransitionAgentState("awaiting_approval", "cancelled")).toBe(
        true,
      );
    });

    it("rejects invalid transitions", () => {
      expect(canTransitionAgentState("idle", "completed")).toBe(false);
      expect(canTransitionAgentState("planning", "completed")).toBe(false);
      expect(canTransitionAgentState("awaiting_approval", "verifying")).toBe(
        false,
      );
      expect(canTransitionAgentState("completed", "planning")).toBe(false);
    });

    it("does not allow transitions out of terminal states", () => {
      for (const status of ["completed", "failed", "cancelled"] as const) {
        expect(canTransitionAgentState(status, "planning")).toBe(false);
        expect(canTransitionAgentState(status, "executing")).toBe(false);
      }
    });
  });

  describe("transitionAgentState", () => {
    it("returns the next status for a valid transition", () => {
      expect(transitionAgentState("idle", "planning")).toBe("planning");
    });

    it("throws for an invalid transition", () => {
      expect(() => transitionAgentState("idle", "completed")).toThrow(
        "Invalid agent state transition: idle -> completed.",
      );
    });
  });
});
