import { ERROR_CODES } from "@beatroom/shared";
import { useState, type FormEvent } from "react";
import { AuthApiError, authErrorMessage } from "../../net/authApi";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";

export interface DeleteAccountFormProps {
  username: string;
  /** Deletes the account; rejects with AuthApiError when the server refuses. */
  onDelete: (password: string) => Promise<void>;
  onCancel: () => void;
}

function deleteErrorMessage(error: unknown): string {
  if (error instanceof AuthApiError) {
    if (error.code === ERROR_CODES.INVALID_CREDENTIALS) return "Wrong password.";
    if (error.code === ERROR_CODES.UNAUTHORIZED) return "Your session has ended. Sign in again.";
  }
  return authErrorMessage(error);
}

/**
 * Asks for the password again before deleting the account (plan §2.7, #196). What happens
 * after a success is up to `onDelete`: this form is unmounted once you are signed out.
 */
export function DeleteAccountForm({ username, onDelete, onCancel }: DeleteAccountFormProps) {
  const [password, setPassword] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (password.length === 0) {
      setFieldError("Enter your password.");
      return;
    }
    setFieldError(undefined);
    setError(null);
    setBusy(true);
    try {
      await onDelete(password);
    } catch (err) {
      setError(deleteErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-5" noValidate>
      <p className="text-sm text-ink-muted">
        This can’t be undone. Your profile, ratings and sign-in are deleted, and @{username} can be
        taken by someone else. Matches and records you played stay, with the nickname you used.
      </p>

      <Input
        label="Password"
        type="password"
        autoComplete="current-password"
        value={password}
        error={fieldError}
        onChange={(e) => setPassword(e.target.value)}
      />

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex gap-3">
        <Button type="submit" variant="danger" disabled={busy}>
          {busy ? "Deleting…" : "Delete my account"}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
