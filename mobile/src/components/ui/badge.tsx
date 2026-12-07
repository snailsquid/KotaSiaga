import * as React from 'react';
import { View, type ViewProps } from 'react-native';
import * as Slot from '@rn-primitives/slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { TextClassContext } from './text';

export const badgeVariants = cva(
  'flex-row items-center justify-center rounded-lg px-2.5 py-1 gap-1.5',
  {
    variants: {
      variant: {
        default: 'bg-primary',
        secondary: 'bg-secondary-container',
        outline: 'border border-border bg-transparent',
        surface: 'bg-surface-low',
        inverse: 'bg-inverse-surface',
        destructive: 'bg-destructive',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export const badgeTextVariants = cva('text-xs font-medium leading-4', {
  variants: {
    variant: {
      default: 'text-primary-foreground',
      secondary: 'text-secondary-container-foreground',
      outline: 'text-foreground',
      surface: 'text-foreground',
      inverse: 'text-inverse-foreground',
      destructive: 'text-destructive-foreground',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
});

export type BadgeProps = ViewProps &
  VariantProps<typeof badgeVariants> & {
    asChild?: boolean;
  };

export function Badge({ className, variant, asChild, ...props }: BadgeProps) {
  const Component = asChild ? Slot.View : View;
  return (
    <TextClassContext.Provider value={badgeTextVariants({ variant })}>
      <Component className={cn(badgeVariants({ variant }), className)} {...props} />
    </TextClassContext.Provider>
  );
}
