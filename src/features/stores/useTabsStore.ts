import { create } from "zustand";

export const Tab = {
  ROUTE_INFO: "route_info",
  FRONT: "front",
  REAR: "rear",
  SIDE_A: "side",
  SIDE_B: "side_b",
  INTERNAL: "internal",
} as const;

export type TabType = (typeof Tab)[keyof typeof Tab];

export interface TabsStore {
  selectedTab: TabType;
  setSelectedTab: (value: TabType) => void;
}

export const useTabsStore = create<TabsStore>((set) => ({
  selectedTab: Tab.ROUTE_INFO,
  setSelectedTab: (value) => set({ selectedTab: value }),
}));

export default useTabsStore;

