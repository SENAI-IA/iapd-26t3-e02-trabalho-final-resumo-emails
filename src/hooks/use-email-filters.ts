import { useEffect, useMemo, useState } from "react";
import type { DigestEmailItem, DigestResponse } from "@/lib/digest";
import { CATEGORY_LABELS } from "@/lib/email-utils";

export type QuickFilter = "ALL" | "ALTA" | "MEDIA" | "ACTIONS" | "BAIXA";

export type UseEmailFiltersReturn = {
  showLow: boolean;
  setShowLow: (v: boolean | ((prev: boolean) => boolean)) => void;
  quickFilter: QuickFilter;
  setQuickFilter: (f: QuickFilter) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  normalizedQuery: string;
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
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [priPage, setPriPage] = useState(1);
  const [lowPage, setLowPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Expande a seção baixa e reseta páginas ao mudar o filtro
  useEffect(() => {
    if (quickFilter === "BAIXA") setShowLow(true);
    setPriPage(1);
    setLowPage(1);
  }, [quickFilter]);

  // Reseta páginas ao mudar a busca
  useEffect(() => {
    setPriPage(1);
    setLowPage(1);
  }, [searchQuery]);

  // Reseta páginas ao mudar o tamanho da página
  useEffect(() => {
    setPriPage(1);
    setLowPage(1);
  }, [pageSize]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesSearch = useMemo(() => {
    return (email: DigestEmailItem) => {
      if (!normalizedQuery) return true;
      return (
        email.subject.toLowerCase().includes(normalizedQuery) ||
        email.from.toLowerCase().includes(normalizedQuery) ||
        email.summary.toLowerCase().includes(normalizedQuery) ||
        CATEGORY_LABELS[email.category].toLowerCase().includes(normalizedQuery)
      );
    };
  }, [normalizedQuery]);

  const prioritizedEmails = useMemo(() => {
    if (quickFilter === "BAIXA") return [];
    const base =
      data?.emails.filter((e) => e.importance === "ALTA" || e.importance === "MEDIA") ?? [];
    return base.filter((email) => {
      if (!matchesSearch(email)) return false;
      if (quickFilter === "ALTA") return email.importance === "ALTA";
      if (quickFilter === "MEDIA") return email.importance === "MEDIA";
      if (quickFilter === "ACTIONS") {
        return email.actions.length > 0 || email.deadlines.length > 0;
      }
      return true;
    });
  }, [data, matchesSearch, quickFilter]);

  const lowEmails = useMemo(() => {
    const base = data?.emails.filter((e) => e.importance === "BAIXA") ?? [];
    return base.filter(matchesSearch);
  }, [data, matchesSearch]);

  return {
    showLow,
    setShowLow,
    quickFilter,
    setQuickFilter,
    searchQuery,
    setSearchQuery,
    normalizedQuery,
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
