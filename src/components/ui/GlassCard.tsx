import { motion, type HTMLMotionProps } from 'framer-motion';
import type { ReactNode } from 'react';

interface GlassCardProps extends HTMLMotionProps<'div'> {
  children: ReactNode;
  className?: string;
  hoverEffect?: boolean;
  glow?: 'emerald' | 'teal' | 'blue' | 'none';
}

const glowStyles: Record<NonNullable<GlassCardProps['glow']>, string> = {
  emerald:
    'hover:border-[#00E6A0]/45 hover:shadow-[0_0_30px_-8px_rgba(0,230,160,0.38)]',
  teal: 'hover:border-[#00FFC3]/40 hover:shadow-[0_0_30px_-8px_rgba(0,255,195,0.32)]',
  blue: 'hover:border-cyan-400/40 hover:shadow-[0_0_30px_-8px_rgba(56,189,248,0.32)]',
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
      className={`relative rounded-2xl border border-slate-200/85 bg-white/85 backdrop-blur-xl shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:border-[#00E6A0]/20 dark:bg-[#071526]/85 dark:shadow-[0_10px_36px_rgba(0,0,0,0.48)] transition-colors duration-300 ${
        hoverEffect ? glowStyles[glow] : ''
      } ${className}`}
      {...motionProps}
    >
      {children}
    </motion.div>
  );
}

