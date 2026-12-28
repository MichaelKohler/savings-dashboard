import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  type MockInstance,
} from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

import LoginForm from "~/components/LoginForm";
import { ActionError, actions, isInputError } from "astro:actions";

describe("LoginForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(actions.login).mockResolvedValue({
      data: { success: true, redirect: "/" },
      error: undefined,
    });
    vi.mocked(isInputError).mockReturnValue(false);
    delete (window as { location?: { href?: string } }).location;
    (window as { location?: { href?: string } }).location = { href: "" };
  });

  it("renders email input field", () => {
    render(<LoginForm redirectTo="/" />);
    expect(screen.getByLabelText(/Email address/)).toBeInTheDocument();
  });

  it("renders password input field", () => {
    render(<LoginForm redirectTo="/" />);
    expect(screen.getByLabelText(/Password/)).toBeInTheDocument();
  });

  it("renders remember me checkbox", () => {
    render(<LoginForm redirectTo="/" />);
    expect(screen.getByLabelText(/Remember me/)).toBeInTheDocument();
  });

  it("renders log in button", () => {
    render(<LoginForm redirectTo="/" />);
    expect(screen.getByRole("button", { name: "Log in" })).toBeInTheDocument();
  });

  it("has required attribute on email input", () => {
    render(<LoginForm redirectTo="/" />);
    const emailInput = screen.getByLabelText(/Email address/);
    expect(emailInput).toHaveAttribute("required");
  });

  it("sets email input type to email", () => {
    render(<LoginForm redirectTo="/" />);
    const emailInput = screen.getByLabelText(/Email address/);
    expect(emailInput).toHaveAttribute("type", "email");
  });

  it("sets password input type to password", () => {
    render(<LoginForm redirectTo="/" />);
    const passwordInput = screen.getByLabelText(/Password/);
    expect(passwordInput).toHaveAttribute("type", "password");
  });

  it("has autocomplete attributes on inputs", () => {
    render(<LoginForm redirectTo="/" />);
    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);
    expect(emailInput).toHaveAttribute("autoComplete", "email");
    expect(passwordInput).toHaveAttribute("autoComplete", "current-password");
  });

  it("includes hidden redirectTo input with correct value", () => {
    render(<LoginForm redirectTo="/dashboard" />);
    const hiddenInput = document.querySelector('input[name="redirectTo"]');
    expect(hiddenInput).toHaveAttribute("value", "/dashboard");
  });

  it("disables submit button when submitting", async () => {
    vi.mocked(actions.login).mockImplementation(
      () => new Promise(() => undefined) // Never resolves
    );

    render(<LoginForm redirectTo="/" />);
    const emailInput = screen.getByLabelText(/Email address/);
    fireEvent.change(emailInput, { target: { value: "test@example.com" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(submitButton).toBeDisabled();
    });
  });

  it("disables submit button when form is incomplete", () => {
    render(<LoginForm redirectTo="/" />);
    const submitButton = screen.getByRole("button", { name: "Log in" });
    expect(submitButton).toBeDisabled();
  });

  it("shows 'Logging in...' text when submitting", async () => {
    vi.mocked(actions.login).mockImplementation(
      () => new Promise(() => undefined) // Never resolves
    );

    render(<LoginForm redirectTo="/" />);
    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);
    fireEvent.change(emailInput, { target: { value: "test@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText("Logging in...")).toBeInTheDocument();
    });
  });

  it("calls login action on form submission", async () => {
    vi.mocked(actions.login).mockResolvedValue({
      data: { success: true, redirect: "/dashboard" },
      error: undefined,
    });

    render(<LoginForm redirectTo="/" />);
    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);

    fireEvent.change(emailInput, { target: { value: "test@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(actions.login).toHaveBeenCalledWith(expect.any(FormData));
    });
  });

  it("redirects to URL from action response on successful login", async () => {
    vi.mocked(actions.login).mockResolvedValue({
      data: { success: true, redirect: "/dashboard" },
      error: undefined,
    });

    render(<LoginForm redirectTo="/" />);
    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);

    fireEvent.change(emailInput, { target: { value: "test@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(window.location.href).toBe("/dashboard");
    });
  });

  it("redirects to redirectTo prop when action response has no redirect", async () => {
    vi.mocked(actions.login).mockResolvedValue({
      data: { success: true, redirect: "" },
      error: undefined,
    });

    render(<LoginForm redirectTo="/accounts" />);
    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);

    fireEvent.change(emailInput, { target: { value: "test@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(window.location.href).toBe("/accounts");
    });
  });

  it("displays email error when returned from action", async () => {
    vi.mocked(isInputError).mockReturnValue(true);
    vi.mocked(actions.login).mockResolvedValue({
      data: undefined,
      error: Object.assign(new ActionError({ code: "BAD_REQUEST" }), {
        fields: { email: ["Invalid email"] },
      }),
    });

    render(<LoginForm redirectTo="/" />);
    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);
    fireEvent.change(emailInput, { target: { value: "invalid@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText("Invalid email")).toBeInTheDocument();
    });
  });

  it("displays password error when returned from action", async () => {
    vi.mocked(isInputError).mockReturnValue(true);
    vi.mocked(actions.login).mockResolvedValue({
      data: undefined,
      error: Object.assign(new ActionError({ code: "BAD_REQUEST" }), {
        fields: { password: ["Invalid password"] },
      }),
    });

    render(<LoginForm redirectTo="/" />);

    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);
    fireEvent.change(emailInput, { target: { value: "test@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText("Invalid password")).toBeInTheDocument();
    });
  });

  it("displays generic error on action error", async () => {
    vi.mocked(isInputError).mockReturnValue(false);
    vi.mocked(actions.login).mockResolvedValue({
      data: undefined,
      error: new ActionError({
        code: "INTERNAL_SERVER_ERROR",
        message: "An error occurred. Please try again.",
      }),
    });

    render(<LoginForm redirectTo="/" />);

    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);
    fireEvent.change(emailInput, { target: { value: "test@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(
        screen.getByText("An error occurred. Please try again.")
      ).toBeInTheDocument();
    });
  });

  it("focuses email input when email error occurs", async () => {
    vi.mocked(isInputError).mockReturnValue(true);
    vi.mocked(actions.login).mockResolvedValue({
      data: undefined,
      error: Object.assign(new ActionError({ code: "BAD_REQUEST" }), {
        fields: { email: ["Invalid email"] },
      }),
    });

    render(<LoginForm redirectTo="/" />);

    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);
    fireEvent.change(emailInput, { target: { value: "invalid@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(document.activeElement).toBe(emailInput);
    });
  });

  it("focuses password input when password error occurs", async () => {
    vi.mocked(isInputError).mockReturnValue(true);
    vi.mocked(actions.login).mockResolvedValue({
      data: undefined,
      error: Object.assign(new ActionError({ code: "BAD_REQUEST" }), {
        fields: { password: ["Invalid password"] },
      }),
    });

    render(<LoginForm redirectTo="/" />);

    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);
    fireEvent.change(emailInput, { target: { value: "test@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(document.activeElement).toBe(passwordInput);
    });
  });

  it("sets correct aria attributes when email error exists", async () => {
    vi.mocked(isInputError).mockReturnValue(true);
    vi.mocked(actions.login).mockResolvedValue({
      data: undefined,
      error: Object.assign(new ActionError({ code: "BAD_REQUEST" }), {
        fields: { email: ["Invalid email"] },
      }),
    });

    render(<LoginForm redirectTo="/" />);

    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);
    fireEvent.change(emailInput, { target: { value: "invalid@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(emailInput).toHaveAttribute("aria-invalid", "true");
      expect(emailInput).toHaveAttribute("aria-describedby", "email-error");
    });
  });

  it("sets correct aria attributes when password error exists", async () => {
    vi.mocked(isInputError).mockReturnValue(true);
    vi.mocked(actions.login).mockResolvedValue({
      data: undefined,
      error: Object.assign(new ActionError({ code: "BAD_REQUEST" }), {
        fields: { password: ["Invalid password"] },
      }),
    });

    render(<LoginForm redirectTo="/" />);

    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);
    fireEvent.change(emailInput, { target: { value: "test@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(passwordInput).toHaveAttribute("aria-invalid", "true");
      expect(passwordInput).toHaveAttribute(
        "aria-describedby",
        "password-error"
      );
    });
  });

  it("clears errors on new submission", async () => {
    vi.mocked(isInputError)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false);
    vi.mocked(actions.login)
      .mockResolvedValueOnce({
        data: undefined,
        error: Object.assign(new ActionError({ code: "BAD_REQUEST" }), {
          fields: { email: ["Invalid email"] },
        }),
      })
      .mockResolvedValueOnce({
        data: { success: true, redirect: "/" },
        error: undefined,
      });

    render(<LoginForm redirectTo="/" />);

    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);
    fireEvent.change(emailInput, { target: { value: "invalid@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText("Invalid email")).toBeInTheDocument();
    });

    fireEvent.change(emailInput, { target: { value: "valid@example.com" } });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.queryByText("Invalid email")).not.toBeInTheDocument();
    });
  });

  it("re-enables submit button after error", async () => {
    vi.mocked(isInputError).mockReset().mockReturnValue(true);
    vi.mocked(actions.login).mockResolvedValue({
      data: undefined,
      error: Object.assign(new ActionError({ code: "BAD_REQUEST" }), {
        fields: { email: ["Invalid email"] },
      }),
    });

    render(<LoginForm redirectTo="/" />);

    const emailInput = screen.getByLabelText(/Email address/);
    const passwordInput = screen.getByLabelText(/Password/);
    fireEvent.change(emailInput, { target: { value: "invalid@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "password123" } });

    const submitButton = screen.getByRole("button", { name: "Log in" });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText("Invalid email")).toBeInTheDocument();
    });

    expect(submitButton).toBeEnabled();
  });

  describe("passkey sign-in", () => {
    const bytes = (value: string) => new TextEncoder().encode(value).buffer;
    const credential = {
      id: "aWQ",
      rawId: bytes("id"),
      type: "public-key",
      response: {
        authenticatorData: bytes("data"),
        clientDataJSON: bytes("client"),
        signature: bytes("signature"),
      },
      getClientExtensionResults: () => ({}),
    };
    const credentials = {
      get: async (): Promise<Credential | null> => null,
    };
    const passkeyButton = () =>
      screen.getByRole("button", { name: "Sign in with Passkey" });
    let getCredential: MockInstance<typeof credentials.get>;

    beforeEach(() => {
      // The test environment has no WebAuthn, so provide the browser APIs
      vi.stubGlobal("PublicKeyCredential", () => undefined);
      Object.defineProperty(navigator, "credentials", {
        configurable: true,
        value: credentials,
      });
      getCredential = vi
        .spyOn(credentials, "get")
        .mockResolvedValue(credential);
      vi.mocked(actions.startPasskeyLogin).mockResolvedValue({
        data: { options: { challenge: "Y2hhbGxlbmdl" } },
        error: undefined,
      });
      vi.mocked(actions.finishPasskeyLogin).mockResolvedValue({
        data: { success: true, redirect: "/dashboard" },
        error: undefined,
      });
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(navigator, "credentials");
    });

    it("signs in without email or password and redirects", async () => {
      render(<LoginForm redirectTo="/accounts" />);
      expect(passkeyButton()).toBeEnabled();
      fireEvent.click(passkeyButton());

      await waitFor(() => {
        expect(window.location.href).toBe("/dashboard");
      });
      expect(actions.finishPasskeyLogin).toHaveBeenCalledWith({
        response: expect.objectContaining({ id: "aWQ" }),
        remember: false,
        redirectTo: "/accounts",
      });
      expect(actions.login).not.toHaveBeenCalled();
    });

    it("passes the remember me state at click time", async () => {
      render(<LoginForm redirectTo="/" />);
      const remember = screen.getByLabelText(/Remember me/);
      fireEvent.click(remember);
      fireEvent.click(passkeyButton());
      fireEvent.click(remember);

      await waitFor(() => {
        expect(actions.finishPasskeyLogin).toHaveBeenCalledWith(
          expect.objectContaining({ remember: true })
        );
      });
    });

    it("falls back to redirectTo without a redirect in the response", async () => {
      vi.mocked(actions.finishPasskeyLogin).mockResolvedValue({
        data: { success: true, redirect: "" },
        error: undefined,
      });

      render(<LoginForm redirectTo="/accounts" />);
      fireEvent.click(passkeyButton());

      await waitFor(() => {
        expect(window.location.href).toBe("/accounts");
      });
    });

    it("disables both buttons while signing in", () => {
      getCredential.mockImplementation(() => new Promise(() => undefined));

      render(<LoginForm redirectTo="/" />);
      fireEvent.change(screen.getByLabelText(/Email address/), {
        target: { value: "test@example.com" },
      });
      fireEvent.change(screen.getByLabelText(/Password/), {
        target: { value: "password123" },
      });
      fireEvent.click(passkeyButton());

      expect(
        screen.getByRole("button", { name: "Signing in..." })
      ).toBeDisabled();
      expect(screen.getByRole("button", { name: "Log in" })).toBeDisabled();
    });

    it("shows a friendly message when the prompt is cancelled", async () => {
      getCredential.mockRejectedValue(
        new DOMException("Denied", "NotAllowedError")
      );

      render(<LoginForm redirectTo="/" />);
      fireEvent.click(passkeyButton());

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Passkey sign-in was cancelled or timed out."
      );
      expect(passkeyButton()).toBeEnabled();
      expect(actions.finishPasskeyLogin).not.toHaveBeenCalled();
    });

    it("shows a message when the browser lacks passkey support", () => {
      vi.stubGlobal("PublicKeyCredential", undefined);

      render(<LoginForm redirectTo="/" />);
      fireEvent.click(passkeyButton());

      expect(screen.getByRole("alert")).toHaveTextContent(
        "This browser does not support passkeys."
      );
      expect(actions.startPasskeyLogin).not.toHaveBeenCalled();
    });

    it.each(["startPasskeyLogin", "finishPasskeyLogin"] as const)(
      "shows the error returned by %s",
      async (action) => {
        vi.mocked(actions[action]).mockResolvedValue({
          data: undefined,
          error: new ActionError({
            code: "UNAUTHORIZED",
            message: "Passkey sign-in failed",
          }),
        });

        render(<LoginForm redirectTo="/" />);
        fireEvent.click(passkeyButton());

        expect(await screen.findByRole("alert")).toHaveTextContent(
          "Passkey sign-in failed"
        );
        expect(passkeyButton()).toBeEnabled();
        expect(window.location.href).toBe("");
      }
    );

    it("recovers when an action rejects", async () => {
      vi.mocked(actions.startPasskeyLogin).mockRejectedValue(
        new Error("Network error")
      );

      render(<LoginForm redirectTo="/" />);
      fireEvent.click(passkeyButton());

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Passkey sign-in failed. Please try again."
      );
      expect(passkeyButton()).toBeEnabled();
    });
  });
});
