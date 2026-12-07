import * as React from 'react';
import * as CheckboxPrimitive from '@rn-primitives/checkbox';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { cn } from '@/lib/utils';

export function Checkbox({ className, ...props }: CheckboxPrimitive.RootProps) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        'h-5 w-5 shrink-0 items-center justify-center rounded border-2 border-input',
        props.checked && 'border-primary bg-primary',
        props.disabled && 'opacity-50',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="h-full w-full items-center justify-center">
        <MaterialCommunityIcons name="check" size={14} color="#FFFFFF" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
