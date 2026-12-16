import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const secondaryButtonClasses =
  "bg-secondary text-secondary-foreground border-border/60 shadow-2xs hover:bg-accent hover:text-accent-foreground hover:border-brand-border/60 aria-expanded:bg-accent aria-expanded:text-accent-foreground"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-150 outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground shadow-xs hover:bg-brand-emphasis hover:text-brand-emphasis-foreground",
        secondary: secondaryButtonClasses,
        neutral: secondaryButtonClasses,
        outline: secondaryButtonClasses,
        destructive:
          "bg-destructive-subtle text-destructive-subtle-foreground border-destructive/25 shadow-2xs hover:bg-destructive hover:text-destructive-foreground hover:border-destructive focus-visible:border-ring focus-visible:ring-ring/40",
      },
      size: {
        default:
          "h-(--control-height-md) gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-(--control-height-xs) gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-(--control-height-sm) gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-(--control-height-lg) gap-1.5 px-3 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xl: "h-(--control-height-xl) gap-2 px-4 text-sm has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        icon: "size-(--control-height-md)",
        "icon-xs":
          "size-(--control-height-xs) rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-(--control-height-sm) rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-(--control-height-lg)",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "primary",
  size = "default",
  nativeButton,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant}
      nativeButton={nativeButton ?? (props.render ? false : true)}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

type IconButtonSize = "icon" | "icon-xs" | "icon-sm" | "icon-lg"

function IconButton({
  className,
  variant = "neutral",
  size = "icon",
  ...props
}: Omit<ButtonPrimitive.Props & VariantProps<typeof buttonVariants>, "size"> & {
  size?: IconButtonSize
}) {
  return (
    <Button
      data-slot="icon-button"
      variant={variant}
      size={size}
      className={className}
      {...props}
    />
  )
}

export { Button, IconButton, buttonVariants }
