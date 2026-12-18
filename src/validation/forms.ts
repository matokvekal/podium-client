import { isPastDatetimeLocal } from "../lib/ride-date";
import { DESCRIPTION_MAX_CHARS } from "../lib/event-limits";
import { countWords, MEDAL_TEXT_MAX_WORDS } from "../lib/medal";

// Every form rule in the app, in one file.
//
// Each function answers one question — "can this form be submitted, and if not, which fields
// are wrong?" — and nothing else. They do no fetching, touch no store, and know nothing about
// React. A page calls one of these, and if `ok` is false it renders the errors and stops.
//
// The rules here are exactly the rules the forms already enforced inline; this moves them
// somewhere a developer can read all of them at once instead of hunting through a submit
// handler. Nothing became stricter or looser.

/**
 * `ok` is the whole answer — when it is false, `errors` has one entry per failed field, keyed
 * by the field name the form uses for its own state, so a page can highlight inputs directly.
 */
export interface ValidationResult<Field extends string> {
  ok: boolean;
  errors: Partial<Record<Field, string>>;
}

function result<Field extends string>(
  errors: Partial<Record<Field, string>>,
): ValidationResult<Field> {
  return { ok: Object.keys(errors).length === 0, errors };
}

// --- profile / onboarding ------------------------------------------------------------------

export type ProfileField = "firstName" | "lastName" | "nickname" | "country";

export interface ProfileFormValues {
  firstName: string;
  lastName: string;
  nickname: string;
  country: string;
}

/**
 * Required: first name, last name, nickname, country.
 * Optional: emergency phone — collected for a future SOS feature, never a reason to block.
 *
 * The server decides `requiresProfile` from first/last/nickname only (07-api-contract.md);
 * country is a client-side requirement of this form and is not sent yet (no `country` column
 * on users — see ProfileSetupPage's note).
 */
export function validateProfileForm(values: ProfileFormValues): ValidationResult<ProfileField> {
  const errors: Partial<Record<ProfileField, string>> = {};
  if (!values.firstName.trim()) errors.firstName = "First name is required.";
  if (!values.lastName.trim()) errors.lastName = "Last name is required.";
  if (!values.nickname.trim()) errors.nickname = "Nickname is required.";
  if (!values.country) errors.country = "Select your country.";
  return result(errors);
}

// --- create event --------------------------------------------------------------------------

export type CreateEventField = "name" | "startsAt" | "route" | "description" | "medalText";

export interface CreateEventFormValues {
  name: string;
  startsAt: string;
  /** True once a track has been picked or uploaded. */
  hasRoute: boolean;
  /** Edit mode only ever requires a name — see below. */
  isEditing: boolean;
  /** Optional everywhere; only ever checked for length. */
  description: string;
  /** Edit only: the start the form loaded with. Left unchanged it may be in the past (the
   *  ride may simply have begun); any NEW start must be in the future. */
  originalStartsAt?: string;
  /** Reopening an auto-finished ride: the start must be a future one even if unchanged. */
  mustBeFuture?: boolean;
  now?: Date;
  /** Completion medal (sql/061): when switched on, the dedication is required, ≤30 words. */
  medalEnabled?: boolean;
  medalText?: string;
}

/**
 * Creating requires a name, a start date/time and a track.
 *
 * Editing requires only a name, on purpose: a route is never prefilled back into the edit
 * form (there is no server field to read it from), so demanding one there would trap every
 * edit behind re-picking a track the event already has.
 *
 * The description length rule applies to BOTH modes — the server enforces it on create and
 * update alike, so the form must not let an edit through that a create would refuse.
 */
export function validateCreateEventForm(
  values: CreateEventFormValues,
): ValidationResult<CreateEventField> {
  const errors: Partial<Record<CreateEventField, string>> = {};
  if (!values.name.trim()) errors.name = "Name is required.";
  if (!values.isEditing) {
    if (!values.startsAt.trim()) errors.startsAt = "Start date and time are required.";
    if (!values.hasRoute) errors.route = "Pick a track for this ride.";
  }
  // The textarea's maxLength already stops typing at the cap; this catches the ways round it
  // (paste on some browsers, autofill, a value restored from a draft) so the organizer is told
  // here instead of by a 400. Trimmed because the server trims before it measures.
  const changed = !values.isEditing || values.startsAt !== values.originalStartsAt;
  if (
    !errors.startsAt &&
    (changed || values.mustBeFuture) &&
    isPastDatetimeLocal(values.startsAt, values.now)
  ) {
    errors.startsAt = "This date has already passed. Check the day and month.";
  } else if (values.mustBeFuture && !values.startsAt) {
    errors.startsAt = "Pick a new future date to reopen this ride.";
  }
  if (values.description.trim().length > DESCRIPTION_MAX_CHARS) {
    errors.description = `Description must be ${DESCRIPTION_MAX_CHARS} characters or fewer.`;
  }
  // Only while the medal is on — a dedication left behind with the switch off is never sent.
  if (values.medalEnabled) {
    const words = countWords(values.medalText ?? "");
    if (words === 0) errors.medalText = "Write a medal dedication, or turn the medal off.";
    else if (words > MEDAL_TEXT_MAX_WORDS)
      errors.medalText = `The medal dedication can be at most ${MEDAL_TEXT_MAX_WORDS} words.`;
  }
  return result(errors);
}

/**
 * Which required fields are EMPTY right now — drives the red outline the moment the create form
 * opens, and lifts it the moment the field is valid (and restores it when cleared).
 *
 * Deliberately narrower than validateCreateEventForm: it only answers "is it missing?", never
 * "is it wrong?" (a past date, an over-long description), so a half-typed value is not shouted
 * at. Edit mode only ever requires a name, same as the submit-time rule.
 */
export function emptyRequiredCreateFields(values: {
  name: string;
  startsAt: string;
  hasRoute: boolean;
  isEditing: boolean;
  medalEnabled?: boolean;
  medalText?: string;
}): Record<CreateEventField, boolean> {
  return {
    name: !values.name.trim(),
    startsAt: !values.isEditing && !values.startsAt.trim(),
    route: !values.isEditing && !values.hasRoute,
    description: false,
    medalText: Boolean(values.medalEnabled) && countWords(values.medalText ?? "") === 0,
  };
}

// --- join a ride ---------------------------------------------------------------------------

export type JoinRideField = "code";

export interface JoinRideFormValues {
  code: string;
}

/**
 * An event code is `DDMMYYYY` plus a letter suffix (07-api-contract.md), so anything shorter
 * than 4 characters cannot be one — the same minimum the code entry already used. It is
 * deliberately only a length check: the server decides whether a code is real.
 *
 * Bib is NOT validated here. `POST /events/join` accepts it as optional and the server
 * enforces `requiresBib` itself; adding a client rule would be a new restriction, not a
 * description of the existing one.
 */
export function validateJoinRideForm(values: JoinRideFormValues): ValidationResult<JoinRideField> {
  const errors: Partial<Record<JoinRideField, string>> = {};
  if (values.code.trim().length < 4) errors.code = "Enter the event code.";
  return result(errors);
}
