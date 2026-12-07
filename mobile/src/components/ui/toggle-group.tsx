import * as React from 'react';
import * as ToggleGroupPrimitive from '@rn-primitives/toggle-group';
import { cn } from '@/lib/utils';
import { TextClassContext } from './text';

const ToggleGroupContext = React.createContext<{ value?: string | string[] }>({});

export function ToggleGroup({ className, children, ...props }: ToggleGroupPrimitive.RootProps) {
  return (
    <ToggleGroupPrimitive.Root
      className={cn('flex-row overflow-hidden rounded-full border border-input', className)}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ value: props.value }}>
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  );
}

export function ToggleGroupItem({
  className,
  children,
  value,
  ...props
}: ToggleGroupPrimitive.ItemProps) {
  const ctx = React.useContext(ToggleGroupContext);
  const selected = Array.isArray(ctx.value) ? ctx.value.includes(value) : ctx.value === value;
  return (
    <TextClassContext.Provider
      value={cn(
        'text-sm font-medium',
        selected ? 'text-secondary-container-foreground' : 'text-foreground',
      )}
    >
      <ToggleGroupPrimitive.Item
        value={value}
        className={cn(
          'min-h-[40px] flex-1 flex-row items-center justify-center gap-1.5 px-3 py-2 active:opacity-80',
          selected ? 'bg-secondary-container' : 'bg-transparent',
          className,
        )}
        {...props}
      >
        {children}
      </ToggleGroupPrimitive.Item>
    </TextClassContext.Provider>
  );
}
