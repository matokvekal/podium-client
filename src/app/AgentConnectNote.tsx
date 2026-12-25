/**
 * The quiet "bring your own assistant" line under invitations and public ride pages. A plain
 * anchor on purpose: /agent/connect is a static page outside the React router. Never carries a
 * token, code or any other parameter.
 */
export function AgentConnectNote() {
  return (
    <aside className="card stack" style={{ textAlign: "center", gap: 4 }}>
      <p style={{ margin: 0 }}>Want to create your own ride?</p>
      <p className="muted" style={{ margin: 0 }}>
        Connect your personal AI assistant to EL-NINO.
      </p>
      <a href="/agent/connect">el-nino.site/agent/connect</a>
    </aside>
  );
}
