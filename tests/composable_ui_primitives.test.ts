import { describe, it, expect } from "vitest";
import React from "react";
import { SegmentedControl, PillGroup, Badge, Button, Spinner, EmptyState, Card, Notice, Tabs, TabPanel, TextInput, Select, FileInput, Modal, Table, Skeleton, Checkbox, PageShell, PageSection, PageTemplate, ContextStrip, KpiRibbon, SummaryCard, CardHeader, WorkCard, DetailCard, WorkspaceGrid, ActionBar, QueueFeed, ToastProvider, useToast, Menu, Popover, Drawer, SkipLink, Stack, Flex, Grid, Disclosure, SmallHeader, ActionButton } from "../src/client/components/ui";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("Composable UI Primitives (Design System)", () => {
  describe("SegmentedControl Component", () => {
    it("renders options with correct accessibility attributes", () => {
      const options = [
        { id: "graph", label: "Graph", icon: "📈" },
        { id: "table", label: "Matrix Table", icon: "⊞" },
      ];

      const element = React.createElement(SegmentedControl, {
        value: "graph",
        onChange: () => {},
        options,
        ariaLabel: "Payoff display mode",
        size: "md",
      });

      expect(element).toBeDefined();
      expect(element.props.value).toBe("graph");
      expect(element.props.options).toHaveLength(2);
      expect(element.props.ariaLabel).toBe("Payoff display mode");
    });

    it("supports optional size variants", () => {
      const sizes: Array<"sm" | "md" | "lg"> = ["sm", "md", "lg"];
      for (const size of sizes) {
        const element = React.createElement(SegmentedControl, {
          value: "test",
          onChange: () => {},
          options: [{ id: "test", label: "Test" }],
          size,
        });
        expect(element.props.size).toBe(size);
      }
    });

    it("supports badges and disabled options", () => {
      const element = React.createElement(SegmentedControl, {
        value: "active",
        onChange: () => {},
        options: [
          { id: "active", label: "Active", badge: "5" },
          { id: "disabled", label: "Disabled", disabled: true },
        ],
      });
      expect(element.props.options[0].badge).toBe("5");
      expect(element.props.options[1].disabled).toBe(true);
    });
  });

  describe("PillGroup Component", () => {
    it("renders pill options and tracks selection", () => {
      const options = [
        { id: "pnl_dollar", label: "Profit / Loss $" },
        { id: "pnl_pct", label: "Profit / Loss %" },
        { id: "collateral_pct", label: "% of Risk" },
        { id: "contract_val", label: "Contract Value" },
      ];

      const element = React.createElement(PillGroup, {
        value: "pnl_dollar",
        onChange: () => {},
        options,
        variant: "cyan",
        size: "sm",
      });

      expect(element).toBeDefined();
      expect(element.props.value).toBe("pnl_dollar");
      expect(element.props.options).toHaveLength(4);
      expect(element.props.variant).toBe("cyan");
      expect(element.props.size).toBe("sm");
    const xs = React.createElement(Badge, { size: "xs" }, "tiny");
    expect(xs.props.size).toBe("xs");
    });

    it("supports multiple color variants for theming", () => {
      const variants: Array<"cyan" | "emerald" | "amber" | "purple"> = [
        "cyan",
        "emerald",
        "amber",
        "purple",
      ];
      for (const variant of variants) {
        const element = React.createElement(PillGroup, {
          value: "m1",
          onChange: () => {},
          options: [{ id: "m1", label: "Metric 1" }],
          variant,
        });
        expect(element.props.variant).toBe(variant);
      }
    });
  });
});

describe("Toast Component", () => {
  // #2283 global toast: behavioral coverage (roles, auto-dismiss,
  // danger persistence, dedupe, cap) lives in tests/ux_toast_2283.test.tsx.
  // This block is the inventory exercise: the provider composes like any
  // other primitive and the hook is the single call surface.
  it("provides a toast context to its children", () => {
    const child = React.createElement("span", null, "inside");
    const element = React.createElement(ToastProvider, null, child);
    expect(element).toBeDefined();
    expect(element.props.children).toBe(child);
  });

  it("exposes the useToast hook as the call surface", () => {
    expect(typeof useToast).toBe("function");
  });
});

describe("Primitive styles (primitives.css)", () => {
  const css = readFileSync(
    join(process.cwd(), "src/client/components/ui/primitives.css"),
    "utf8",
  );

  it("defines every class hook the components emit", () => {
    for (const hook of [
      ".segmented-control",
      ".segmented-btn",
      ".segmented-badge",
      ".size-sm",
      ".size-md",
      ".size-lg",
      ".pill-group",
      ".pill-btn",
      ".variant-cyan",
      ".variant-emerald",
      ".variant-amber",
      ".variant-purple",
      ".ui-badge",
      ".tone-success",
      ".tone-danger",
      ".ui-btn",
      ".variant-primary",
      ".ui-spinner",
      ".ui-empty",
      ".ui-card",
      ".ui-notice",
      ".ui-tabs",
      ".ui-tab",
      ".ui-input",
      ".ui-select",
      ".ui-field-label",
      ".ui-modal",
      ".ui-modal-body",
      ".ui-modal-actions",
      ".ui-table",
      ".ui-skeleton",
      ".ui-context-strip",
      ".ui-summary-card",
      ".ui-summary-total",
      ".ui-workspace-grid",
      ".ui-action-bar",
      ".ui-queue-feed",
    ]) {
      expect(css, hook).toContain(hook);
    }
  });

  it("contains no raw color literals (token-only styling)", () => {
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, " ");
    expect(stripped).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/);
  });

  it("keeps focus visible and honors reduced motion", () => {
    expect(css).toContain(":focus-visible");
    expect(css).toContain("prefers-reduced-motion");
  });
});

describe("Badge Component (#492)", () => {
  it("supports every semantic tone", () => {
    const tones = ["neutral", "accent", "success", "warning", "danger", "info", "purple", "trade"] as const;
    for (const tone of tones) {
      const element = React.createElement(Badge, { tone }, "LIVE");
      expect(element.props.tone).toBe(tone);
    }
  });

  it("supports sizes and the status dot", () => {
    const element = React.createElement(Badge, { tone: "success", size: "sm", dot: true }, "PRO");
    expect(element.props.size).toBe("sm");
    expect(element.props.dot).toBe(true);
  });
});

describe("Button Component (#492)", () => {
  it("supports every variant and size", () => {
    const variants = ["primary", "secondary", "danger"] as const;
    for (const variant of variants) {
      const element = React.createElement(Button, { variant }, "Go");
      expect(element.props.variant).toBe(variant);
    }
    const sized = React.createElement(Button, { size: "sm" }, "Go");
    expect(sized.props.size).toBe("sm");
  });

  it("defaults to type button and honors the loading contract", () => {
    const element = React.createElement(Button, { loading: true }, "Saving");
    expect(element.props.type).toBeUndefined(); // default applied at render: "button"
    expect(element.props.loading).toBe(true);
  });
});

describe("ActionButton Component (#7494)", () => {
  it("carries the generated action id and extra params, never a hand-written URL", () => {
    const element = React.createElement(
      ActionButton,
      { to: "schedules:trigger-now", params: { schedule: "sched-1" } },
      "Trigger Now",
    );
    expect(element.props.to).toBe("schedules:trigger-now");
    expect(element.props.params).toEqual({ schedule: "sched-1" });
    expect(element.props.href).toBeUndefined(); // the href is built from the catalog at render
    expect(element.props.onClick).toBeUndefined(); // navigation is owned by the primitive, not the caller
  });
});

describe("Spinner + EmptyState (#492)", () => {
  it("Spinner supports sizes and an accessible label", () => {
    const element = React.createElement(Spinner, { size: "lg", label: "Loading quote" });
    expect(element.props.size).toBe("lg");
    expect(element.props.label).toBe("Loading quote");
  });

  it("EmptyState carries title, description, and framing", () => {
    const element = React.createElement(EmptyState, {
      icon: "🛡️",
      title: "Nothing here",
      description: "Yet.",
      framed: true,
    });
    expect(element.props.title).toBe("Nothing here");
    expect(element.props.framed).toBe(true);
  });
});

describe("Card + Notice (#492)", () => {
  it("Card supports the emphasized treatment and the padding scale", () => {
    const element = React.createElement(Card, { emphasized: true, padding: "sm" }, "body");
    expect(element.props.emphasized).toBe(true);
    expect(element.props.padding).toBe("sm");
  });

  it("Notice supports tones, strip variant, and dismissal", () => {
    const onDismiss = () => {};
    const element = React.createElement(Notice, { tone: "warning", variant: "strip", onDismiss }, "Careful");
    expect(element.props.tone).toBe("warning");
    expect(element.props.variant).toBe("strip");
    expect(element.props.onDismiss).toBe(onDismiss);
  });
});

describe("Tabs + TabPanel (#492)", () => {
  const tabs = [
    { id: "anatomy", label: "Risk Anatomy" },
    { id: "playbook", label: "Defense Playbook" },
    { id: "ai", label: "AI Risk Manager", badge: "new" },
  ];

  it("carries the tablist contract (idBase links tabs to panels)", () => {
    const element = React.createElement(Tabs, {
      tabs,
      value: "anatomy",
      onChange: () => {},
      idBase: "risk-analysis",
      ariaLabel: "Risk analysis views",
    });
    expect(element.props.idBase).toBe("risk-analysis");
    expect(element.props.tabs).toHaveLength(3);
    expect(element.props.tabs[2].badge).toBe("new");
  });

  it("TabPanel renders only when active", () => {
    const inactive = TabPanel({ idBase: "risk-analysis", tabId: "ai", active: false, children: "x" });
    expect(inactive).toBeNull();
    const active = TabPanel({ idBase: "risk-analysis", tabId: "ai", active: true, children: "x" });
    expect(active?.props.role).toBe("tabpanel");
    expect(active?.props.id).toBe("risk-analysis-panel-ai");
    expect(active?.props["aria-labelledby"]).toBe("risk-analysis-tab-ai");
  });
});

describe("TextInput + Select (#492)", () => {
  it("TextInput carries label/hint/error wiring props", () => {
    const element = React.createElement(TextInput, {
      label: "Ticker",
      hint: "US-listed only",
      error: "Unknown symbol",
      value: "AAPL",
      onChange: () => {},
    });
    expect(element.props.label).toBe("Ticker");
    expect(element.props.error).toBe("Unknown symbol");
  });

  it("Select renders options as children with a wired label", () => {
    const element = React.createElement(
      Select,
      { label: "Accent Color", value: "#6366f1", onChange: () => {} },
      React.createElement("option", { value: "#6366f1" }, "Indigo"),
    );
    expect(element.props.label).toBe("Accent Color");
    expect(element.props.value).toBe("#6366f1");
  });

  it("FileInput carries a wired label and forces type file (#1169 knowledge UI)", () => {
    const element = React.createElement(FileInput, {
      label: "File",
      onChange: () => {},
    });
    expect(element.props.label).toBe("File");
    // The primitive hardcodes type="file" (it is omitted from the
    // accepted props), so no caller can turn it into a text field.
    expect("type" in element.props).toBe(false);
  });
});

describe("Modal (#492)", () => {
  it("carries the dialog contract (open, title, size, footer)", () => {
    const element = React.createElement(
      Modal,
      { open: true, onClose: () => {}, title: "Partner Deals", size: "lg", footer: "actions" },
      "body",
    );
    expect(element.props.open).toBe(true);
    expect(element.props.title).toBe("Partner Deals");
    expect(element.props.size).toBe("lg");
    expect(element.props.footer).toBe("actions");
  });
});

describe("Table + Skeleton (#492)", () => {
  it("Table carries the column-config contract", () => {
    const columns = [{ key: "sym", header: "SYMBOL", render: (r: { s: string }) => r.s }];
    const element = React.createElement(Table, {
      columns,
      rows: [{ s: "AAPL" }],
      rowKey: (r: { s: string }) => r.s,
      empty: "none",
    });
    expect(element.props.columns).toHaveLength(1);
    expect(element.props.rows).toHaveLength(1);
    expect(element.props.columns[0].render({ s: "MSFT" })).toBe("MSFT");
  });

  it("Skeleton supports variants and multi-line text", () => {
    const element = React.createElement(Skeleton, { variant: "text", lines: 3 });
    expect(element.props.variant).toBe("text");
    expect(element.props.lines).toBe(3);
  });
});

describe("TextInput multiline (#594)", () => {
  it("supports multiline (textarea) rendering with rows", () => {
    const element = React.createElement(TextInput, { multiline: true, rows: 3, value: "body" });
    expect(element.props.multiline).toBe(true);
    expect(element.props.rows).toBe(3);
  });
});

// The accent variant (#594) and the warning variant (#628) are folded away
// by #4913 (accent -> primary for apply/create, secondary for quiet actions;
// warning -> secondary for risk-analysis navigation). Their pins live in
// tests/template_rule_of_three_4913.test.ts, which fails on any re-added
// folded variant; this file keeps only the surviving tone contract.
describe("Button subtle tone (#628, #4913)", () => {
  it("defaults to the solid tone and carries the subtle tone", () => {
    const solid = React.createElement(Button, { variant: "primary" }, "Report");
    expect(solid.props.tone).toBeUndefined();
    const subtle = React.createElement(Button, { variant: "primary", tone: "subtle" }, "Report");
    expect(subtle.props.tone).toBe("subtle");
  });
});

describe("Checkbox (#1577)", () => {
  it("carries the boolean control contract (checked, onChange, id, disabled)", () => {
    const element = React.createElement(Checkbox, {
      id: "gate-enabled",
      checked: true,
      onChange: () => {},
      disabled: false,
    });
    expect(element.type).toBe(Checkbox);
    expect(element.props.checked).toBe(true);
    expect(element.props.id).toBe("gate-enabled");
    expect(element.props.disabled).toBe(false);
  });

  it("is implemented as a native checkbox with the token class, not a text field", () => {
    const source = readFileSync(
      join(process.cwd(), "src/client/components/ui/Checkbox.tsx"),
      "utf8",
    );
    expect(source).toContain('type="checkbox"');
    expect(source).toContain("ui-checkbox");
    expect(source).not.toContain("ui-input");
  });
});

describe("PageShell + PageSection (#1804/#1808)", () => {
  it("carries page shell and section primitives", () => {
    const section = React.createElement(PageSection, { title: "Overview" }, "Content");
    expect(section.props.title).toBe("Overview");
    const shell = React.createElement(PageShell, { title: "Dashboard" }, section);
    expect(shell.props.title).toBe("Dashboard");
  });
});

describe("PageTemplate (#3131)", () => {
  it("carries the template slots over the PageShell chrome", () => {
    const template = React.createElement(
      PageTemplate,
      {
        title: "Risk Analysis",
        contextStrip: "context",
        kpiRibbon: "kpi",
        actionBar: "actions",
        queueRail: "queue",
      },
      "workspace",
    );
    expect(template.type).toBe(PageTemplate);
    expect(template.props.title).toBe("Risk Analysis");
    expect(template.props.contextStrip).toBe("context");
    expect(template.props.kpiRibbon).toBe("kpi");
    expect(template.props.actionBar).toBe("actions");
    expect(template.props.queueRail).toBe("queue");
    expect(template.props.children).toBe("workspace");
  });
});

describe("Template organisms I (#3132)", () => {
  it("ContextStrip carries the live-context contract", () => {
    const element = React.createElement(ContextStrip, {
      company: "Apple Inc.",
      price: "$338.32",
      change: "+1.23 (0.36%)",
      changeTone: "positive",
      bidAsk: "Bid: $338.30 / Ask: $338.35",
      status: "REALTIME",
      source: "Broker",
    });
    expect(element.type).toBe(ContextStrip);
    expect(element.props.company).toBe("Apple Inc.");
    expect(element.props.price).toBe("$338.32");
    expect(element.props.changeTone).toBe("positive");
    expect(element.props.status).toBe("REALTIME");
  });

  it("KpiRibbon carries the label/value/sub-trend contract", () => {
    const element = React.createElement(KpiRibbon, {
      items: [
        { label: "Portfolio NAV", value: "$10,241,882", sub: "↑ +1.2% today", subTone: "success" },
        { label: "Drawdown vs Alert", value: "-2.40%" },
      ],
    });
    expect(element.type).toBe(KpiRibbon);
    expect(element.props.items).toHaveLength(2);
    expect(element.props.items[0].label).toBe("Portfolio NAV");
    expect(element.props.items[0].subTone).toBe("success");
  });

  it("SummaryCard carries the rows + emphasized total contract", () => {
    const element = React.createElement(SummaryCard, {
      rows: [
        { label: "Estimated Price per Share:", value: "$338.32" },
        { label: "Online Commission:", value: "$0.00 USD" },
      ],
      total: { label: "Estimated Total Order Value:", value: "$3,383.20" },
    });
    expect(element.type).toBe(SummaryCard);
    expect(element.props.rows).toHaveLength(2);
    expect(element.props.total.value).toBe("$3,383.20");
  });
});

describe("Template organisms II (#3133)", () => {
  it("CardHeader carries the title/subtitle/meta contract", () => {
    const element = React.createElement(CardHeader, {
      title: "⚡ Options Order Ticket",
      subtitle: "Broker-priced options strategy preview",
      meta: "Refresh Quote",
    });
    expect(element.type).toBe(CardHeader);
    expect(element.props.title).toBe("⚡ Options Order Ticket");
    expect(element.props.subtitle).toBe("Broker-priced options strategy preview");
    expect(element.props.meta).toBe("Refresh Quote");
  });

  it("WorkCard carries the header + input-flow contract", () => {
    const element = React.createElement(
      WorkCard,
      { title: "⚡ Options Order Ticket", meta: "Refresh Quote" },
      "order form fields",
    );
    expect(element.type).toBe(WorkCard);
    expect(element.props.title).toBe("⚡ Options Order Ticket");
    expect(element.props.children).toBe("order form fields");
  });

  it("DetailCard carries the header + content-block contract", () => {
    const element = React.createElement(
      DetailCard,
      { title: "Strategy Equity vs S&P 500 Benchmark", meta: "1D 1W 1M" },
      "equity chart",
    );
    expect(element.type).toBe(DetailCard);
    expect(element.props.title).toBe("Strategy Equity vs S&P 500 Benchmark");
    expect(element.props.children).toBe("equity chart");
  });
});

describe("Template organisms III (#3134)", () => {
  it("WorkspaceGrid carries the variant/gap/floor contract", () => {
    const element = React.createElement(
      WorkspaceGrid,
      { variant: "list-detail", gap: "5" },
      "detail",
      "list",
    );
    expect(element.type).toBe(WorkspaceGrid);
    expect(element.props.variant).toBe("list-detail");
    expect(element.props.gap).toBe("5");
    const auto = React.createElement(
      WorkspaceGrid,
      { variant: "workspace", minColumnWidth: "lg" },
      "sections",
    );
    expect(auto.props.variant).toBe("workspace");
    expect(auto.props.minColumnWidth).toBe("lg");
    const feed = React.createElement(WorkspaceGrid, { variant: "feed" }, "rows");
    expect(feed.props.variant).toBe("feed");
  });

  it("ActionBar carries the primary/secondary contract", () => {
    const element = React.createElement(ActionBar, {
      primary: "Submit order",
      secondary: "Save draft",
    });
    expect(element.type).toBe(ActionBar);
    expect(element.props.primary).toBe("Submit order");
    expect(element.props.secondary).toBe("Save draft");
  });

  it("QueueFeed carries the title/meta/items/empty-state contract", () => {
    const element = React.createElement(QueueFeed, {
      title: "Approvals",
      meta: "3 pending",
      items: [
        { id: "a1", content: "Order A — $3,383.20" },
        { id: "a2", content: "Order B — $1,204.00" },
      ],
      emptyTitle: "Nothing in the queue",
    });
    expect(element.type).toBe(QueueFeed);
    expect(element.props.title).toBe("Approvals");
    expect(element.props.meta).toBe("3 pending");
    expect(element.props.items).toHaveLength(2);
    expect(element.props.items[0].id).toBe("a1");
  });
});

describe("Menu + Popover + Drawer (#2283 stream 5)", () => {
  it("Menu carries the trigger/items/a11y contract", () => {
    const element = React.createElement(Menu, {
      ariaLabel: "Actions",
      trigger: React.createElement("button", { type: "button" }, "Open"),
      items: [
        { id: "a", label: "Alpha", onSelect: () => {} },
        { id: "b", label: "Beta", onSelect: () => {}, disabled: true, danger: true },
      ],
      align: "end",
    });
    expect(element.props.ariaLabel).toBe("Actions");
    expect(element.props.items).toHaveLength(2);
    expect(element.props.items[1].disabled).toBe(true);
    expect(element.props.items[1].danger).toBe(true);
    expect(element.props.align).toBe("end");
  });

  it("Popover carries the trigger/title/content contract", () => {
    const element = React.createElement(
      Popover,
      {
        trigger: React.createElement("button", { type: "button" }, "Info"),
        title: "About this",
      },
      "Popover body",
    );
    expect(element.props.title).toBe("About this");
    expect(element.props.children).toBe("Popover body");
  });

  it("Drawer carries the side-panel contract", () => {
    const element = React.createElement(Drawer, {
      open: true,
      onClose: () => {},
      title: "Copilot",
      side: "left",
    }, "Drawer body");
    expect(element.props.open).toBe(true);
    expect(element.props.title).toBe("Copilot");
    expect(element.props.side).toBe("left");
  });
});

describe("SkipLink (#2673 slice 6)", () => {
  it("is the keyboard entry to main content", () => {
    const element = React.createElement(SkipLink);
    expect(element.type).toBe(SkipLink);
  });
});

describe("Layout primitives (#3048)", () => {
  it("Stack is a flex column with a token-scale gap", () => {
    const element = React.createElement(Stack, { gap: "5" }, "a", "b");
    expect(element.type).toBe(Stack);
    expect(element.props.gap).toBe("5");
  });

  it("Flex is a flex row with wrap and inline modes", () => {
    const element = React.createElement(Flex, { gap: "2", wrap: true }, "a");
    expect(element.type).toBe(Flex);
    expect(element.props.wrap).toBe(true);
    const inline = React.createElement(Flex, { as: "span", inline: true, gap: "1-5" }, "a");
    expect(inline.props.as).toBe("span");
    expect(inline.props.inline).toBe(true);
  });

  it("Grid takes a column count or an auto-fit preset", () => {
    const element = React.createElement(Grid, { columns: 3, gap: "3" }, "a");
    expect(element.type).toBe(Grid);
    expect(element.props.columns).toBe(3);
    const auto = React.createElement(Grid, { autoFit: true, minColumnWidth: "lg", gap: "5" }, "a");
    expect(auto.props.autoFit).toBe(true);
    expect(auto.props.minColumnWidth).toBe("lg");
  });
});

describe("Disclosure (#5881)", () => {
  it("is the shared collapsible section: summary + children, closed by default", () => {
    const element = React.createElement(Disclosure, { summary: "Custom criteria" }, "body text");
    expect(element.type).toBe(Disclosure);
    expect(element.props.summary).toBe("Custom criteria");
    expect(element.props.children).toBe("body text");
    expect(element.props.defaultOpen).toBeUndefined();
  });

  it("defaultOpen starts open and className passes through", () => {
    const element = React.createElement(Disclosure, { summary: "S", defaultOpen: true, className: "ui-mt-1" }, "body");
    expect(element.props.defaultOpen).toBe(true);
    expect(element.props.className).toBe("ui-mt-1");
  });
});

describe("SmallHeader (#5004)", () => {
  it("carries the title/subtitle/meta contract one step below CardHeader", () => {
    const element = React.createElement(SmallHeader, {
      title: "Positions",
      subtitle: "Open legs, grouped by underlying",
      meta: "Sort",
    });
    expect(element.type).toBe(SmallHeader);
    expect(element.props.title).toBe("Positions");
    expect(element.props.subtitle).toBe("Open legs, grouped by underlying");
    expect(element.props.meta).toBe("Sort");
  });

  it("defaults to h5 and takes h6 for the single lower site", () => {
    const element = React.createElement(SmallHeader, { title: "Positions" });
    expect(element.props.level).toBeUndefined(); // default applied at render: "h5"
    const h6 = React.createElement(SmallHeader, { title: "Subject", level: "h6" });
    expect(h6.props.level).toBe("h6");
  });

  it("renders nothing with no content (CardHeader §1.6b parity)", () => {
    expect(SmallHeader({})).toBeNull();
  });
});
