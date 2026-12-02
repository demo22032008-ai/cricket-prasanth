import type { HTMLAttributes } from 'react';

interface UserAvatarProps extends HTMLAttributes<HTMLDivElement> {
  name?: string | null;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
}

const sizeClasses: Record<NonNullable<UserAvatarProps['size']>, string> = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-20 w-20 text-2xl',
};

function getInitials(name?: string | null): string {
  if (!name) return 'CP';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function UserAvatar({
  name,
  src,
  size = 'md',
  online = false,
  className = '',
  ...props
}: UserAvatarProps) {
  return (
    <div className={`relative inline-flex shrink-0 ${className}`} {...props}>
      {src ? (
        <img
          src={src}
          alt={name ?? 'User avatar'}
          referrerPolicy="no-referrer"
          className={`${sizeClasses[size]} rounded-full object-cover ring-2 ring-emerald-400/35`}
        />
      ) : (
        <div
          className={`${sizeClasses[size]} flex items-center justify-center rounded-full bg-gradient-to-br from-emerald-500/30 via-teal-500/25 to-blue-500/30 font-display font-bold text-emerald-200 ring-2 ring-emerald-400/35 backdrop-blur-md`}
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#050b14]" />
      )}
    </div>
  );
}

