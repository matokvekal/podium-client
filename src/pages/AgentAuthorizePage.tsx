/**
 * /agent/authorize — the signed-in person connects their own AI assistant (type the code the
 * assistant showed, review what it asks for, approve or refuse) and can disconnect it again.
 * The token goes from the server to the assistant; this page never sees one.
 */

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "../lib/api-client";

interface PendingRequest {
  agentName: string;
  scopes: string[];
  tokenLifetimeDays: number;
}

interface Connection {
  id: number;
  name: string;
  expiresAt: string;
  lastUsedAt: string | null;
}

const SCOPE_TEXT: Record<string, string> = {
  "routes:write": "Upload GPX routes",
  "rides:draft": "Create and edit draft rides",
  "rides:publish": "Publish rides under your name, after you confirm in the chat",
};

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message : "Something went wrong. Please try again.";

export function AgentAuthorizePage() {
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<PendingRequest | null>(null);
  const [outcome, setOutcome] = useState<"approved" | "denied" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [connections, setConnections] = useState<Connection[]>([]);

  const load = useCallback(async () => {
    try {
      setConnections(await apiRequest<Connection[]>("/agent/authorizations/tokens"));
    } catch {
      // The list is secondary: a failure here must not block approving a code.
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  const body = { userCode: code.trim() };

  function lookup(event: FormEvent) {
    event.preventDefault();
    setOutcome(null);
    void run(async () => {
      setPending(
        await apiRequest<PendingRequest>("/agent/authorizations/lookup", { method: "POST", body }),
      );
    });
  }

  function decide(path: "approve" | "deny") {
    void run(async () => {
      await apiRequest(`/agent/authorizations/${path}`, { method: "POST", body });
      setPending(null);
      setCode("");
      setOutcome(path === "approve" ? "approved" : "denied");
      // The token appears once the assistant collects it, a few seconds later.
      window.setTimeout(() => void load(), 7000);
    });
  }

  return (
    <section className="stack" data-testid="agent-authorize">
      <h1>Connect your AI assistant</h1>
      <p className="muted">
        Ask your assistant to connect to El Niño Ride. It will show you a short code. Only approve a
        code you asked for yourself, just now.
      </p>

      {!pending && (
        <form className="card stack" onSubmit={lookup}>
          <label htmlFor="userCode">Code</label>
          <input
            id="userCode"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="XXXX-XXXX"
            autoComplete="off"
            maxLength={20}
          />
          <button type="submit" className="button" disabled={busy || code.trim().length < 8}>
            Continue
          </button>
        </form>
      )}

      {pending && (
        <div className="card stack">
          <p>
            <strong>
              <bdi>{pending.agentName}</bdi>
            </strong>{" "}
            asks to:
          </p>
          <ul>
            {pending.scopes.map((scope) => (
              <li key={scope}>{SCOPE_TEXT[scope] ?? scope}</li>
            ))}
          </ul>
          <p className="muted">
            Access lasts {pending.tokenLifetimeDays} days and you can disconnect it at any time. It
            never gets your password.
          </p>
          <button type="button" className="button" disabled={busy} onClick={() => decide("approve")}>
            Approve
          </button>
          <button
            type="button"
            className="button button--quiet"
            disabled={busy}
            onClick={() => decide("deny")}
          >
            Refuse
          </button>
        </div>
      )}

      {outcome && (
        <p role="status">
          {outcome === "approved"
            ? "Approved. Go back to your assistant; it connects by itself."
            : "Refused. Nothing was shared."}
        </p>
      )}
      {error && <p role="alert">{error}</p>}

      <h2>Connected assistants</h2>
      {connections.length === 0 && <p className="muted">None.</p>}
      {connections.map((c) => (
        <div key={c.id} className="card stack">
          <p>
            <strong>
              <bdi>{c.name}</bdi>
            </strong>
          </p>
          <p className="muted">
            Expires {day(c.expiresAt)} ·{" "}
            {c.lastUsedAt ? `last used ${day(c.lastUsedAt)}` : "not used yet"}
          </p>
          <button
            type="button"
            className="button button--quiet"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await apiRequest(`/agent/authorizations/tokens/${c.id}`, { method: "DELETE" });
                await load();
              })
            }
          >
            Disconnect
          </button>
        </div>
      ))}
    </section>
  );
}
