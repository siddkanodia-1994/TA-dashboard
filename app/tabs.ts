// Sections of the page, in menu order. The open one is kept in the address as ?tab=, so a link or refresh returns to it.
export const TABS = [["levels", "Levels"], ["waves", "Elliott waves"], ["demark", "DeMark"], ["patterns", "Patterns"], ["rsi", "RSI"], ["indicators", "Indicators"], ["signals", "Signals"], ["wave3", "Wave 3 stocks"], ["score", "Call score"]] as const;
export type Tab = (typeof TABS)[number][0];
/** Old links to the Chart tab open the levels. */
export const toTab = (x: string | null): Tab => TABS.find(([id]) => id === x)?.[0] ?? "levels";
