/**
 * Explicit unknown-view state (#7320 S1): when a URL names a `?view=`
 * the page does not know, the page renders this notice ABOVE the
 * default view's content — the fallback is kept (the default view
 * still renders, as the pinned fallback behavior requires) but it is
 * no longer silent: the address is shown as written, and the one
 * action returns to the route's default view, the address the bare
 * route URL names. Built only from the Notice + Button primitives,
 * token-only styling.
 */
import { Button } from "./ui/Button";
import { Notice } from "./ui/Notice";
import { navigateToTab } from "../router";

export interface UnknownViewProps {
  /** Route id hosting the view (e.g. "schedules"). */
  routeId: string;
  /** The view value the URL named, as written. */
  view: string;
  /** The route's default view — where the action navigates. */
  defaultView: string;
  /** Label for the default view, when the caller knows a friendlier one. */
  defaultViewLabel?: string;
}

export function UnknownView({ routeId, view, defaultView, defaultViewLabel }: UnknownViewProps) {
  return (
    <Notice tone="warning" title="Unknown view">
      <p>
        The address names view &ldquo;{view}&rdquo;, which {routeId} does not have. Showing{" "}
        {defaultViewLabel ?? defaultView} instead.
      </p>
      <Button
        type="button"
        variant="secondary"
        onClick={() => navigateToTab(routeId, defaultView)}
      >
        Go to {defaultViewLabel ?? defaultView}
      </Button>
    </Notice>
  );
}
