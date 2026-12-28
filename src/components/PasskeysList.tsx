import { useState, type SubmitEvent } from "react";
import { actions, isInputError } from "astro:actions";
import Button from "~/components/button";
import { toFieldErrors } from "~/lib/fieldErrors";
import type { PasskeySummary } from "~/models/passkey.server";

interface PasskeysListProps {
  passkeys: PasskeySummary[];
}

const FAILED_MESSAGE = "Failed to remove passkey";

function formatDate(date: Date): string {
  // A fixed locale, as the server's and the browser's default locale differ,
  // which breaks hydration
  return new Date(date).toLocaleDateString("de-CH", { timeZone: "UTC" });
}

export default function PasskeysList({ passkeys }: PasskeysListProps) {
  const [markedForDeletion, setMarkedForDeletion] = useState<
    Record<string, boolean>
  >({});
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const setMarked = (id: string, isMarked: boolean) => {
    setDeleteError(null);
    setMarkedForDeletion((prev) => ({ ...prev, [id]: isMarked }));
  };

  const handleDelete = async (e: SubmitEvent<HTMLFormElement>, id: string) => {
    e.preventDefault();
    setDeleteError(null);
    setDeletingId(id);

    const formData = new FormData(e.currentTarget);
    formData.append("passkeyId", id);

    try {
      const { error } = await actions.deletePasskey(formData);

      if (!error) {
        window.location.reload();
        return;
      }

      setDeleteError(
        isInputError(error)
          ? Object.values(toFieldErrors(error.fields)).join(". ")
          : error.message || FAILED_MESSAGE
      );
    } catch {
      setDeleteError(FAILED_MESSAGE);
    }

    setDeletingId(null);
  };

  if (passkeys.length === 0) {
    return <p className="mt-5">You have no passkeys yet.</p>;
  }

  return (
    <>
      {deleteError && (
        <div role="alert" className="text-mkerror mt-4">
          {deleteError}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="mt-5 min-w-full">
          <thead className="border-b border-gray-300 text-left">
            <tr>
              <th className="pr-2">Name</th>
              <th className="pr-2">Created</th>
              <th className="pr-2">Last used</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {passkeys.map(({ id, name, createdAt, lastUsedAt }) => (
              <tr className="border-b border-gray-300" key={id}>
                <td className="pr-2 break-all">{name}</td>
                <td className="pr-2">{formatDate(createdAt)}</td>
                <td className="pr-2">
                  {lastUsedAt ? formatDate(lastUsedAt) : "Never"}
                </td>
                <td className="text-right">
                  {markedForDeletion[id] ? (
                    <form
                      method="post"
                      onSubmit={(e) => handleDelete(e, id)}
                      className="flex flex-wrap items-center justify-end gap-2"
                    >
                      <label className="flex items-center gap-2">
                        <span>
                          Password
                          <span className="sr-only"> to remove {name}</span>
                        </span>
                        <input
                          type="password"
                          name="password"
                          autoComplete="current-password"
                          className="border-mk w-40 rounded-md border-2 px-3 leading-loose"
                          required
                        />
                      </label>
                      <Button
                        isSubmit
                        isDanger
                        isDisabled={deletingId !== null}
                        ariaLabel={`Confirm removing passkey ${name}`}
                      >
                        {deletingId === id ? "Removing..." : "X?"}
                      </Button>
                      <Button
                        isDisabled={deletingId === id}
                        onClick={() => setMarked(id, false)}
                        ariaLabel={`Cancel removing passkey ${name}`}
                      >
                        Cancel
                      </Button>
                    </form>
                  ) : (
                    <Button
                      isDanger
                      onClick={() => setMarked(id, true)}
                      ariaLabel={`Remove passkey ${name}`}
                    >
                      X
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
