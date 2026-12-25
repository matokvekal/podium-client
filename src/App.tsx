// Routing and the two gates every screen passes through: are you signed in, and do we know
// your name yet.
//
// Screens are documented at the top of their own file — what the page is for, its route,
// what it loads, what it can do. That is what makes "fix the live map page" actionable.

import type { ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "./app/AppShell";
import { FastResume } from "./app/FastResume";
import { LiveLocationProvider } from "./app/LiveLocationProvider";
import { PageViewTracker } from "./app/PageViewTracker";
import { RequireStatisticsPreview } from "./app/statisticsPreview";
import { useAuth } from "./auth/AuthContext";
import { AccountPage } from "./pages/AccountPage";
import { AdminAnalyticsPage } from "./pages/AdminAnalyticsPage";
import { EventCreatePage } from "./pages/EventCreatePage";
import { EventDetailPage } from "./pages/EventDetailPage";
import { EventGroupsPage } from "./pages/EventGroupsPage";
import { EventManagersPage } from "./pages/EventManagersPage";
import { EventParticipantsPage } from "./pages/EventParticipantsPage";
import { EventsListPage } from "./pages/EventsListPage";
import { JoinPage } from "./pages/JoinPage";
import { LiveEventPage } from "./pages/LiveEventPage";
import { LoginPage } from "./pages/LoginPage";
import { ProfileSetupPage } from "./pages/ProfileSetupPage";
import { RideChatPage } from "./pages/RideChatPage";
import { SharedRidesPage } from "./pages/SharedRidesPage";
import { SharedTrackPage } from "./pages/SharedTrackPage";
import { StatisticsAchievementsPage } from "./pages/StatisticsAchievementsPage";
import { StatisticsLeaderboardPage } from "./pages/StatisticsLeaderboardPage";
import { StatisticsPage } from "./pages/StatisticsPage";
import { TeamDetailPage } from "./pages/TeamDetailPage";
import { TeamsPage } from "./pages/TeamsPage";
import { TermsPage } from "./pages/TermsPage";
import { TracksPage } from "./pages/TracksPage";
import { EntryChoicePage } from "./ride-studio/EntryChoicePage";
import { RideStudioPage } from "./ride-studio/RideStudioPage";
import { StudioGate } from "./ride-studio/StudioGate";
import { AgentAuthorizePage } from "./pages/AgentAuthorizePage";
import { RouteBuilderPage } from "./route-builder/RouteBuilderPage";
import { useUserModeStore } from "./store/userModeStore";

function RequireAuth({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  const { status, requiresProfile } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return <p className="muted">Loading…</p>;
  }

  if (status === "signed-out") {
    // Remember where they were headed, so a token that expired mid-ride does not also lose
    // their place.
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (requiresProfile && location.pathname !== "/account/setup") {
    // Carry the destination through the setup detour, the same way the sign-in redirect
    // above does. Without it, a first-time rider opening a /join/:code link signed in,
    // got bounced to setup, and was then dropped on the home screen — the code they were
    // invited with gone, and no participant row ever created. They only ended up on the
    // start list if they thought to open the link a second time.
    return <Navigate to="/account/setup" replace state={{ from: location.pathname }} />;
  }

  // `bare`: a full-screen page that brings its own Back control (the Route Builder's map).
  if (bare) return children;
  return <AppShell>{children}</AppShell>;
}

/**
 * Organizer-only screens (create / edit an event, the track planner). In Rider mode these
 * have no entry point in the UI at all — this guard is only for a stale bookmark or a typed
 * URL, sending it back home instead of onto an organizer screen. The components and routes
 * themselves are untouched; switching to Organizer mode restores access with no reload.
 *
 * Also bounces an account the server has NOT enabled for ride creation
 * (`profile.canOrganize === false`), even if a stale "organizer" preference is still in
 * localStorage — AppShell's useEnforceOrganizerEligibility clears that too, but this closes
 * the render-before-effect gap for a directly-typed URL. `undefined` (offline / cached
 * profile) is not a denial, so it still falls through to the mode check.
 */
function RequireOrganizer({ children }: { children: ReactNode }) {
  const mode = useUserModeStore((state) => state.mode);
  const canOrganize = useAuth().profile?.canOrganize;
  if (mode === "rider" || canOrganize === false) return <Navigate to="/" replace />;
  return <>{children}</>;
}

/**
 * The events list is the one screen that works for a stranger with no account and no server
 * — like opening a native app before you've signed into anything. It reads the public event
 * list (or a local cache of it) rather than "my events", and only prompts sign-in for actions
 * that actually need an identity: creating, joining, or anything else behind RequireAuth.
 */
function OpenHome({ children }: { children: ReactNode }) {
  const { status, requiresProfile } = useAuth();

  if (status === "signed-in" && requiresProfile) {
    return <Navigate to="/account/setup" replace />;
  }

  return <AppShell>{children}</AppShell>;
}

/**
 * Same open-access gate as OpenHome, but WITHOUT the AppShell chrome — the live map is a
 * full-screen, map-first screen that owns the whole viewport (no app header/footer to tap by
 * accident mid-ride). Its only way out is its own in-screen Back control. See
 * pages/LiveEventPage.tsx.
 */
function OpenFullBleed({ children }: { children: ReactNode }) {
  const { status, requiresProfile } = useAuth();

  if (status === "signed-in" && requiresProfile) {
    return <Navigate to="/account/setup" replace />;
  }

  return <>{children}</>;
}

export function App() {
  return (
    <>
      {/* Renders nothing. Restores the last route on a launch that landed on "/", and keeps
          that route current as the rider moves. Disabled by one flag — see
          lib/fast-resume.ts's FAST_RESUME_ENABLED. */}
      <FastResume />
      {/* Renders nothing. Fires a best-effort PAGE_VIEW on every real route change — see
          app/PageViewTracker.tsx. */}
      <PageViewTracker />
      {/* Renders nothing. The one live-location watcher for the whole app — see its own doc
          comment for why tracking must not be owned by a single page. */}
      <LiveLocationProvider />
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        {/* Terms & Conditions — a standalone legal document, no shell, open to everyone. Linked
            from the sign-in screen's "I agree" checkbox (LoginPage.tsx). */}
        <Route path="/terms" element={<TermsPage />} />

        <Route
          path="/agent/authorize"
          element={
            <RequireAuth>
              <AgentAuthorizePage />
            </RequireAuth>
          }
        />

        <Route
          path="/account/setup"
          element={
            <RequireAuth>
              <ProfileSetupPage />
            </RequireAuth>
          }
        />

        <Route
          path="/"
          element={
            <OpenHome>
              <EventsListPage />
            </OpenHome>
          }
        />
        <Route
          path="/events/new"
          element={
            <RequireAuth>
              <RequireOrganizer>
                <EventCreatePage />
              </RequireOrganizer>
            </RequireAuth>
          }
        />
        {/* Ride Studio (src/ride-studio): full-screen, no app shell (StudioGate). Both pages hand
            anyone they cannot serve — flag off, no organizer permission — straight back to
            /events/new, which is unchanged. */}
        <Route
          path="/events/start"
          element={
            <StudioGate>
              <RequireOrganizer>
                <EntryChoicePage />
              </RequireOrganizer>
            </StudioGate>
          }
        />
        <Route
          path="/events/studio"
          element={
            <StudioGate>
              <RequireOrganizer>
                <RideStudioPage />
              </RequireOrganizer>
            </StudioGate>
          }
        />
        {/* Same component as /events/new — EventCreatePage.tsx detects an :eventId param and
            switches to edit mode ("edit event take us to like the create so i change
            anything"), loading and PATCHing that event instead of POSTing a new one.

            NOT gated by RequireOrganizer: editing an event you already own is an OWNER action,
            authorised server-side (PATCH /events/:eventId asserts ownership), not a browse-mode
            concern — same reasoning as EventDetailPage's showOrganizerUi. The Edit button on the
            detail page is shown to the owner in either mode, so this route must open for them.
            RequireOrganizer stays on /events/new and /routes (starting something new). */}
        <Route
          path="/events/:eventId/edit"
          element={
            <RequireAuth>
              <EventCreatePage />
            </RequireAuth>
          }
        />
        {/* Viewing is open — a public event's detail is readable by anyone, guest or not
            (server: GET /events/:eventId now takes optionalAuth). Actions that mutate
            (edit, status, join) check auth status inside EventDetailPage itself and route to
            /login when attempted signed out, the same pattern the home page's "+ Add" uses.
            Its route map and rider results render inline on this same page — no separate
            click-through — using mock data (lib/mock-results.ts) until the server actually has
            GET /events/:eventId/results; see plan/server-tasks.md. */}
        <Route
          path="/events/:eventId"
          element={
            <OpenHome>
              <EventDetailPage />
            </OpenHome>
          }
        />
        {/* Participants — owner-only start list/check-in/approvals. Once an event is live this
            doubles as the restricted "Manage" view (pause/resume, stop) — same page, not a
            separate screen; see EventParticipantsPage.tsx's own doc comment. */}
        <Route
          path="/events/:eventId/participants"
          element={
            <RequireAuth>
              <EventParticipantsPage />
            </RequireAuth>
          }
        />
        {/* Ride chat — the riders on this ride and its organizers (server: "event:chat", checked
            on every read and send). Signed-in only; also reachable for a finished ride from
            History. See pages/RideChatPage.tsx. */}
        <Route
          path="/events/:eventId/chat"
          element={
            <RequireAuth>
              <RideChatPage />
            </RequireAuth>
          }
        />
        {/* The live map — fully separate from the event detail page on purpose (asked for
            directly: "event page and live are 2 different pages... not same page with 2 maps").
            Open, same as the detail page: a public event's live locations (if show_live_locations
            allows it) are viewable by a guest, not just a signed-in participant. */}
        <Route
          path="/events/live/:eventId"
          element={
            <OpenFullBleed>
              <LiveEventPage />
            </OpenFullBleed>
          }
        />
        {/* Ride groups (Elite/Masters etc.) — owner-only, same reasoning as Participants above.
            Entirely client-only; no server concept of this exists yet at all — see
            store/eventGroupsStore.ts and plan/server-tasks.md Part D. */}
        <Route
          path="/events/:eventId/groups"
          element={
            <RequireAuth>
              <EventGroupsPage />
            </RequireAuth>
          }
        />
        {/* Ride managers — the creator names people by email who then run the ride with them.
            The server decides who may see / change the list; see pages/EventManagersPage.tsx. */}
        <Route
          path="/events/:eventId/managers"
          element={
            <RequireAuth>
              <EventManagersPage />
            </RequireAuth>
          }
        />
        {/* Rider Statistics — lifetime/yearly totals, achievements, leaderboard. Signed-in riders
            only (like Teams): this is the rider's own participation history, not a browse
            surface. See pages/StatisticsPage.tsx's own header for its current mock-data status.
            PREVIEW: only Achievements is open to every signed-in rider; /stats and
            /stats/leaderboard stay behind RequireStatisticsPreview (app/statisticsPreview.tsx). */}
        <Route
          path="/stats"
          element={
            <RequireAuth>
              <RequireStatisticsPreview>
                <StatisticsPage />
              </RequireStatisticsPreview>
            </RequireAuth>
          }
        />
        <Route
          path="/stats/achievements"
          element={
            <RequireAuth>
              <StatisticsAchievementsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/stats/leaderboard"
          element={
            <RequireAuth>
              <RequireStatisticsPreview>
                <StatisticsLeaderboardPage />
              </RequireStatisticsPreview>
            </RequireAuth>
          }
        />
        {/* /stats/year was the year-view design's own route while /stats showed an older layout.
            The design now IS /stats (see StatisticsPage.tsx's header) — this keeps the old URL,
            and anything still linking to it, working. */}
        <Route path="/stats/year" element={<Navigate to="/stats" replace />} />
        {/* Teams (clubs) — a shared schedule of rides + membership, owner-only for management.
            Entirely client-only, genuinely new territory — see store/teamsStore.ts and
            plan/server-tasks.md. */}
        <Route
          path="/teams"
          element={
            <RequireAuth>
              <TeamsPage />
            </RequireAuth>
          }
        />
        <Route
          path="/teams/:teamId"
          element={
            <RequireAuth>
              <TeamDetailPage />
            </RequireAuth>
          }
        />
        {/* Find Tracks — the public track library, at /findtracks[/<country>[/<type>]]. OpenHome, NOT RequireOrganizer: browsing
            tracks is the app's front door, and gating it behind organizer mode is what kept it
            invisible to the riders it is for. Only the "Ride it" button inside is organizer-only
            (TrackGalleryCard), the same way TrackCard has always gated "Plan a ride". */}
        {/* A splat, so a new URL facet (state, area) is a lib/find-tracks-url.ts change only.
            TracksPage redirects any non-canonical spelling. */}
        <Route
          path="/findtracks/*"
          element={
            <OpenHome>
              <TracksPage />
            </OpenHome>
          }
        />
        {/* ONE shared track — /mtb/<trackId>, /gravel/<trackId>, /road/<trackId> (a card's Share
            button; lib/track-share-url.ts). Open like Find Tracks: the link must show the track to
            whoever opens it. Signing in from the menu returns here (AppDrawer's goToLogin). */}
        {(["mtb", "gravel", "road"] as const).map((terrain) => (
          <Route
            key={terrain}
            path={`/${terrain}/:trackId`}
            element={
              <OpenHome>
                <SharedTrackPage />
              </OpenHome>
            }
          />
        ))}
        {/* Build a Track (src/route-builder): draw a route on a full-screen map. Signed-in, any
            rider — saving to My Tracks is a rider action; only "Ride it now" needs organizer. */}
        <Route
          path="/build"
          element={
            <RequireAuth bare>
              <RouteBuilderPage />
            </RequireAuth>
          }
        />
        {/* The address this page had before it became shareable — old bookmarks keep working. */}
        <Route path="/routes" element={<Navigate to="/findtracks" replace />} />
        <Route
          path="/account"
          element={
            <RequireAuth>
              <AccountPage />
            </RequireAuth>
          }
        />

        {/* Join by link, code or QR.
            OPEN, not RequireAuth. This is the first thing a stranger ever sees of the app — the
            organizer's shared link and printed QR both point here — and gating it sent them to
            the login screen before they had any idea what they were being invited to. Looking a
            code up is already unauthenticated (GET /events/by-code/:code, frozen), so a guest can
            be shown the ride itself: JoinPage.tsx redirects them to /events/:eventId, which is
            equally open, and the "Sign in to join" CTA there is where an identity first becomes
            necessary. Signing in only guards the ACT of joining — POST /events/join is still
            requireAuth server-side, which is the check that actually matters. */}
        <Route
          path="/join"
          element={
            <OpenHome>
              <JoinPage />
            </OpenHome>
          }
        />
        <Route
          path="/join/:code"
          element={
            <OpenHome>
              <JoinPage />
            </OpenHome>
          }
        />

        {/* One link over 2-3 rides on the same day (server: sql/037).

            OPEN, exactly like /join/:code above and for the same reason: this is the first thing
            a stranger sees of the app. An organizer who created a long ride and a short one
            shares ONE link, and this is the chooser it opens — "<Owner> created 2 rides, which
            one are you riding?" — with nothing pre-selected.

            It joins nothing itself. Picking a card hands off to /join/:code, so the bib,
            approval and sign-in rules keep their single implementation and this page cannot
            drift from them. A link whose group has shrunk to one ride redirects straight there,
            which is where it would have gone before the rides were ever connected. */}
        <Route
          path="/share/:codes"
          element={
            <OpenHome>
              <SharedRidesPage />
            </OpenHome>
          }
        />

        {/* Private analytics — not in any nav, reached by typing the URL. RequireAuth handles a
            missing/expired session (401 -> /login); the page itself handles the server's 403 for
            anyone who is not the configured admin. The URL is not the security — the server is. */}
        <Route
          path="/admin2026"
          element={
            <RequireAuth>
              <AdminAnalyticsPage />
            </RequireAuth>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
