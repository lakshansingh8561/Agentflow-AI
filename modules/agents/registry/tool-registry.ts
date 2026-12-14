
import type { AgentTool } from "@/modules/agents/registry/tool.types";

/**
 * Central registry responsible for managing tools available to the agent.
 */
class ToolRegistry {
  private readonly tools = new Map<string, AgentTool>();

  /**
   * Register a tool so the agent can discover it.
   * Duplicate tool names are rejected to prevent accidental replacement.
   */
  register(tool: AgentTool): void {
    const name = tool.metadata.name.trim();

    if (!name) {
      throw new Error("Tool name cannot be empty.");
    }

    if (this.tools.has(name)) {
      throw new Error(`Tool "${name}" is already registered.`);
    }

    this.tools.set(name, tool);
  }

  /**
   * Retrieve a registered tool by its name.
   */
  get(name: string): AgentTool {
    const tool = this.tools.get(name);

    if (!tool) {
      throw new Error(`Tool "${name}" is not registered.`);
    }

    return tool;
  }

  /**
   * Check whether a tool is registered.
   */
  has(name: string): boolean {
    return this.tools.has(name);
  }

  /**
   * Return all registered tools.
   */
  getAll(): AgentTool[] {
    return Array.from(this.tools.values());
  }

  /**
   * Return metadata for all registered tools.
   */
  getMetadata() {
    return this.getAll().map((tool) => tool.metadata);
  }

  /**
 * Discover tools using optional category, tags, and permission filters.
 */
    discover(filters?: {
        category?: string;
        tags?: string[];
        permissions?: string[];
    }): AgentTool[] {
            return this.getAll().filter((tool) => {
                const metadata = tool.metadata;

                if (
                    filters?.category &&
                    metadata.category !== filters.category
                ) {
                    return false;
                }

                if (
                    filters?.tags?.length &&
                    !filters.tags.every((tag) => metadata.tags.includes(tag))
                ) {
                    return false;
                }

                if (
                    filters?.permissions?.length &&
                    !filters.permissions.every((permission) =>
                        metadata.requiredPermissions.includes(permission)
                    )
                ) {
                    return false;
                }

                return true;
            });
        }
}

/** Shared registry instance used throughout the agent system. */
export const toolRegistry = new ToolRegistry();
