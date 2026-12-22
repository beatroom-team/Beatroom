import { RATED_MODES, type PublicProfile } from "@beatroom/shared";
import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { AccountButton } from "../components/auth";
import { DeleteAccountForm } from "../components/profile/DeleteAccountForm";
import { MatchHistoryList, RecordsList } from "../components/profile/HistoryLists";
import { ProfileEditor } from "../components/profile/ProfileEditor";
import { MODE_INFO } from "../components/room/ModePicker";
import { Avatar } from "../components/ui/Avatar";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import { Tabs } from "../components/ui/Tabs";
import { useToast } from "../components/ui/Toast";
import { getConfig } from "../config";
import { createHttpProfileApi, type ProfileApi } from "../net/profileApi";
import { useAuth } from "../store/AuthContext";
import { usePageTitle } from "./usePageTitle";

type Load =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error"; message: string }
  | { status: "ready"; profile: PublicProfile };

export interface ProfileProps {
  /** Injected in tests; the app uses the server. */
  api?: ProfileApi;
}

const TABS = [
  { id: "matches", label: "Matches" },
  { id: "records", label: "Records" },
] as const;

const joined = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "long" });

function Header() {
  return (
    <header className="flex items-center gap-4">
      <Link
        to="/"
        className="py-1 text-sm text-ink-muted underline-offset-4 hover:text-ink hover:underline"
      >
        ← Beatroom
      </Link>
      <Link
        to="/leaderboard"
        className="py-1 text-sm text-ink-muted underline-offset-4 hover:text-ink hover:underline"
      >
        Leaderboard
      </Link>
      <AccountButton className="ml-auto" />
    </header>
  );
}

function Stats({ profile }: { profile: PublicProfile }) {
  const rated = RATED_MODES.filter((m) => profile.stats[m]);
  if (rated.length === 0) {
    return (
      <p className="rounded-panel bg-surface-900 p-6 text-ink-muted">
        No rated matches yet. Face-Off and Tag Team matches against other signed-in players count.
      </p>
    );
  }
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      {rated.map((mode) => {
        const s = profile.stats[mode]!;
        return (
          <div key={mode} className="flex flex-col gap-1 rounded-panel bg-surface-900 p-5">
            <dt className="text-sm text-ink-muted">{MODE_INFO[mode].name}</dt>
            <dd className="font-mono text-3xl font-bold tabular-nums">{s.rating}</dd>
            <dd className="text-sm text-ink-muted">
              {s.wins}–{s.losses} · {s.rank === null ? "Unranked" : `Rank #${s.rank}`}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** A player's public profile at `/u/:username` (plan §2.8, #176). Yours has Edit and Delete. */
export function Profile({ api: injected }: ProfileProps) {
  const { username = "" } = useParams();
  const [api] = useState(() => injected ?? createHttpProfileApi(getConfig().serverUrl));
  const account = useAuth((s) => s.account);
  const deleteAccount = useAuth((s) => s.deleteAccount);
  const navigate = useNavigate();
  const toast = useToast();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useState<"matches" | "records">("matches");
  const mine = account !== null && account.username === username.toLowerCase();

  usePageTitle(load.status === "ready" ? load.profile.displayName : "Profile");

  // Signing out unmounts the dialog (`mine` turns false), so the page, not the form, moves on.
  async function onDelete(password: string) {
    await deleteAccount(password);
    void navigate("/", { replace: true });
    toast.show("Your account was deleted.", "success");
  }

  // Reload after a retry, or after your own edits (the account object changes).
  useEffect(() => {
    let current = true;
    setLoad({ status: "loading" });
    api.get(username).then(
      (profile) => {
        if (current) setLoad(profile ? { status: "ready", profile } : { status: "missing" });
      },
      (error: unknown) => {
        if (current) {
          const message = error instanceof Error ? error.message : "Couldn't load the profile.";
          setLoad({ status: "error", message });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [api, username, attempt, mine ? account : null]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 p-6">
      <Header />

      {load.status !== "ready" && <h1 className="font-display text-3xl font-bold">Profile</h1>}
      {load.status === "loading" && (
        <p role="status" className="text-ink-muted">
          Loading the profile…
        </p>
      )}

      {load.status === "missing" && (
        <p className="rounded-panel bg-surface-900 p-6 text-ink-muted">
          There’s no player called @{username}.
        </p>
      )}

      {load.status === "error" && (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-ink-muted">
            {load.message}
          </p>
          <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
        </div>
      )}

      {load.status === "ready" && (
        <>
          <section className="flex flex-wrap items-center gap-5">
            <Avatar
              nickname={load.profile.displayName}
              color={load.profile.color}
              avatar={load.profile.avatar}
              size="xl"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h1 className="font-display text-3xl font-bold break-words">
                {load.profile.displayName}
              </h1>
              <p className="text-sm text-ink-muted">
                @{load.profile.username} · Joined {joined(load.profile.createdAt)}
              </p>
              {load.profile.bio && <p className="mt-2 break-words">{load.profile.bio}</p>}
            </div>
            {mine && (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Edit profile
              </Button>
            )}
          </section>

          <h2 className="font-display text-xl font-semibold">Ratings</h2>
          <Stats profile={load.profile} />

          <Tabs
            label="History"
            tabs={TABS}
            value={tab}
            onChange={setTab}
            panelId="history-panel"
            className="self-start"
          />
          <div
            id="history-panel"
            role="tabpanel"
            aria-label={tab === "matches" ? "Matches" : "Records"}
          >
            {tab === "matches" ? (
              <MatchHistoryList
                username={load.profile.username}
                load={(page) => api.matches(load.profile.username, page)}
              />
            ) : (
              <RecordsList
                username={load.profile.username}
                load={(page) => api.records(load.profile.username, page)}
              />
            )}
          </div>

          {mine && (
            <section
              aria-labelledby="delete-account-heading"
              className="mt-6 flex flex-col items-start gap-3 border-t border-surface-700 pt-6"
            >
              <h2 id="delete-account-heading" className="font-display text-xl font-semibold">
                Delete account
              </h2>
              <p className="text-sm text-ink-muted">
                Deletes your profile, ratings and sign-in for good. Matches you played stay.
              </p>
              <Button variant="secondary" onClick={() => setDeleting(true)}>
                Delete account
              </Button>
            </section>
          )}
        </>
      )}

      {mine && account && (
        <Modal open={editing} onClose={() => setEditing(false)} title="Edit profile">
          <ProfileEditor account={account} onDone={() => setEditing(false)} />
        </Modal>
      )}

      {mine && account && (
        <Modal open={deleting} onClose={() => setDeleting(false)} title="Delete your account?">
          <DeleteAccountForm
            username={account.username}
            onDelete={onDelete}
            onCancel={() => setDeleting(false)}
          />
        </Modal>
      )}
    </main>
  );
}

/** `/profile`: your own profile, or a prompt to sign in. */
export function MyProfile() {
  const status = useAuth((s) => s.status);
  const account = useAuth((s) => s.account);
  usePageTitle("Your profile");
  if (status === "signed-in" && account) return <Navigate to={`/u/${account.username}`} replace />;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 p-6">
      <Header />
      <h1 className="font-display text-3xl font-bold">Your profile</h1>
      {status === "checking" ? (
        <p role="status" className="text-ink-muted">
          Loading…
        </p>
      ) : (
        <p className="rounded-panel bg-surface-900 p-6 text-ink-muted">
          Sign in to set up your profile, pick a profile picture and keep your match record.
        </p>
      )}
    </main>
  );
}
