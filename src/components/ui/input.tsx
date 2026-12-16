import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-(--control-height-md) w-full min-w-0 rounded-lg border border-border/60 bg-secondary px-2.5 py-1 text-base text-secondary-foreground shadow-2xs transition-[color,background-color,border-color,box-shadow] duration-150 outline-none file:inline-flex file:h-(--control-height-xs) file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-secondary-foreground placeholder:text-secondary-foreground/65 hover:border-brand-border/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/35 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Input }
