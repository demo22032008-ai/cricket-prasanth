import { motion, type HTMLMotionProps } from 'framer-motion';
import type { ReactNode } from 'react';

interface GlassCardProps extends HTMLMotionProps<'div'> {
  children: ReactNode;
  className?: string;
  hoverEffect?: boolean;
  glow?: 'emerald' | 'teal' | 'blue' | 'none';
}

const glowStyles: Record<NonNullable<GlassCardProps['glow']>, string> = {
  emerald: 'hover:border-emerald-400/35 hover:shadow-[0_0_30px_-8px_rgba(16,185,129,0.35)]',
  teal: 'hover:border-teal-400/35 hover:shadow-[0_0_30px_-8px_rgba(20,184,166,0.35)]',
  blue: 'hover:border-blue-400/35 hover:shadow-[0_0_30px_-8px_rgba(59,130,246,0.35)]',
  none: '',
};

/**
 * Reusable dark glassmorphism card with subtle backdrop blur,
 * border highlight, and optional hover elevation.
 */
export function GlassCard({
  children,
  className = '',
  hoverEffect = false,
  glow = 'emerald',
  ...motionProps
}: GlassCardProps) {
  return (
    <motion.div
      whileHover={hoverEffect ? { y: -3 } : undefined}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className={`relative rounded-2xl border border-slate-200/80 bg-white/85 backdrop-blur-xl shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-slate-900/55 dark:shadow-[0_8px_32px_rgba(0,0,0,0.38)] transition-colors duration-300 ${
        hoverEffect ? glowStyles[glow] : ''
      } ${className}`}
      {...motionProps}
    >
      {children}
    </motion.div>
  );
}

