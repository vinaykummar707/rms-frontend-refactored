import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { InputGroupAddon } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import {
  createAddressSearchSession,
  isAddressSearchConfigured,
  resolveAddress,
  searchAddresses,
  type AddressSuggestion,
} from "@/features/stops/services/addressSearchService";
import type { AddressSearchResult } from "@/features/stops/utils/coordinates";
import { AlertCircle, MapPin, Search } from "lucide-react";

interface SearchResponse {
  query: string;
  matches: AddressSuggestion[];
  error?: string;
}

interface StopAddressSearchProps {
  onSelectResult: (result: AddressSearchResult) => void;
  disabled?: boolean;
}

export function StopAddressSearch({ onSelectResult, disabled }: StopAddressSearchProps) {
  const configured = isAddressSearchConfigured();
  const [input, setInput] = useState("");
  const [selection, setSelection] = useState<AddressSuggestion | null>(null);
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const searchFieldRef = useComboboxAnchor();
  const cache = useRef(new Map<string, AddressSuggestion[]>());
  const sessionToken = useRef<string | null>(null);
  const query = input.trim().replace(/\s+/g, " ").toLowerCase();
  const shouldSearch = configured && !disabled && query.length >= 3 && input !== selection?.label;

  useEffect(() => {
    if (!shouldSearch) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const cached = cache.current.get(query);
      try {
        sessionToken.current ??= createAddressSearchSession();
        const matches = cached ?? await searchAddresses(query, sessionToken.current, controller.signal);
        if (controller.signal.aborted) return;
        cache.current.set(query, matches);
        setResponse({ query, matches });
      } catch (error) {
        if (controller.signal.aborted) return;
        setResponse({
          query,
          matches: [],
          error: error instanceof Error ? error.message : "Unable to search addresses.",
        });
      }
    }, 500);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, shouldSearch]);

  if (!configured) {
    return (
      <Alert role="status">
        <AlertCircle />
        <AlertDescription>
          Address search is unavailable. Pan the map or use your current location.
        </AlertDescription>
      </Alert>
    );
  }

  const current = shouldSearch && response?.query === query ? response : null;
  const searching = shouldSearch && !current;

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Combobox
        items={current?.matches ?? []}
        value={selection}
        inputValue={input}
        disabled={disabled}
        filter={null}
        open={showSuggestions && Boolean(current?.matches.length)}
        onOpenChange={setShowSuggestions}
        itemToStringLabel={(item: AddressSuggestion) => item.label}
        isItemEqualToValue={(item, value) => item.id === value.id}
        onInputValueChange={(value, { reason }) => {
          // The combobox resets its filter when the popup closes during a search refresh.
          if (reason !== "input-change" && reason !== "clear-press") return;
          setInput(value);
          setShowSuggestions(true);
          setResolveError(null);
          const nextQuery = value.trim().replace(/\s+/g, " ").toLowerCase();
          if (nextQuery !== query) setResponse(null);
          if (value !== selection?.label) setSelection(null);
        }}
        onValueChange={(item) => {
          setSelection(item);
          if (!item) return;
          setShowSuggestions(false);
          setInput(item.label);
          setResponse(null);
          setResolveError(null);
          const token = sessionToken.current ?? createAddressSearchSession();
          // Closing the session: the next search starts a new billing session.
          sessionToken.current = null;
          cache.current.clear();
          resolveAddress(item, token)
            .then(onSelectResult)
            .catch((error: unknown) => {
              setResolveError(error instanceof Error ? error.message : "Unable to load that address.");
            });
        }}
      >
        <div ref={searchFieldRef}>
          <ComboboxInput
            aria-label="Search stop address"
            autoComplete="off"
            onFocus={() => setShowSuggestions(true)}
            placeholder="Search address, landmark, or PIN code"
            showTrigger={false}
            showClear={Boolean(selection)}
          >
            <InputGroupAddon>
              <Search aria-hidden="true" />
            </InputGroupAddon>
          </ComboboxInput>
        </div>
        <ComboboxContent anchor={searchFieldRef}>
          <ComboboxList>
            {(item: AddressSuggestion) => (
              <ComboboxItem key={item.id} value={item}>
                <MapPin aria-hidden="true" />
                {item.label}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {current?.error || resolveError ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle />
          <AlertDescription>{resolveError ?? current?.error}</AlertDescription>
        </Alert>
      ) : (
        <div role="status" className="flex min-h-4 items-center gap-1.5 text-xs text-muted-foreground">
          {searching && <><Spinner /> Searching…</>}
          {current?.matches.length === 0 && "No matching locations. Pan the map to place the pin."}
          {input.trim().length > 0 && query.length < 3 && "Enter at least 3 characters."}
        </div>
      )}
    </div>
  );
}
