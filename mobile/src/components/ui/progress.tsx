import * as React from 'react';
import { View } from 'react-native';
import * as ProgressPrimitive from '@rn-primitives/progress';
import { cn } from '@/lib/utils';

export function Progress({
  className,
  indicatorClassName,
  value,
  ...props
}: ProgressPrimitive.RootProps & { indicatorClassName?: string }) {
  const clamped = Math.max(0, Math.min(100, value ?? 0));
  return (
    <ProgressPrimitive.Root
      value={clamped}
      className={cn('relative h-1 w-full overflow-hidden rounded-full bg-secondary-container', className)}
      {...props}
    >
      <ProgressPrimitive.Indicator asChild>
        <View
          className={cn('h-full rounded-full bg-primary', indicatorClassName)}
          style={{ width: `${clamped}%` }}
        />
      </ProgressPrimitive.Indicator>
    </ProgressPrimitive.Root>
  );
}
