// Page tabs, in display order. The open tab is kept in the address as ?tab=, so a link or refresh returns to it.
export const TABS = [["chart", "Chart"], ["indicators", "Indicators"], ["wave3", "Wave 3 stocks"]] as const;
export type Tab = (typeof TABS)[number][0];
export const toTab = (x: string | null): Tab => TABS.find(([id]) => id === x)?.[0] ?? "chart";
