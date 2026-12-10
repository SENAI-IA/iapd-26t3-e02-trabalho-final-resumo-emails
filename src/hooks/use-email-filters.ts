"use client";

import { useCallback, useMemo, useState } from "react";
import type { DigestEmailItem, DigestResponse } from "@/lib/digest";
import { CATEGORY_LABELS, parseSender } from "@/lib/email-utils";
import type { Category } from "@/lib/rules";

export type QuickFilter = "ALL" | "ALTA" | "MEDIA" | "ACTIONS" | "BAIXA";
export type CategoryFilter = "ALL" | Category;

export type SenderOption = {
  key: string;
  label: string;
  count: number;
};

export type UseEmailFiltersReturn = {
  showLow: boolean;
  setShowLow: (v: boolean | ((prev: boolean) => boolean)) => void;
  quickFilter: QuickFilter;
  setQuickFilter: (f: QuickFilter) => void;
  categoryFilter: CategoryFilter;
  setCategoryFilter: (c: CategoryFilter) => void;
  senderFilter: string;
  setSenderFilter: (s: string) => void;
  senderOptions: SenderOption[];
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  normalizedQuery: string;
  hasActiveFilters: boolean;
  clearAllFilters: () => void;
  priPage: number;
  setPriPage: (p: number | ((prev: number) => number)) => void;
  lowPage: number;
  setLowPage: (p: number | ((prev: number) => number)) => void;
  pageSize: number;
  setPageSize: (s: number) => void;
  prioritizedEmails: DigestEmailItem[];
  lowEmails: DigestEmailItem[];
};

export function useEmailFilters(data: DigestResponse | null): UseEmailFiltersReturn {
  const [showLow, setShowLow] = useState(false);
  const [quickFilter, setQuickFilterState] = useState<QuickFilter>("ALL");
  const [categoryFilter, setCategoryFilterState] = useState<CategoryFilter>("ALL");
  const [senderFilter, setSenderFilterState] = useState<string>("ALL");
  const [searchQuery, setSearchQueryState] = useState("");
  const [priPage, setPriPage] = useState(1);
  const [lowPage, setLowPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(10);

  const resetPages = useCallback(() => {
    setPriPage(1);
    setLowPage(1);
  }, []);

  const setQuickFilter = useCallback(
    (f: QuickFilter) => {
      setQuickFilterState(f);
      if (f === "BAIXA") setShowLow(true);
      resetPages();
    },
    [resetPages],
  );

  const setCategoryFilter = useCallback(
    (c: CategoryFilter) => {
      setCategoryFilterState(c);
      resetPages();
    },
    [resetPages],
  );

  const setSenderFilter = useCallback(
    (s: string) => {
      setSenderFilterState(s);
      resetPages();
    },
    [resetPages],
  );

  const setSearchQuery = useCallback(
    (q: string) => {
      setSearchQueryState(q);
      resetPages();
    },
    [resetPages],
  );

  const setPageSize = useCallback(
    (s: number) => {
      setPageSizeState(s);
      resetPages();
    },
    [resetPages],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const senderOptions = useMemo<SenderOption[]>(() => {
    const map = new Map<string, SenderOption>();
    for (const email of data?.emails ?? []) {
      const parsed = parseSender(email.from);
      const key = (parsed.email || parsed.name).toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, {
          key,
          label:
            parsed.email && parsed.name !== parsed.email
              ? `${parsed.name} (${parsed.email})`
              : parsed.name,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [data]);

  const effectiveSenderFilter =
    senderFilter === "ALL" || senderOptions.some((s) => s.key === senderFilter)
      ? senderFilter
      : "ALL";

  const matchesCommonFilters = useMemo(() => {
    return (email: DigestEmailItem) => {
      if (categoryFilter !== "ALL" && email.category !== categoryFilter) {
        return false;
      }
      if (effectiveSenderFilter !== "ALL") {
        const parsed = parseSender(email.from);
        const key = (parsed.email || parsed.name).toLowerCase();
        if (key !== effectiveSenderFilter) return false;
      }
      if (!normalizedQuery) return true;
      return (
        email.subject.toLowerCase().includes(normalizedQuery) ||
        email.from.toLowerCase().includes(normalizedQuery) ||
        email.summary.toLowerCase().includes(normalizedQuery) ||
        email.reason.toLowerCase().includes(normalizedQuery) ||
        email.actions.some((a) => a.toLowerCase().includes(normalizedQuery)) ||
        CATEGORY_LABELS[email.category].toLowerCase().includes(normalizedQuery)
      );
    };
  }, [categoryFilter, effectiveSenderFilter, normalizedQuery]);

  const prioritizedEmails = useMemo(() => {
    if (quickFilter === "BAIXA") return [];
    const base =
      data?.emails.filter((e) => e.importance === "ALTA" || e.importance === "MEDIA") ?? [];
    return base.filter((email) => {
      if (!matchesCommonFilters(email)) return false;
      if (quickFilter === "ALTA") return email.importance === "ALTA";
      if (quickFilter === "MEDIA") return email.importance === "MEDIA";
      if (quickFilter === "ACTIONS") {
        return email.actions.length > 0 || email.deadlines.length > 0;
      }
      return true;
    });
  }, [data, matchesCommonFilters, quickFilter]);

  const lowEmails = useMemo(() => {
    const base = data?.emails.filter((e) => e.importance === "BAIXA") ?? [];
    return base.filter((email) => {
      if (!matchesCommonFilters(email)) return false;
      if (quickFilter === "ACTIONS") {
        return email.actions.length > 0 || email.deadlines.length > 0;
      }
      if (quickFilter === "ALTA" || quickFilter === "MEDIA") return false;
      return true;
    });
  }, [data, matchesCommonFilters, quickFilter]);

  const hasActiveFilters =
    quickFilter !== "ALL" ||
    categoryFilter !== "ALL" ||
    effectiveSenderFilter !== "ALL" ||
    Boolean(normalizedQuery);

  const clearAllFilters = useCallback(() => {
    setQuickFilterState("ALL");
    setCategoryFilterState("ALL");
    setSenderFilterState("ALL");
    setSearchQueryState("");
    resetPages();
  }, [resetPages]);

  return {
    showLow,
    setShowLow,
    quickFilter,
    setQuickFilter,
    categoryFilter,
    setCategoryFilter,
    senderFilter: effectiveSenderFilter,
    setSenderFilter,
    senderOptions,
    searchQuery,
    setSearchQuery,
    normalizedQuery,
    hasActiveFilters,
    clearAllFilters,
    priPage,
    setPriPage,
    lowPage,
    setLowPage,
    pageSize,
    setPageSize,
    prioritizedEmails,
    lowEmails,
  };
}
