import { useEffect, useRef, useState, type SubmitEvent } from "react";
import {
  browserSupportsWebAuthn,
  startAuthentication,
} from "@simplewebauthn/browser";
import Button from "~/components/button";
import { toFieldErrors } from "~/lib/fieldErrors";
import { actions, isInputError } from "astro:actions";

interface LoginFormProps {
  redirectTo: string;
}

const PASSKEY_FAILED_MESSAGE = "Passkey sign-in failed. Please try again.";

const toPasskeyErrorMessage = (error: unknown) => {
  // Browsers report a dismissed or timed out prompt as NotAllowedError
  const isCancelled =
    error instanceof Error &&
    (error.name === "NotAllowedError" || error.name === "AbortError");

  return isCancelled
    ? "Passkey sign-in was cancelled or timed out."
    : PASSKEY_FAILED_MESSAGE;
};

export default function LoginForm({ redirectTo }: LoginFormProps) {
  const [errors, setErrors] = useState<{
    email?: string;
    password?: string;
  }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFormValid, setIsFormValid] = useState(false);
  const [isPasskeyPending, setIsPasskeyPending] = useState(false);
  const [passkeyError, setPasskeyError] = useState<string>();
  const rememberRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const checkValidity = () => {
    setIsFormValid(formRef.current?.checkValidity() ?? false);
  };

  useEffect(() => {
    checkValidity();
  }, []);

  useEffect(() => {
    if (errors.email) {
      emailRef.current?.focus();
    } else if (errors.password) {
      passwordRef.current?.focus();
    }
  }, [errors]);

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrors({});
    setPasskeyError(undefined);

    const formData = new FormData(e.currentTarget);

    const { data, error } = await actions.login(formData);

    if (error) {
      if (isInputError(error)) {
        setErrors(toFieldErrors(error.fields));
      } else {
        setErrors({
          email: error.message || "An error occurred. Please try again.",
        });
      }
      setIsSubmitting(false);
      return;
    }

    if (data) {
      window.location.href = data.redirect || redirectTo;
    }
  };

  const handlePasskeyLogin = async () => {
    setErrors({});
    setPasskeyError(undefined);

    if (!browserSupportsWebAuthn()) {
      setPasskeyError("This browser does not support passkeys.");
      return;
    }

    const remember = rememberRef.current?.checked ?? false;
    setIsPasskeyPending(true);

    const fail = (message: string) => {
      setPasskeyError(message);
      setIsPasskeyPending(false);
    };

    try {
      const start = await actions.startPasskeyLogin();
      if (start.error) {
        fail(start.error.message || PASSKEY_FAILED_MESSAGE);
        return;
      }

      const response = await startAuthentication({
        optionsJSON: start.data.options,
      });
      const finish = await actions.finishPasskeyLogin({
        response,
        remember,
        redirectTo,
      });
      if (finish.error) {
        fail(finish.error.message || PASSKEY_FAILED_MESSAGE);
        return;
      }

      window.location.href = finish.data.redirect || redirectTo;
    } catch (error) {
      fail(toPasskeyErrorMessage(error));
    }
  };

  return (
    <main className="mx-auto my-12 flex min-h-full w-full max-w-md flex-col px-8">
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        onChange={checkValidity}
        className="space-y-6"
      >
        <div>
          <label
            htmlFor="email"
            className="text-mk-text block text-sm font-medium"
          >
            Email address
          </label>
          <div className="mt-1">
            <input
              ref={emailRef}
              id="email"
              required
              name="email"
              type="email"
              autoComplete="email"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby="email-error"
              className="w-full rounded border border-gray-500 px-2 py-1 text-lg"
            />
            {errors.email && (
              <div className="text-mkerror pt-1" id="email-error">
                {errors.email}
              </div>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="password"
            className="text-mk-text block text-sm font-medium"
          >
            Password
          </label>
          <div className="mt-1">
            <input
              id="password"
              ref={passwordRef}
              name="password"
              type="password"
              required
              autoComplete="current-password"
              aria-invalid={errors.password ? true : undefined}
              aria-describedby="password-error"
              className="w-full rounded border border-gray-500 px-2 py-1 text-lg"
            />
            {errors.password && (
              <div className="text-mkerror pt-1" id="password-error">
                {errors.password}
              </div>
            )}
          </div>
        </div>

        <input type="hidden" name="redirectTo" value={redirectTo} />
        <div className="flex flex-col gap-x-4 sm:flex-row">
          <Button
            isSubmit
            isFullWidth
            isDisabled={isSubmitting || isPasskeyPending || !isFormValid}
          >
            {isSubmitting ? "Logging in..." : "Log in"}
          </Button>
          <Button
            isFullWidth
            isDisabled={isSubmitting || isPasskeyPending}
            onClick={handlePasskeyLogin}
          >
            {isPasskeyPending ? "Signing in..." : "Sign in with Passkey"}
          </Button>
        </div>
        {passkeyError && (
          <div className="text-mkerror" role="alert">
            {passkeyError}
          </div>
        )}
        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center">
            <input
              ref={rememberRef}
              id="remember"
              name="remember"
              type="checkbox"
              className="text-mk focus:ring-mk h-4 w-4 rounded border-gray-300"
            />
            <label
              htmlFor="remember"
              className="text-mk-text ml-2 block text-sm"
            >
              Remember me
            </label>
          </div>
        </div>
      </form>
    </main>
  );
}
