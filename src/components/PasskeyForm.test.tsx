import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActionError, actions, isInputError } from "astro:actions";

import PasskeyForm from "~/components/PasskeyForm";

const options = {
  challenge: "Y2hhbGxlbmdl",
  rp: { name: "Savings", id: "localhost" },
  user: { id: "dXNlcg", name: "a@example.com", displayName: "" },
  pubKeyCredParams: [],
};

const credential = {
  id: "Y3JlZA",
  rawId: new Uint8Array([1]).buffer,
  type: "public-key",
  response: {
    attestationObject: new Uint8Array([2]).buffer,
    clientDataJSON: new Uint8Array([3]).buffer,
  },
  getClientExtensionResults: () => ({}),
};

const originalCredentials = Object.getOwnPropertyDescriptor(
  navigator,
  "credentials"
);
const createCredential = vi.fn();

async function submit(name = "  Laptop  ") {
  const user = userEvent.setup();
  render(<PasskeyForm />);
  await user.type(screen.getByLabelText("Passkey name"), name);
  await user.type(screen.getByLabelText("Password"), "secret-password");
  await user.click(screen.getByRole("button", { name: "Add passkey" }));
}

describe("PasskeyForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("PublicKeyCredential", vi.fn());
    Object.defineProperty(navigator, "credentials", {
      configurable: true,
      value: { create: createCredential },
    });
    createCredential.mockResolvedValue(credential);
    vi.spyOn(window.location, "reload").mockImplementation(vi.fn());
    vi.mocked(actions.startPasskeyRegistration).mockResolvedValue({
      data: { options },
      error: undefined,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(isInputError).mockReturnValue(false);
    if (originalCredentials) {
      Object.defineProperty(navigator, "credentials", originalCredentials);
    } else {
      Reflect.deleteProperty(navigator, "credentials");
    }
  });

  it("registers the passkey with a trimmed name and reloads", async () => {
    await submit();

    await waitFor(() => expect(window.location.reload).toHaveBeenCalled());
    expect(actions.startPasskeyRegistration).toHaveBeenCalledWith({
      password: "secret-password",
    });
    expect(actions.finishPasskeyRegistration).toHaveBeenCalledWith({
      name: "Laptop",
      response: expect.objectContaining({ id: "Y3JlZA" }),
    });
  });

  it("keeps the browser from restoring the button state on reload", () => {
    render(<PasskeyForm />);

    expect(screen.getByRole("button", { name: "Add passkey" })).toHaveAttribute(
      "autocomplete",
      "off"
    );
  });

  it("requires a name that is not blank", async () => {
    await submit("   ");

    expect(screen.getByRole("alert")).toHaveTextContent("Name is required");
    expect(actions.startPasskeyRegistration).not.toHaveBeenCalled();
  });

  it("shows a loading state while adding", async () => {
    createCredential.mockReturnValue(new Promise(vi.fn()));
    await submit();

    expect(
      screen.getByRole("button", { name: "Adding passkey..." })
    ).toBeDisabled();
  });

  it("explains that the browser does not support passkeys", () => {
    vi.stubGlobal("PublicKeyCredential", undefined);
    render(<PasskeyForm />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "This browser does not support passkeys."
    );
    expect(screen.getByRole("button", { name: "Add passkey" })).toBeDisabled();
  });

  it.each([
    [
      "NotAllowedError",
      "Adding the passkey was cancelled or timed out. No passkey was added.",
    ],
    [
      "InvalidStateError",
      "This device already has a passkey for your account.",
    ],
    ["UnknownError", "Failed to add passkey"],
  ])("shows a friendly message for %s", async (errorName, message) => {
    createCredential.mockRejectedValue(new DOMException("nope", errorName));
    await submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(actions.finishPasskeyRegistration).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Add passkey" })).toBeEnabled();
  });

  it.each([
    ["startPasskeyRegistration", "Incorrect password"],
    [
      "startPasskeyRegistration",
      "Your session has expired. Please log in again.",
    ],
    ["finishPasskeyRegistration", "This passkey is already registered"],
  ] as const)("shows the %s error: %s", async (action, message) => {
    vi.mocked(actions[action]).mockResolvedValueOnce({
      data: undefined,
      error: new ActionError({ code: "CONFLICT", message }),
    });
    await submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(window.location.reload).not.toHaveBeenCalled();
  });

  it("shows input errors next to the field", async () => {
    vi.mocked(isInputError).mockReturnValue(true);
    vi.mocked(actions.finishPasskeyRegistration).mockResolvedValueOnce({
      data: undefined,
      error: Object.assign(new ActionError({ code: "BAD_REQUEST" }), {
        fields: { name: ["Name is too long"] },
      }),
    });
    await submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Name is too long"
    );
    expect(screen.getByLabelText("Passkey name")).toHaveAttribute(
      "aria-invalid",
      "true"
    );
  });
});
