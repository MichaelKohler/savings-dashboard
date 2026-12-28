import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActionError, actions, isInputError } from "astro:actions";

import PasskeysList from "~/components/PasskeysList";

const passkeys = [
  {
    id: "p1",
    name: "Laptop",
    transports: [],
    createdAt: new Date("2026-03-04T12:00:00Z"),
    lastUsedAt: new Date("2026-05-06T12:00:00Z"),
  },
  {
    id: "p2",
    name: "Phone",
    transports: [],
    createdAt: new Date("2026-01-02T12:00:00Z"),
    lastUsedAt: null,
  },
];

const format = (date: Date) =>
  date.toLocaleDateString("de-CH", { timeZone: "UTC" });

async function confirmRemoval() {
  const user = userEvent.setup();
  await user.click(
    screen.getByRole("button", { name: "Remove passkey Laptop" })
  );
  await user.type(
    screen.getByLabelText("Password to remove Laptop"),
    "secret-password"
  );
  await user.click(
    screen.getByRole("button", { name: "Confirm removing passkey Laptop" })
  );
  return user;
}

describe("PasskeysList", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window.location, "reload").mockImplementation(vi.fn());
  });

  afterEach(() => {
    vi.mocked(isInputError).mockReturnValue(false);
  });

  it("shows an empty state", () => {
    render(<PasskeysList passkeys={[]} />);
    expect(screen.getByText("You have no passkeys yet.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows name, created date and last used date", () => {
    render(<PasskeysList passkeys={passkeys} />);

    expect(screen.getByRole("row", { name: /Laptop/ })).toHaveTextContent(
      `Laptop${format(passkeys[0].createdAt)}${format(passkeys[0].lastUsedAt!)}`
    );
    expect(screen.getByRole("row", { name: /Phone/ })).toHaveTextContent(
      `Phone${format(passkeys[1].createdAt)}Never`
    );
  });

  it("asks for the password before removing and can be cancelled", async () => {
    const user = userEvent.setup();
    render(<PasskeysList passkeys={passkeys} />);

    await user.click(
      screen.getByRole("button", { name: "Remove passkey Laptop" })
    );
    expect(screen.getByLabelText("Password to remove Laptop")).toBeRequired();

    await user.click(
      screen.getByRole("button", { name: "Confirm removing passkey Laptop" })
    );
    expect(actions.deletePasskey).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", { name: "Cancel removing passkey Laptop" })
    );
    expect(
      screen.queryByLabelText("Password to remove Laptop")
    ).not.toBeInTheDocument();
  });

  it("sends the ID and password, then reloads", async () => {
    render(<PasskeysList passkeys={passkeys} />);
    await confirmRemoval();

    await waitFor(() => expect(window.location.reload).toHaveBeenCalled());
    const formData = vi.mocked(actions.deletePasskey).mock.calls[0][0];
    expect(formData.get("passkeyId")).toBe("p1");
    expect(formData.get("password")).toBe("secret-password");
  });

  it("shows a loading state while removing", async () => {
    vi.mocked(actions.deletePasskey).mockReturnValueOnce(
      new Promise(() => undefined)
    );
    render(<PasskeysList passkeys={passkeys} />);
    await confirmRemoval();

    expect(
      screen.getByRole("button", { name: "Confirm removing passkey Laptop" })
    ).toBeDisabled();
    expect(screen.getByText("Removing...")).toBeInTheDocument();
  });

  it.each([
    ["FORBIDDEN", "Incorrect password"],
    ["UNAUTHORIZED", "Your session has expired. Please log in again."],
    ["NOT_FOUND", "Passkey not found"],
  ] as const)("shows the %s error", async (code, message) => {
    vi.mocked(actions.deletePasskey).mockResolvedValueOnce({
      data: undefined,
      error: new ActionError({ code, message }),
    });
    render(<PasskeysList passkeys={passkeys} />);
    await confirmRemoval();

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(window.location.reload).not.toHaveBeenCalled();
  });

  it("shows input errors", async () => {
    vi.mocked(isInputError).mockReturnValue(true);
    vi.mocked(actions.deletePasskey).mockResolvedValueOnce({
      data: undefined,
      error: Object.assign(new ActionError({ code: "BAD_REQUEST" }), {
        fields: { password: ["Password is required"] },
      }),
    });
    render(<PasskeysList passkeys={passkeys} />);
    await confirmRemoval();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Password is required"
    );
  });

  it("shows a generic error when the request fails", async () => {
    vi.mocked(actions.deletePasskey).mockRejectedValueOnce(
      new TypeError("offline")
    );
    render(<PasskeysList passkeys={passkeys} />);
    await confirmRemoval();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to remove passkey"
    );
  });
});
