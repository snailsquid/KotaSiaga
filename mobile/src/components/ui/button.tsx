import * as React from 'react';
import { ActivityIndicator, Pressable, type PressableProps } from 'react-native';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { TextClassContext } from './text';

export const buttonVariants = cva(
  'flex-row items-center justify-center gap-2 rounded-full active:opacity-80',
  {
    variants: {
      variant: {
        default: 'bg-primary',
        tonal: 'bg-primary-container',
        secondary: 'bg-secondary-container',
        outline: 'border border-input bg-transparent',
        ghost: 'bg-transparent',
        surface: 'bg-surface-high',
        surfaceHighest: 'bg-surface-highest',
        destructive: 'bg-destructive',
      },
      size: {
        default: 'min-h-[40px] px-5 py-2',
        sm: 'min-h-[36px] px-3 py-1.5',
        compact: 'min-h-[36px] px-2.5 py-1.5',
        icon: 'h-10 w-10 p-0',
        iconLg: 'h-12 w-12 p-0',
        fab: 'h-14 w-14 rounded-2xl p-0',
        fabSm: 'h-11 w-11 rounded-xl p-0',
        fabExtended: 'h-14 rounded-2xl px-4',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export const buttonTextVariants = cva('text-sm font-medium leading-5', {
  variants: {
    variant: {
      default: 'text-primary-foreground',
      tonal: 'text-primary-container-foreground',
      secondary: 'text-secondary-container-foreground',
      outline: 'text-primary',
      ghost: 'text-primary',
      surface: 'text-foreground',
      surfaceHighest: 'text-muted-foreground',
      destructive: 'text-destructive-foreground',
    },
    size: {
      default: '',
      sm: 'text-xs',
      compact: '',
      icon: '',
      iconLg: '',
      fab: '',
      fabSm: '',
      fabExtended: 'text-sm font-medium',
    },
  },
  defaultVariants: {
    variant: 'default',
    size: 'default',
  },
});

export type ButtonProps = Omit<PressableProps, 'children'> &
  VariantProps<typeof buttonVariants> & {
    loading?: boolean;
    loadingColor?: string;
    children?: React.ReactNode;
  };

export function Button({
  className,
  variant,
  size,
  loading = false,
  loadingColor,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const isDisabled = disabled || loading;
  const spinnerColor =
    loadingColor ?? (variant === 'outline' || variant === 'ghost' ? '#0061A4' : '#FFFFFF');

  return (
    <TextClassContext.Provider value={buttonTextVariants({ variant, size })}>
      <Pressable
        accessibilityRole="button"
        disabled={isDisabled}
        className={cn(
          buttonVariants({ variant, size }),
          isDisabled && 'opacity-50',
          className,
        )}
        {...props}
      >
        {loading ? <ActivityIndicator size="small" color={spinnerColor} /> : null}
        {children}
      </Pressable>
    </TextClassContext.Provider>
  );
}
