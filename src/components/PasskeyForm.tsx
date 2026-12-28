import { useEffect, useState, type SubmitEvent } from "react";
import { actions, isInputError } from "astro:actions";
import {
  browserSupportsWebAuthn,
  startRegistration,
} from "@simplewebauthn/browser";
import Button from "~/components/button";
import { toFieldErrors } from "~/lib/fieldErrors";

interface FormErrors {
  name?: string;
  password?: string;
  generic?: string;
}

const FAILED_MESSAGE = "Failed to add passkey";

function toBrowserErrorMessage(error: unknown): string {
  const errorName = error instanceof Error ? error.name : undefined;

  // Browsers report a dismissed or timed out dialog as NotAllowedError
  if (errorName === "NotAllowedError" || errorName === "AbortError") {
    return "Adding the passkey was cancelled or timed out. No passkey was added.";
  }

  if (errorName === "InvalidStateError") {
    return "This device already has a passkey for your account.";
  }

  return FAILED_MESSAGE;
}

export default function PasskeyForm() {
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Unknown during server rendering. Submitting stays disabled until then, so
  // the password cannot be sent by a native form submission before hydration.
  const [isSupported, setIsSupported] = useState<boolean | null>(null);

  useEffect(() => {
    setIsSupported(browserSupportsWebAuthn());
  }, []);

  const showActionError = (error: {
    message: string;
    fields?: Partial<Record<string, string[]>>;
  }) => {
    if (isInputError(error)) {
      const { name, password, ...others } = toFieldErrors(error.fields);
      setErrors({
        name,
        password,
        generic: Object.keys(others).length > 0 ? FAILED_MESSAGE : undefined,
      });
    } else {
      setErrors({ generic: error.message || FAILED_MESSAGE });
    }
  };

  const addPasskey = async (name: string, password: string) => {
    const start = await actions.startPasskeyRegistration({ password });

    if (start.error) {
      showActionError(start.error);
      return false;
    }

    const response = await startRegistration({
      optionsJSON: start.data.options,
    });
    const finish = await actions.finishPasskeyRegistration({
      name,
      response,
    });

    if (finish.error) {
      showActionError(finish.error);
      return false;
    }

    return true;
  };

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const name = String(formData.get("name")).trim();

    if (!name) {
      setErrors({ name: "Name is required" });
      return;
    }

    setIsSubmitting(true);
    setErrors({});

    try {
      if (await addPasskey(name, String(formData.get("password")))) {
        window.location.reload();
        return;
      }
    } catch (error) {
      setErrors({ generic: toBrowserErrorMessage(error) });
    }

    setIsSubmitting(false);
  };

  return (
    <form
      method="post"
      onSubmit={handleSubmit}
      aria-labelledby="add-passkey-heading"
      className="mt-5 flex w-full max-w-md flex-col gap-2"
    >
      <h2 id="add-passkey-heading" className="text-xl font-semibold">
        Add a passkey
      </h2>

      {isSupported === false && (
        <div role="alert" className="text-mkerror">
          This browser does not support passkeys.
        </div>
      )}

      <div>
        <label className="flex w-full flex-col gap-1">
          <span>Passkey name</span>
          <input
            type="text"
            name="name"
            autoComplete="off"
            maxLength={64}
            className="border-mk rounded-md border-2 px-3 text-lg leading-loose"
            aria-invalid={errors.name ? true : undefined}
            aria-errormessage={errors.name ? "passkey-name-error" : undefined}
            required
          />
        </label>
        {errors.name && (
          <div
            role="alert"
            className="text-mkerror pt-1"
            id="passkey-name-error"
          >
            {errors.name}
          </div>
        )}
      </div>

      <div>
        <label className="flex w-full flex-col gap-1">
          <span>Password</span>
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            className="border-mk rounded-md border-2 px-3 text-lg leading-loose"
            aria-invalid={errors.password ? true : undefined}
            aria-errormessage={
              errors.password ? "passkey-password-error" : undefined
            }
            required
          />
        </label>
        {errors.password && (
          <div
            role="alert"
            className="text-mkerror pt-1"
            id="passkey-password-error"
          >
            {errors.password}
          </div>
        )}
      </div>

      {errors.generic && (
        <div role="alert" className="text-mkerror">
          {errors.generic}
        </div>
      )}

      <Button isSubmit isDisabled={isSubmitting || !isSupported}>
        {isSubmitting ? "Adding passkey..." : "Add passkey"}
      </Button>
    </form>
  );
}
