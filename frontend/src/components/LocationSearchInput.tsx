import { useEffect, useRef, useState } from "react";
import { PRESET_STOPS, type MapLocation } from "./CampusMap";

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

interface LocationSearchInputProps {
  value: MapLocation;
  onChange: (loc: MapLocation) => void;
  placeholder?: string;
  ariaLabel: string;
  compact?: boolean;
}

export default function LocationSearchInput({
  value,
  onChange,
  placeholder = "Type a place or address...",
  ariaLabel,
  compact = false,
}: LocationSearchInputProps) {
  const [query, setQuery] = useState(value.name);
  const [open, setOpen] = useState(false);
  const [remoteResults, setRemoteResults] = useState<MapLocation[]>([]);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(value.name);
  }, [value.name]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery(value.name);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [value.name]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2 || trimmed === value.name) {
      setRemoteResults([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(
          trimmed
        )}`;
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!res.ok) throw new Error("Search failed");
        const data = (await res.json()) as NominatimResult[];
        const mapped: MapLocation[] = data.map((item) => {
          const parts = item.display_name.split(",").map((s) => s.trim());
          return {
            name: parts[0] || trimmed,
            subtitle: parts.slice(1, 3).join(", ") || "OpenStreetMap result",
            lat: parseFloat(item.lat),
            lng: parseFloat(item.lon),
          };
        });
        setRemoteResults(mapped);
      } catch {
        setRemoteResults([]);
      } finally {
        setLoading(false);
      }
    }, 350);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, open, value.name]);

  const normalizedQuery = query.trim().toLowerCase();
  const presetMatches = PRESET_STOPS.filter(
    (s) =>
      !normalizedQuery ||
      normalizedQuery === value.name.toLowerCase() ||
      s.name.toLowerCase().includes(normalizedQuery) ||
      s.subtitle.toLowerCase().includes(normalizedQuery)
  );

  const handleSelect = (loc: MapLocation) => {
    onChange(loc);
    setQuery(loc.name);
    setOpen(false);
  };

  return (
    <div className={`cx-search-wrap ${compact ? "compact" : ""}`} ref={wrapRef}>
      <input
        type="text"
        aria-label={ariaLabel}
        className={`cx-search-input ${compact ? "compact" : ""}`}
        value={query}
        placeholder={placeholder}
        onFocus={(e) => {
          setOpen(true);
          e.target.select();
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            setQuery(value.name);
          } else if (e.key === "Enter") {
            e.preventDefault();
            const first = remoteResults[0] || presetMatches[0];
            if (first) handleSelect(first);
          }
        }}
      />

      {open && (
        <div className="cx-search-dropdown" role="listbox" aria-label={`${ariaLabel} suggestions`}>
          {loading && (
            <div className="cx-search-status">Searching OpenStreetMap...</div>
          )}

          {remoteResults.length > 0 && (
            <div className="cx-search-group">
              <span className="cx-search-group-label">SEARCH RESULTS</span>
              {remoteResults.map((loc, idx) => (
                <button
                  type="button"
                  key={`${loc.name}-${loc.lat}-${idx}`}
                  className="cx-search-option"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect(loc)}
                >
                  <strong>{loc.name}</strong>
                  <small>{loc.subtitle}</small>
                </button>
              ))}
            </div>
          )}

          {presetMatches.length > 0 && (
            <div className="cx-search-group">
              <span className="cx-search-group-label">CAMPUS &amp; CORRIDOR STOPS</span>
              {presetMatches.map((loc) => (
                <button
                  type="button"
                  key={loc.name}
                  className="cx-search-option"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect(loc)}
                >
                  <strong>{loc.name}</strong>
                  <small>{loc.subtitle}</small>
                </button>
              ))}
            </div>
          )}

          {!loading && remoteResults.length === 0 && presetMatches.length === 0 && (
            <div className="cx-search-status">
              No matching places found. Try another city, street, or campus stop.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
