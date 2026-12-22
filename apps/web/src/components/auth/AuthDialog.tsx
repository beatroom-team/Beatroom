import { CredentialsSchema, PasswordSchema, UsernameSchema } from "@beatroom/shared";
import { useState, type FormEvent } from "react";
import { authErrorMessage } from "../../net/authApi";
import { useAuth } from "../../store/AuthContext";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { Tabs } from "../ui/Tabs";

export type AuthMode = "sign-in" | "sign-up";

const AUTH_TABS = [
  { id: "sign-in", label: "Sign in" },
  { id: "sign-up", label: "Create account" },
] as const;

export interface AuthDialogProps {
  open: boolean;
  onClose: () => void;
  initialMode?: AuthMode;
}

const firstIssue = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.success ? undefined : result.error?.issues[0]?.message;

/**
 * Sign in or create an account (plan §2.7). The rules are checked here for quick feedback;
 * the server checks them again.
 */
export function AuthDialog({ open, onClose, initialMode = "sign-in" }: AuthDialogProps) {
  const signIn = useAuth((s) => s.signIn);
  const signUp = useAuth((s) => s.signUp);
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  // Sign-up shows the rules; sign-in only asks for both fields.
  const usernameError = submitted
    ? mode === "sign-up"
      ? firstIssue(UsernameSchema.safeParse(username))
      : username.trim()
        ? undefined
        : "Enter your username."
    : undefined;
  const passwordError = submitted
    ? mode === "sign-up"
      ? firstIssue(PasswordSchema.safeParse(password))
      : password
        ? undefined
        : "Enter your password."
    : undefined;

  function switchMode(next: AuthMode) {
    setMode(next);
    setSubmitted(false);
    setServerError(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setServerError(null);
    const parsed = CredentialsSchema.safeParse({ username, password });
    if (!parsed.success) {
      // A sign-in with a name that breaks the rules can't match any account.
      if (mode === "sign-in" && username.trim() && password) {
        setServerError("Wrong username or password.");
      }
      return;
    }
    setBusy(true);
    try {
      await (mode === "sign-in" ? signIn : signUp)(parsed.data);
      setPassword("");
      setSubmitted(false);
      onClose();
    } catch (err) {
      setServerError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "sign-in" ? "Sign in" : "Create an account"}
    >
      <Tabs
        label="Account"
        tabs={AUTH_TABS}
        value={mode}
        onChange={switchMode}
        panelId="auth-panel"
        stretch
        className="mb-5"
      />
      <div
        id="auth-panel"
        role="tabpanel"
        aria-label={mode === "sign-in" ? "Sign in" : "Create account"}
      >
        <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
          <Input
            label="Username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            hint={mode === "sign-up" ? "3–20 letters, numbers or _" : undefined}
            error={usernameError}
          />
          <Input
            label="Password"
            type="password"
            autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint={mode === "sign-up" ? "At least 8 characters" : undefined}
            error={passwordError}
          />
          {serverError && (
            <p role="alert" className="text-sm text-danger">
              {serverError}
            </p>
          )}
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? "One moment…" : mode === "sign-in" ? "Sign in" : "Create account"}
          </Button>
          <p className="text-center text-xs text-ink-muted">
            You can always play as a guest without an account.
          </p>
        </form>
      </div>
    </Modal>
  );
}
