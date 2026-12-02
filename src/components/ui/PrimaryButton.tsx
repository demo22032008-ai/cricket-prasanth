import { motion, type HTMLMotionProps } from 'framer-motion';
import type { ReactNode } from 'react';
import { LoadingSpinner } from './LoadingSpinner';

interface PrimaryButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const variantClasses: Record<NonNullable<PrimaryButtonProps['variant']>, string> = {
  primary:
    'bg-gradient-to-r from-emerald-500 via-teal-500 to-blue-500 text-slate-950 font-semibold shadow-[0_0_24px_-4px_rgba(16,185,129,0.55)] hover:shadow-[0_0_32px_-2px_rgba(20,184,166,0.7)] border border-emerald-300/30',
  secondary:
    'bg-white/5 hover:bg-white/10 text-slate-100 font-medium border border-white/15 backdrop-blur-md',
  ghost:
    'bg-transparent hover:bg-white/5 text-slate-300 hover:text-white font-medium border border-transparent',
  danger:
    'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-medium border border-rose-400/30',
};

const sizeClasses: Record<NonNullable<PrimaryButtonProps['size']>, string> = {
  sm: 'px-3.5 py-2 text-xs rounded-xl',
  md: 'px-5 py-2.5 text-sm rounded-xl',
  lg: 'px-6 py-3.5 text-base rounded-2xl',
};

/**
 * Primary action button with emerald-teal-blue gradient,
 * Framer Motion press feedback, and built-in loading state.
 */
export function PrimaryButton({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  leftIcon,
  rightIcon,
  disabled,
  className = '',
  ...props
}: PrimaryButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <motion.button
      whileHover={isDisabled ? undefined : { scale: 1.015 }}
      whileTap={isDisabled ? undefined : { scale: 0.985 }}
      transition={{ duration: 0.15 }}
      disabled={isDisabled}
      className={`inline-flex items-center justify-center gap-2 cursor-pointer transition-all duration-200 disabled:opacity-55 disabled:cursor-not-allowed ${
        variantClasses[variant]
      } ${sizeClasses[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {loading ? (
        <LoadingSpinner size="sm" />
      ) : (
        leftIcon && <span className="shrink-0">{leftIcon}</span>
      )}
      <span>{children}</span>
      {!loading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
    </motion.button>
  );
}

