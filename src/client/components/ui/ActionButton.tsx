import {
  actionHref,
  actionLink,
  navigateToDeepLink,
  type DeepLinkActionId,
} from "../../deepLinks";
import { Button, type ButtonProps } from "./Button";

export interface ActionButtonProps
  extends Omit<ButtonProps, "href" | "onClick"> {
  /**
   * Generated action id (#7494) — typed against the catalog, so a typo'd
   * action is a type error at build, not a dead link at runtime. The href
   * comes from the registry, never from a hand-written `?tab=` literal.
   */
  to: DeepLinkActionId;
  /** Extra params for the destination's own state (e.g. `schedule=<id>`). */
  params?: Record<string, string>;
}

/**
 * A Button that navigates to a registered deep link (#7494). It renders
 * Button's anchor branch, so the link is a real href (copyable,
 * open-in-new-tab) while the click navigates SPA-style. Actions that
 * fire instead of going somewhere do not use this — they keep a plain
 * Button with a handler and are classified transient in the registry.
 */
export function ActionButton({
  to,
  params,
  children,
  ...rest
}: ActionButtonProps) {
  return (
    <Button
      href={actionHref(to, params)}
      onClick={(e) => {
        e.preventDefault();
        navigateToDeepLink(actionLink(to, params));
      }}
      {...rest}
    >
      {children}
    </Button>
  );
}
