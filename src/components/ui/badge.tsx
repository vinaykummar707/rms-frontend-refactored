import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const secondaryBadgeClasses =
  "bg-secondary text-secondary-foreground border-border/60 [a]:hover:bg-accent [a]:hover:text-accent-foreground [a]:hover:border-brand-border/60"

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-2xs [a]:hover:bg-brand-emphasis [a]:hover:text-brand-emphasis-foreground",
        brand:
          "bg-brand-subtle text-brand-subtle-foreground border-brand-border/80 [a]:hover:bg-selection [a]:hover:text-selection-foreground",
        secondary: secondaryBadgeClasses,
        neutral: secondaryBadgeClasses,
        destructive:
          "bg-destructive-subtle text-destructive-subtle-foreground border-destructive/25 [a]:hover:border-destructive/50",
        success:
          "bg-success-subtle text-success-subtle-foreground border-success/30 [a]:hover:border-success/50",
        warning:
          "bg-warning-subtle text-warning-subtle-foreground border-warning/30 [a]:hover:border-warning/50",
        info:
          "bg-info-subtle text-info-subtle-foreground border-info/30 [a]:hover:border-info/50",
        outline: secondaryBadgeClasses,
        ghost:
          "hover:bg-hover-surface hover:text-foreground",
        link: "text-brand-subtle-foreground underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge, badgeVariants }
