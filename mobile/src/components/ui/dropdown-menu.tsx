import * as React from 'react';
import { StyleSheet } from 'react-native';
import * as DropdownMenuPrimitive from '@rn-primitives/dropdown-menu';
import { cn } from '@/lib/utils';
import { TextClassContext } from './text';

export const DropdownMenu = DropdownMenuPrimitive.Root;
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;

export function DropdownMenuContent({
  className,
  portalHost,
  ...props
}: DropdownMenuPrimitive.ContentProps & { portalHost?: string }) {
  return (
    <DropdownMenuPrimitive.Portal hostName={portalHost}>
      <DropdownMenuPrimitive.Overlay style={StyleSheet.absoluteFill}>
        <DropdownMenuPrimitive.Content
          className={cn(
            'z-50 min-w-[144px] overflow-hidden rounded-xl border border-border bg-surface-container py-1 shadow-md',
            className,
          )}
          {...props}
        />
      </DropdownMenuPrimitive.Overlay>
    </DropdownMenuPrimitive.Portal>
  );
}

export function DropdownMenuItem({ className, ...props }: DropdownMenuPrimitive.ItemProps) {
  return (
    <TextClassContext.Provider value="text-sm text-foreground">
      <DropdownMenuPrimitive.Item
        className={cn(
          'flex-row items-center gap-3 px-4 py-3 active:bg-surface-highest',
          props.disabled && 'opacity-50',
          className,
        )}
        {...props}
      />
    </TextClassContext.Provider>
  );
}
