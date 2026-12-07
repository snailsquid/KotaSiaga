import * as React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import * as DialogPrimitive from '@rn-primitives/dialog';
import { cn } from '@/lib/utils';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogPortal = DialogPrimitive.Portal;
export const DialogClose = DialogPrimitive.Close;

export function DialogOverlay({ className, children, ...props }: DialogPrimitive.OverlayProps) {
  return (
    <DialogPrimitive.Overlay
      style={StyleSheet.absoluteFill}
      className={cn('z-50 flex items-center justify-center bg-black/40 p-6', className)}
      {...props}
    >
      {children}
    </DialogPrimitive.Overlay>
  );
}

export function DialogContent({
  className,
  portalHost,
  children,
  ...props
}: DialogPrimitive.ContentProps & { portalHost?: string }) {
  return (
    <DialogPortal hostName={portalHost}>
      <DialogOverlay>
        <DialogPrimitive.Content
          className={cn(
            'w-full max-w-sm gap-4 rounded-3xl bg-surface-high p-6 shadow-lg',
            className,
          )}
          {...props}
        >
          {children}
        </DialogPrimitive.Content>
      </DialogOverlay>
    </DialogPortal>
  );
}

export function DialogHeader({ className, ...props }: ViewProps) {
  return <View className={cn('flex flex-col gap-1.5', className)} {...props} />;
}

export function DialogFooter({ className, ...props }: ViewProps) {
  return <View className={cn('flex-row justify-end gap-2', className)} {...props} />;
}

export function DialogTitle({ className, ...props }: DialogPrimitive.TitleProps) {
  return (
    <DialogPrimitive.Title
      className={cn('text-xl font-medium leading-7 text-foreground', className)}
      {...props}
    />
  );
}

export function DialogDescription({ className, ...props }: DialogPrimitive.DescriptionProps) {
  return (
    <DialogPrimitive.Description
      className={cn('text-sm leading-5 text-muted-foreground', className)}
      {...props}
    />
  );
}
