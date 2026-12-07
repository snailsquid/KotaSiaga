import * as React from 'react';
import { View, type ViewProps } from 'react-native';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { TextClassContext } from './text';

export const alertVariants = cva('rounded-xl p-4 gap-3', {
  variants: {
    variant: {
      default: 'bg-surface-container',
      destructive: 'bg-destructive-container',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
});

export type AlertProps = ViewProps & VariantProps<typeof alertVariants>;

export function Alert({ className, variant, ...props }: AlertProps) {
  return (
    <TextClassContext.Provider
      value={variant === 'destructive' ? 'text-destructive-container-foreground' : 'text-foreground'}
    >
      <View
        accessibilityRole="alert"
        className={cn(alertVariants({ variant }), className)}
        {...props}
      />
    </TextClassContext.Provider>
  );
}
