import { Toggle as TogglePrimitive } from "@base-ui/react/toggle"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const secondaryToggleClasses =
  "border border-border/60 bg-secondary text-secondary-foreground/85 shadow-2xs hover:bg-accent hover:text-accent-foreground hover:border-brand-border/60 data-[pressed]:bg-primary data-[pressed]:border-primary data-[pressed]:text-primary-foreground data-[pressed]:font-semibold data-[pressed]:shadow-xs data-[pressed]:hover:bg-primary/90 data-[pressed]:hover:text-primary-foreground data-[pressed]:hover:border-primary data-[state=on]:bg-primary data-[state=on]:border-primary data-[state=on]:text-primary-foreground data-[state=on]:font-semibold data-[state=on]:hover:bg-primary/90 data-[state=on]:hover:text-primary-foreground aria-pressed:bg-primary aria-pressed:border-primary aria-pressed:text-primary-foreground aria-pressed:font-semibold aria-pressed:shadow-xs aria-pressed:hover:bg-primary/90 aria-pressed:hover:text-primary-foreground"

const toggleVariants = cva(
  "group/toggle inline-flex items-center justify-center gap-1 rounded-lg text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow] duration-150 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: secondaryToggleClasses,
        secondary: secondaryToggleClasses,
        neutral: secondaryToggleClasses,
        outline: secondaryToggleClasses,
      },
      size: {
        default:
          "h-(--control-height-md) min-w-(--control-height-md) px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        sm: "h-(--control-height-sm) min-w-(--control-height-sm) rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-(--control-height-lg) min-w-(--control-height-lg) px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Toggle({
  className,
  variant = "default",
  size = "default",
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Toggle, toggleVariants }
