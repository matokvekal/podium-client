/** The public page for connecting a personal AI assistant. Printed on invitations and in share
 *  messages: an address only, never a token, code or parameter. */
export const AGENT_CONNECT_DISPLAY = "el-nino.site/agent/connect";

/** The line added to share messages. No "https://": the message's one full link stays the ride's
 *  own, and chat apps still make this tappable. */
export function agentConnectLine(locale: "en" | "he" = "en"): string {
  return locale === "he"
    ? `ליצירת רכיבה משלכם עם עוזר ה-AI: ${AGENT_CONNECT_DISPLAY}`
    : `Create your own ride with your AI assistant: ${AGENT_CONNECT_DISPLAY}`;
}
