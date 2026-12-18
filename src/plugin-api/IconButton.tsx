import type { ComponentPropsWithRef, ReactNode } from 'react';

export type ShortVisibleLabel = string;
export type TooltipWithDetailsAndShortcut = string;

type ButtonPropsExceptNameTooltipAndClass = Omit<ComponentPropsWithRef<'button'>, 'title' | 'aria-label' | 'children' | 'className'>;

export function IconButton({
  label,
  title = label,
  type = 'button',
  extraClassName,
  children,
  ...button
}: ButtonPropsExceptNameTooltipAndClass & {
  label: ShortVisibleLabel;
  title?: TooltipWithDetailsAndShortcut;
  extraClassName?: string;
  children: ReactNode;
}) {
  return (
    <button {...button} type={type} className={extraClassName ? `icon-button ${extraClassName}` : 'icon-button'} title={title}>
      {children}
      <span className="icon-button-label">{label}</span>
    </button>
  );
}
