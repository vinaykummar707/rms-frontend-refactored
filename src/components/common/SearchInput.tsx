import type { ComponentProps } from "react";
import { Search, X } from "lucide-react";
import { cn } from "cn";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

interface SearchInputProps
  extends Omit<ComponentProps<typeof InputGroupInput>, "value" | "onChange"> {
  value: string;
  onChange: (value: string) => void;
  containerClassName?: string;
}

/**
 * Standardized search field using shadcn InputGroup with leading search icon and optional clear button.
 */
export function SearchInput({
  value,
  onChange,
  containerClassName,
  className,
  placeholder = "Search...",
  disabled,
  ...props
}: SearchInputProps) {
  return (
    <InputGroup className={cn("w-full", containerClassName)}>
      <InputGroupAddon align="inline-start">
        <Search className="size-4 text-muted-foreground" aria-hidden="true" />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className={cn("[&::-webkit-search-cancel-button]:hidden", className)}
        {...props}
      />
      {value && !disabled && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            variant="neutral"
            onClick={() => onChange("")}
            aria-label="Clear search"
          >
            <X className="size-3.5" />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}
