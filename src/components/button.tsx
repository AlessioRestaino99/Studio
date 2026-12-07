import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';

// Componente shadcn/ui adattato alle varianti e ai colori di Studio.
const buttonVariants = cva('button', {
  variants: { variant: { primary: 'primary', secondary: 'secondary', danger: 'danger', ghost: 'ghost' } },
  defaultVariants: { variant: 'secondary' },
});

export function Button({ className, variant, type = 'button', ...props }: ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return <button data-slot="button" type={type} className={buttonVariants({ variant, className })} {...props} />;
}
