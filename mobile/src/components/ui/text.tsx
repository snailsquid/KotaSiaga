import * as React from 'react';
import { Text as RNText, type TextProps as RNTextProps } from 'react-native';
import * as Slot from '@rn-primitives/slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const TextClassContext = React.createContext<string | undefined>(undefined);

export const textVariants = cva('text-foreground', {
  variants: {
    variant: {
      default: 'text-sm leading-5',
      titleLarge: 'text-[22px] leading-7 font-normal',
      titleMedium: 'text-base leading-6 font-medium',
      titleSmall: 'text-sm leading-5 font-medium',
      bodyLarge: 'text-base leading-6',
      bodyMedium: 'text-sm leading-5',
      bodySmall: 'text-xs leading-4',
      labelLarge: 'text-sm leading-5 font-medium',
      labelMedium: 'text-xs leading-4 font-medium',
      labelSmall: 'text-[11px] leading-4 font-medium',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
});

export type TextProps = RNTextProps &
  VariantProps<typeof textVariants> & {
    asChild?: boolean;
  };

export function Text({ className, variant, asChild = false, ...props }: TextProps) {
  const textClass = React.useContext(TextClassContext);
  const Component = asChild ? Slot.Text : RNText;
  return <Component className={cn(textVariants({ variant }), textClass, className)} {...props} />;
}
