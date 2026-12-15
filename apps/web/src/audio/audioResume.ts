/**
 * Resumes the AudioContext when the page comes back (#32, guide §7). Safari suspends the
 * context while a tab is hidden (iOS can also mark it "interrupted") and does not always
 * resume it, so playback goes silent with no error. No Tone.js here: the engine passes in
 * Tone's raw context, and tests pass fakes.
 */

/** `AudioContext.state`, plus iOS Safari's "interrupted". */
export type ContextState = "running" | "suspended" | "interrupted" | "closed";

export type ResumeDecision =
  /** Nothing to do: hidden, running, closed or not loaded yet. */
  | "none"
  /** Call `context.resume()`. */
  | "resume"
  /** A resume did not take: the browser wants a user gesture. */
  | "gesture";

export interface ResumeInput {
  hidden: boolean;
  /** The raw `context.state`; anything unknown is treated as not running. */
  contextState: string;
  /** The samples are loaded (before that, the Enter studio gate unlocks audio). */
  loaded: boolean;
  /** True right after a `resume()` call settled. */
  afterResume?: boolean;
}

/** What to do for the page's visibility and the context's state. "closed" never resumes. */
export function decideResume({
  hidden,
  contextState,
  loaded,
  afterResume = false,
}: ResumeInput): ResumeDecision {
  if (contextState === "closed" || contextState === "running") return "none";
  if (hidden || !loaded) return "none";
  return afterResume ? "gesture" : "resume";
}

type Listener = () => void;

/** The part of an EventTarget the watcher uses. */
export interface ListenerTarget {
  addEventListener(type: string, listener: Listener): void;
  removeEventListener(type: string, listener: Listener): void;
}

/** The part of `document` the watcher reads. */
export interface VisibilityDoc extends ListenerTarget {
  readonly hidden: boolean;
}

/** The part of an AudioContext the watcher uses. */
export interface ResumableContext extends ListenerTarget {
  readonly state: string;
  resume(): Promise<void>;
}

export interface AudioResumeDeps {
  doc: VisibilityDoc;
  /** Gets "pageshow": Safari restores pages from the back/forward cache without a reload. */
  win: ListenerTarget;
  context: ResumableContext;
  /** False until the samples are loaded; true by default. */
  isLoaded?: () => boolean;
  /** The context runs again after being suspended: playback must re-align. */
  onResumed?: () => void;
  /** The context is running (also right after `onResumed`). */
  onRunning?: () => void;
  /** The context stopped running (suspended, interrupted or closed). */
  onSuspended?: () => void;
  /** A resume did not take: the next tap or key press resumes. */
  onNeedsGesture?: () => void;
}

/** One gesture resumes audio; any of these counts as user activation. */
export const GESTURE_EVENTS = ["pointerdown", "touchend", "keydown"] as const;

/**
 * Watches the page and the context: when the page is visible and the context is not
 * running, calls `context.resume()`. If it still isn't running (iOS often wants a gesture),
 * calls `onNeedsGesture` and resumes on the next pointerdown/touchend/keydown, once.
 * Returns a function that removes every listener.
 */
export function startAudioResume({
  doc,
  win,
  context,
  isLoaded = () => true,
  onResumed = () => {},
  onRunning = () => {},
  onSuspended = () => {},
  onNeedsGesture = () => {},
}: AudioResumeDeps): () => void {
  let stopped = false;
  let resuming = false;
  let gestureArmed = false;
  /** The context stopped running since it last ran. */
  let interrupted = context.state !== "running";

  const decide = (afterResume = false) =>
    decideResume({
      hidden: doc.hidden,
      contextState: context.state,
      loaded: isLoaded(),
      afterResume,
    });

  const disarmGesture = () => {
    if (!gestureArmed) return;
    gestureArmed = false;
    GESTURE_EVENTS.forEach((type) => doc.removeEventListener(type, onGesture));
  };

  const armGesture = () => {
    if (gestureArmed) return;
    gestureArmed = true;
    GESTURE_EVENTS.forEach((type) => doc.addEventListener(type, onGesture));
  };

  const running = () => {
    disarmGesture();
    if (interrupted) {
      interrupted = false;
      onResumed();
    }
    onRunning();
  };

  const settled = () => {
    resuming = false;
    if (stopped) return;
    if (context.state === "running") {
      running();
    } else if (decide(true) === "gesture") {
      onNeedsGesture();
      armGesture();
    }
  };

  const resume = () => {
    if (resuming) return;
    resuming = true;
    let pending: Promise<void>;
    try {
      pending = context.resume();
    } catch {
      pending = Promise.resolve();
    }
    // A rejected resume is handled like one that didn't take.
    pending.then(settled, settled);
  };

  const check = () => {
    if (!stopped && decide() === "resume") resume();
  };

  // Inside the gesture, so iOS allows it. One-time: removed before resuming.
  function onGesture() {
    disarmGesture();
    resuming = false; // a resume still waiting for its promise must not block this one
    resume();
  }

  const onStateChange = () => {
    if (stopped) return;
    if (context.state === "running") {
      if (interrupted) running();
      return;
    }
    if (!interrupted) {
      interrupted = true;
      onSuspended();
    }
    check();
  };

  doc.addEventListener("visibilitychange", check);
  win.addEventListener("pageshow", check);
  context.addEventListener("statechange", onStateChange);
  if (interrupted) onSuspended();
  check();

  return () => {
    stopped = true;
    disarmGesture();
    doc.removeEventListener("visibilitychange", check);
    win.removeEventListener("pageshow", check);
    context.removeEventListener("statechange", onStateChange);
  };
}
