import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import {
  BadgeCheck,
  ExternalLink,
  MapPin,
  ShieldAlert,
  Trophy,
} from 'lucide-react';
import { UserAvatar } from '@/components/ui/UserAvatar';
import type { CricketRole, VerificationStatus } from '@/types';

interface DigitalPlayerCardProps {
  playerId: string;
  username?: string;
  gameName?: string;
  teamName?: string | null;
  displayName: string;
  photoURL?: string | null;
  hometown?: string;
  age?: number | null;
  cricketRoles?: CricketRole[];
  battingStyle?: string;
  bowlingStyle?: string;
  verificationStatus: VerificationStatus;
  showPublicLink?: boolean;
}

/**
 * Premium glassmorphism Digital Cricket Player ID Card.
 * Never renders private fields (email, phone number, or date of birth).
 */
export function DigitalPlayerCard({
  playerId,
  username,
  gameName = 'Cricket',
  teamName,
  displayName,
  photoURL,
  hometown,
  age,
  cricketRoles = [],
  battingStyle,
  bowlingStyle,
  verificationStatus,
  showPublicLink = true,
}: DigitalPlayerCardProps) {
  const isVerified = verificationStatus === 'verified';
  const publicPath = `/player/${encodeURIComponent(playerId)}`;
  const qrValue =
    typeof window !== 'undefined' ? `${window.location.origin}${publicPath}` : publicPath;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="relative overflow-hidden rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-slate-950/85 via-slate-900/75 to-emerald-950/55 p-6 backdrop-blur-2xl shadow-[0_0_45px_-12px_rgba(16,185,129,0.45)]"
    >
      {/* Subtle decorative glow */}
      <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-emerald-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-12 -left-12 h-40 w-40 rounded-full bg-teal-500/20 blur-3xl" />

      {/* Card Header */}
      <div className="relative flex items-center justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-slate-950">
            <Trophy className="h-4 w-4" />
          </div>
          <div>
            <p className="font-display text-xs font-bold uppercase tracking-widest text-emerald-400">
              CricPulse Official
            </p>
            <p className="text-[10px] text-slate-400">Digital Player ID</p>
          </div>
        </div>

        {isVerified ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300 shadow-[0_0_16px_-4px_rgba(16,185,129,0.6)]">
            <BadgeCheck className="h-3.5 w-3.5 text-emerald-400" />
            Verified
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-500/35 bg-white/5 px-3 py-1 text-xs font-medium text-slate-300">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
            Not Verified
          </span>
        )}
      </div>

      {/* Centered Player Photo & Identity */}
      <div className="relative mt-6 flex flex-col items-center text-center">
        <div className="rounded-full bg-gradient-to-tr from-emerald-400 via-teal-400 to-blue-400 p-[3px] shadow-[0_0_28px_-4px_rgba(20,184,166,0.65)]">
          <div className="rounded-full bg-[#050b14] p-1">
            <UserAvatar name={displayName} src={photoURL} size="xl" />
          </div>
        </div>

        <h3 className="mt-4 font-display text-xl font-extrabold tracking-tight text-white">
          {displayName || 'Cricket Player'}
        </h3>

        <p className="mt-1 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-0.5 font-mono text-xs font-semibold tracking-wider text-emerald-300">
          {playerId}
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-300">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-teal-400" />
            {hometown || 'Hometown not set'}
          </span>
          <span className="text-slate-600">•</span>
          <span>{age !== null && age !== undefined ? `Age ${age}` : 'Age —'}</span>
          <span className="text-slate-600">•</span>
          <span>{gameName}</span>
          {username && (
            <>
              <span className="text-slate-600">•</span>
              <span>@{username}</span>
            </>
          )}
          {teamName && (
            <>
              <span className="text-slate-600">•</span>
              <span className="text-emerald-300">{teamName}</span>
            </>
          )}
        </div>

        {/* Cricket Roles */}
        {cricketRoles.length > 0 && (
          <div className="mt-4 flex flex-wrap justify-center gap-1.5">
            {cricketRoles.map((role) => (
              <span
                key={role}
                className="rounded-full border border-teal-400/30 bg-teal-500/15 px-2.5 py-0.5 text-[11px] font-medium text-teal-200"
              >
                {role}
              </span>
            ))}
          </div>
        )}

        {(battingStyle || bowlingStyle) && (
          <div className="mt-3 text-[11px] text-slate-400">
            {[battingStyle, bowlingStyle].filter(Boolean).join(' • ')}
          </div>
        )}
      </div>

      {/* QR Code Footer */}
      <div className="relative mt-6 flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white">Public Profile QR</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
            Scan to view verified public player card. Private contact details are hidden.
          </p>
          {showPublicLink && (
            <Link
              to={publicPath}
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300"
            >
              <span>Open Public Card</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </div>

        <div className="shrink-0 rounded-xl bg-white p-2 shadow-lg">
          <QRCodeSVG
            value={qrValue}
            size={74}
            level="M"
            bgColor="#ffffff"
            fgColor="#050b14"
          />
        </div>
      </div>
    </motion.div>
  );
}

