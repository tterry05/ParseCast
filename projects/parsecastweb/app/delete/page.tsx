"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";

import { SUPPORT_EMAIL } from "../../src/lib/site";
import { getBrowserSupabaseClient } from "../../src/lib/supabase-browser";

type DeleteMode = "account" | "data";

interface DeleteAccountResponse {
  deleted?: unknown;
  mode?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function readOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeDeleteMode(value: unknown): DeleteMode | null {
  const normalized = readOptionalString(value)?.toLowerCase();
  if (normalized === "account") {
    return "account";
  }
  if (normalized === "data") {
    return "data";
  }

  return null;
}

function isDeleteActionResponse(payload: unknown, expectedMode: DeleteMode): payload is DeleteAccountResponse {
  if (!isRecord(payload)) {
    return false;
  }

  if (payload.deleted !== true) {
    return false;
  }

  const mode = normalizeDeleteMode(payload.mode);
  if (!mode) {
    return expectedMode === "account";
  }

  return mode === expectedMode;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    const trimmed = error.message.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }

  if (isRecord(error)) {
    const message = readOptionalString(error.message);
    if (message) {
      return message;
    }
  }

  return fallback;
}

function extractErrorDetail(payload: unknown): string | null {
  if (!isRecord(payload)) {
    return null;
  }

  const detail = readOptionalString(payload.detail);
  if (detail) {
    return detail;
  }

  const title = readOptionalString(payload.title);
  if (title) {
    return title;
  }

  const message = readOptionalString(payload.message);
  if (message) {
    return message;
  }

  return null;
}

async function resolveInvokeErrorMessage(error: unknown, fallback: string): Promise<string> {
  if (isRecord(error) && "context" in error) {
    const response = error.context;
    if (response instanceof Response) {
      try {
        const payload = (await response.clone().json()) as unknown;
        const detail = extractErrorDetail(payload);
        if (detail) {
          return detail;
        }
      } catch {
        const rawBody = (await response.clone().text()).trim();
        if (rawBody.length > 0) {
          return rawBody;
        }
      }
    }
  }

  return getErrorMessage(error, fallback);
}

export default function DeletePage() {
  const supabase = useMemo(() => getBrowserSupabaseClient(), []);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [activeDeleteMode, setActiveDeleteMode] = useState<DeleteMode | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) {
      setCheckingSession(false);
      return;
    }

    let isMounted = true;

    const bootstrapSession = async () => {
      const { data, error } = await supabase.auth.getSession();
      if (!isMounted) {
        return;
      }

      if (error) {
        setErrorMessage(getErrorMessage(error, "Unable to restore your session. Please sign in again."));
      }

      setSession(data.session ?? null);
      setCheckingSession(false);
    };

    void bootstrapSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) {
        return;
      }
      setSession(nextSession);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const handleSignIn = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();

      if (!supabase) {
        setErrorMessage("Supabase env values are missing for this web build.");
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      if (normalizedEmail.length === 0 || password.length === 0) {
        setErrorMessage("Enter both email and password to continue.");
        return;
      }

      setAuthLoading(true);
      setErrorMessage(null);
      setStatusMessage(null);

      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (error) {
          throw new Error(getErrorMessage(error, "Sign in failed. Please verify your credentials."));
        }

        setSession(data.session ?? null);
        setPassword("");
        setStatusMessage("Signed in. You can now choose a deletion action.");
      } catch (error) {
        setErrorMessage(getErrorMessage(error, "Sign in failed. Please try again."));
      } finally {
        setAuthLoading(false);
      }
    },
    [email, password, supabase]
  );

  const handleDeleteAction = useCallback(
    async (mode: DeleteMode) => {
      if (!supabase || !session) {
        setErrorMessage("Please sign in before requesting deletion.");
        return;
      }

      const confirmationMessage =
        mode === "data"
          ? "Delete Data will erase your playlists and identifiable account data, then move you into anonymous mode. Continue?"
          : "Delete Account permanently removes your account and data. This cannot be undone. Continue?";

      if (typeof window !== "undefined" && !window.confirm(confirmationMessage)) {
        return;
      }

      setActiveDeleteMode(mode);
      setErrorMessage(null);
      setStatusMessage(null);

      try {
        const { data, error } = await supabase.functions.invoke<DeleteAccountResponse>("delete-account", {
          body: { mode },
        });
        if (error) {
          const resolvedMessage = await resolveInvokeErrorMessage(error, "Deletion failed. Please try again.");
          throw new Error(resolvedMessage);
        }

        if (!isDeleteActionResponse(data, mode)) {
          throw new Error(mode === "data" ? "Data deletion failed. Please try again." : "Account deletion failed. Please try again.");
        }

        await supabase.auth.signOut();
        if (mode === "data") {
          const { data: anonymousData, error: anonymousError } = await supabase.auth.signInAnonymously();
          if (anonymousError || !anonymousData.session) {
            setSession(null);
            setStatusMessage(
              "Your data was deleted, but we could not start anonymous mode in this browser. Open the mobile app to continue as guest."
            );
            return;
          }

          setSession(anonymousData.session);
          setStatusMessage("Your data has been deleted. You are now using anonymous mode.");
          return;
        }

        setSession(null);
        setStatusMessage("Your account has been permanently deleted.");
      } catch (error) {
        setErrorMessage(getErrorMessage(error, "Deletion failed. Please try again."));
      } finally {
        setActiveDeleteMode(null);
      }
    },
    [session, supabase]
  );

  const handleSignOut = useCallback(async () => {
    if (!supabase) {
      return;
    }

    await supabase.auth.signOut();
    setSession(null);
    setStatusMessage("Signed out.");
  }, [supabase]);

  if (!supabase) {
    return (
      <>
        <h1 className="title">Delete Account or Data</h1>
        <section className="deleteCard" aria-label="Delete configuration status">
          <p className="subtitle">
            This environment is missing <code>NEXT_PUBLIC_SUPABASE_URL</code> or <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>. Configure both
            values to enable account deletion controls.
          </p>
        </section>
      </>
    );
  }

  return (
    <>
      <h1 className="title">Delete Account or Data</h1>
      <p className="subtitle">
        This page provides privacy self-service controls. You must sign in before running deletion actions.
      </p>

      {errorMessage ? <p className="errorMessage">{errorMessage}</p> : null}
      {statusMessage ? <p className="statusMessage">{statusMessage}</p> : null}

      {checkingSession ? (
        <section className="deleteCard" aria-label="Session check status">
          <p className="deleteActionBody">Checking your session…</p>
        </section>
      ) : session ? (
        <section className="deleteGrid" aria-label="Delete actions">
          <article className="deleteCard">
            <p className="deleteActionMeta">Signed in as {session.user.email ?? session.user.id}</p>
            <h2 className="deleteActionTitle">Delete Data</h2>
            <p className="deleteActionBody">
              Removes playlists and identifiable account data, then attempts to continue in anonymous mode.
            </p>
            <button
              type="button"
              className="deleteActionButton deleteActionButtonWarning"
              disabled={activeDeleteMode !== null}
              onClick={() => {
                void handleDeleteAction("data");
              }}
            >
              {activeDeleteMode === "data" ? "Deleting Data…" : "Delete Data"}
            </button>
          </article>

          <article className="deleteCard">
            <h2 className="deleteActionTitle">Delete Account</h2>
            <p className="deleteActionBody">
              Permanently deletes your account and associated data. This action cannot be undone.
            </p>
            <button
              type="button"
              className="deleteActionButton deleteActionButtonDanger"
              disabled={activeDeleteMode !== null}
              onClick={() => {
                void handleDeleteAction("account");
              }}
            >
              {activeDeleteMode === "account" ? "Deleting Account…" : "Delete Account"}
            </button>
          </article>

          <article className="deleteCard">
            <h2 className="deleteActionTitle">Signed-in Session</h2>
            <p className="deleteActionBody">
              Need to switch accounts first? Sign out from this browser session, then sign in with a different account.
            </p>
            <button
              type="button"
              className="deleteActionButton"
              disabled={activeDeleteMode !== null}
              onClick={() => {
                void handleSignOut();
              }}
            >
              Sign Out
            </button>
          </article>
        </section>
      ) : (
        <section className="deleteCard" aria-label="Sign in required">
          <h2 className="deleteActionTitle">Sign in required</h2>
          <p className="deleteActionBody">Enter your ParseCast credentials before running deletion actions.</p>

          <form className="authForm" onSubmit={handleSignIn}>
            <label className="authField">
              <span className="authLabel">Email</span>
              <input
                type="email"
                autoComplete="email"
                className="authInput"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={authLoading}
              />
            </label>

            <label className="authField">
              <span className="authLabel">Password</span>
              <input
                type="password"
                autoComplete="current-password"
                className="authInput"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={authLoading}
              />
            </label>

            <div className="authActions">
              <button type="submit" className="deleteActionButton" disabled={authLoading}>
                {authLoading ? "Signing In…" : "Sign In"}
              </button>
            </div>
          </form>

          <p className="deleteActionBody">
            Need help signing in? Contact <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or return to{" "}
            <Link href="/">home</Link>.
          </p>
        </section>
      )}
    </>
  );
}
