import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-2xs [a]:hover:bg-brand-emphasis",
        brand:
          "bg-brand-subtle text-brand-subtle-foreground border-brand-border/80 [a]:hover:bg-selection",
        secondary:
          "bg-secondary text-secondary-foreground border-border/50 [a]:hover:bg-accent",
        destructive:
          "bg-destructive-subtle text-destructive border-destructive/25 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20",
        success:
          "bg-success-subtle text-success border-success/30 focus-visible:ring-success/20 [a]:hover:bg-success/20",
        warning:
          "bg-warning-subtle text-warning border-warning/30 focus-visible:ring-warning/20 [a]:hover:bg-warning/20",
        info:
          "bg-info-subtle text-info border-info/30 focus-visible:ring-info/20 [a]:hover:bg-info/20",
        outline:
          "border-border bg-card text-foreground [a]:hover:bg-hover-surface [a]:hover:border-brand-border/70",
        ghost:
          "hover:bg-hover-surface hover:text-foreground",
        link: "text-primary underline-offset-4 hover:underline",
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
