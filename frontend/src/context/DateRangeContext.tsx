import React, { createContext, useContext, useMemo, useState } from "react";

export type DateRangePreset = "7d" | "30d" | "90d" | "all";

interface DateRangeContextValue {
  preset: DateRangePreset;
  setPreset: (p: DateRangePreset) => void;
  startDate: string | null;
  endDate: string | null;
  queryString: string;
}

const DateRangeContext = createContext<DateRangeContextValue>({
  preset: "90d",
  setPreset: () => {},
  startDate: null,
  endDate: null,
  queryString: "",
});

function formatIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export const DateRangeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preset, setPreset] = useState<DateRangePreset>("90d");

  const value = useMemo<DateRangeContextValue>(() => {
    const today = new Date();
    const endDate = formatIso(today);
    if (preset === "all") {
      return { preset, setPreset, startDate: null, endDate: null, queryString: "" };
    }
    const days = preset === "7d" ? 7 : preset === "30d" ? 30 : 90;
    const start = new Date(today);
    start.setDate(today.getDate() - (days - 1));
    const startDate = formatIso(start);
    return {
      preset,
      setPreset,
      startDate,
      endDate,
      queryString: `start_date=${startDate}&end_date=${endDate}`,
    };
  }, [preset]);

  return <DateRangeContext.Provider value={value}>{children}</DateRangeContext.Provider>;
};

export const useDateRange = () => useContext(DateRangeContext);
