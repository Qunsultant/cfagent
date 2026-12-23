/**
 * SupraExp Fluent seam (#7788) — the ONE place Microsoft Fluent is
 * imported. Owner ruling 2026-12-15: adopt Fluent (GUI is not our
 * differentiator; longevity governs), wrapped once behind the
 * SupraExp barrel so the library stays swappable underneath and
 * capabilities consume SupraExp components, never @fluentui
 * directly. This overturns the #2150 no-external-system stance for
 * surfaces built on this seam, starting with Stock Screener v2.
 *
 * Consumers import from "@supra/exp" only. Adding a component here
 * is the deliberate act that widens the seam; a page reaching for
 * @fluentui itself fails the pin in
 * tests/stock_screener_v2_7788.test.tsx.
 */
import React from "react";
import {
  FluentProvider,
  webLightTheme,
  webDarkTheme,
} from "@fluentui/react-components";

export {
  Badge,
  createTableColumn,
  DataGrid,
  DataGridBody,
  DataGridCell,
  DataGridHeader,
  DataGridHeaderCell,
  DataGridRow,
  Button,
  Card,
  Checkbox,
  Input,
  Radio,
  RadioGroup,
  Textarea,
  Field,
  MessageBar,
  MessageBarBody,
  makeStyles,
  mergeClasses,
  Select,
  Spinner,
  Tab,
  TabList,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  tokens,
} from "@fluentui/react-components";
export type { SelectOnChangeData, TabValue, TableColumnDefinition } from "@fluentui/react-components";

export {
  CalendarAddRegular,
  CalendarRegular,
  PlayRegular,
} from "@fluentui/react-icons";

/**
 * Fluent components (MessageBar reflow) construct
 * `window.ResizeObserver` unconditionally on mount. Environments
 * without it (jsdom, older webviews) crash the whole surface.
 * The seam owns the library, so the seam installs a no-op guard
 * once — consumers never polyfill per page. Real browsers keep
 * their native implementation untouched.
 */
class NoopResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

export function ensureResizeObserver(): void {
  const scope = globalThis as { ResizeObserver?: unknown; window?: { ResizeObserver?: unknown } };
  if (typeof scope.ResizeObserver !== "function") {
    scope.ResizeObserver = NoopResizeObserver;
  }
  if (scope.window && typeof scope.window.ResizeObserver !== "function") {
    scope.window.ResizeObserver = NoopResizeObserver;
  }
}

ensureResizeObserver();

/**
 * The Fluent theme provider, named for the seam so pages never name
 * the library. Theme follows the shell's light/dark selection when
 * the caller passes it; light is the default surface.
 */
export function SupraExpThemeProvider({
  theme = "light",
  children,
}: {
  theme?: "light" | "dark";
  children: React.ReactNode;
}) {
  ensureResizeObserver();
  return (
    <FluentProvider theme={theme === "dark" ? webDarkTheme : webLightTheme}>
      {children}
    </FluentProvider>
  );
}
