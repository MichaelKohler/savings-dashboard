import { vi } from "vitest";
import { z } from "zod";

interface ActionDefinition {
  input: z.ZodType;
  handler(input: unknown, context: unknown): Promise<unknown>;
}

const definitions = new WeakMap<object, ActionDefinition>();

const createMockAction = () =>
  vi.fn().mockResolvedValue({ data: { success: true }, error: undefined });

export const actions = {
  login: createMockAction(),
  logout: createMockAction(),
  createAccount: createMockAction(),
  updateAccount: createMockAction(),
  deleteAccount: createMockAction(),
  createBalance: createMockAction(),
  updateBalance: createMockAction(),
  deleteBalance: createMockAction(),
  createGroup: createMockAction(),
  updateGroup: createMockAction(),
  deleteGroup: createMockAction(),
  createType: createMockAction(),
  updateType: createMockAction(),
  deleteType: createMockAction(),
  startPasskeyRegistration: createMockAction(),
  finishPasskeyRegistration: createMockAction(),
  deletePasskey: createMockAction(),
  startPasskeyLogin: createMockAction(),
  finishPasskeyLogin: createMockAction(),
};

export const defineAction = (
  definition: Pick<ActionDefinition, "handler"> & Partial<ActionDefinition>
) => {
  definitions.set(definition, { input: z.unknown(), ...definition });
  return definition;
};

/** Looks up what an action was defined with, so tests can call `input` and `handler`. */
export const getActionDefinition = (action: object) => {
  const definition = definitions.get(action);
  if (!definition) {
    throw new Error("The action was not created with the mocked defineAction");
  }

  return definition;
};

export const isInputError = vi.fn().mockReturnValue(false);
export const isActionError = vi.fn().mockReturnValue(false);

export class ActionError extends Error {
  code: string;

  constructor({ code, message }: { code: string; message?: string }) {
    super(message);
    this.code = code;
  }
}
