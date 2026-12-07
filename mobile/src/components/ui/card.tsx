import * as React from 'react';
import { View, type ViewProps } from 'react-native';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const cardVariants = cva('rounded-xl', {
  variants: {
    variant: {
      filled: 'bg-surface-container p-4 gap-3',
      outlined: 'border border-border bg-card px-4 py-3 gap-2',
    },
  },
  defaultVariants: {
    variant: 'filled',
  },
});

export type CardProps = ViewProps & VariantProps<typeof cardVariants>;

export function Card({ className, variant, ...props }: CardProps) {
  return <View className={cn(cardVariants({ variant }), className)} {...props} />;
}
