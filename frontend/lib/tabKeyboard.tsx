import type { KeyboardEvent, ReactNode } from "react";

/** Horizontal tablist with automatic activation and a single Tab stop. */
export function handleTabKeys(event: KeyboardEvent<HTMLElement>) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="tab"]:enabled'));
  const index = tabs.findIndex((tab) => tab === event.target);
  if (index < 0) return;
  event.preventDefault();
  const next = event.key === "Home" ? 0
    : event.key === "End" ? tabs.length - 1
    : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
  tabs[next].focus();
  tabs[next].click();
}

export function tabProps(group: string, tab: string, selected: string) {
  const active = tab === selected;
  return {
    role: "tab",
    id: group + "-" + tab + "-tab",
    "aria-controls": group + "-" + tab + "-panel",
    "aria-selected": active,
    tabIndex: active ? 0 : -1,
  };
}

export function TabPanels({ group, tabs, selected, focusable = false, children }: {
  group: string;
  tabs: readonly string[];
  selected: string;
  focusable?: boolean;
  children: ReactNode;
}) {
  return tabs.map((tab) => (
    <div
      key={tab}
      role="tabpanel"
      id={group + "-" + tab + "-panel"}
      aria-labelledby={group + "-" + tab + "-tab"}
      hidden={tab !== selected}
      tabIndex={focusable ? 0 : undefined}
    >
      {tab === selected && children}
    </div>
  ));
}
