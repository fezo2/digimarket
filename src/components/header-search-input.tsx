"use client";

import { usePathname, useSearchParams } from "next/navigation";

// The header's search box. On the search page it holds the current query
// (and keeps the category filter), so that page needs no second search bar.
export function HeaderSearchInput({ label, placeholder }: { label: string; placeholder: string }) {
  const path = usePathname();
  const params = useSearchParams();
  const onSearch = path === "/search";
  const q = onSearch ? (params.get("q") ?? "") : "";
  const cat = onSearch ? params.get("cat") : null;
  return (
    <>
      <input
        key={q}
        name="q"
        type="search"
        defaultValue={q}
        aria-label={label}
        placeholder={placeholder}
        autoFocus={onSearch && !q && !cat && !params.get("sort")}
        className="min-w-0 flex-1 bg-transparent px-3 text-sm text-white outline-none placeholder:text-white/60"
      />
      {cat && <input type="hidden" name="cat" value={cat} />}
    </>
  );
}
