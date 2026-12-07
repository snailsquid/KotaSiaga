import * as React from 'react';
import { View } from 'react-native';
import * as RadioGroupPrimitive from '@rn-primitives/radio-group';
import { cn } from '@/lib/utils';

export function RadioGroup({ className, ...props }: RadioGroupPrimitive.RootProps) {
  return <RadioGroupPrimitive.Root className={cn('gap-1', className)} {...props} />;
}

export function RadioGroupItem({ className, ...props }: RadioGroupPrimitive.ItemProps) {
  return (
    <RadioGroupPrimitive.Item
      className={cn(
        'h-5 w-5 items-center justify-center rounded-full border-2 border-input',
        props.disabled && 'opacity-50',
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator className="items-center justify-center">
        <View className="h-2.5 w-2.5 rounded-full bg-primary" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  );
}
