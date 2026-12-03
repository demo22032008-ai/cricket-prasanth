import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  BadgeCheck,
  Calendar,
  CalendarDays,
  ChevronRight,
  ShieldAlert,
  User,
  Users,
} from 'lucide-react';
import { db } from '@/config/firebase';
import { useAuth } from '@/hooks/useAuth';
import { calculateAge } from '@/utils/player';

export function MobileProfileCardPage() {
  const { profile } = useAuth();
  const [teamName, setTeamName] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadTeam() {
      if (!db || !profile?.uid) return;
      try {
        const q = query(
          collection(db, 'teams'),
          where('memberUids', 'array-contains', profile.uid),
          limit(1)
        );
        const snap = await getDocs(q);
        if (active && !snap.empty) {
          const data = snap.docs[0].data() as { teamName?: string };
          if (data.teamName) setTeamName(data.teamName);
        }
      } catch {
        // Ignore if unauthenticated or no team
      }
    }
    loadTeam();
    return () => {
      active = false;
    };
  }, [profile?.uid]);

  const isVerified = profile?.verificationStatus === 'verified';
  const age = calculateAge(profile?.dateOfBirth);

  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#080B0D] px-4 py-8 text-[#F5F7F7]">
      {/* Subtle Nothing OS ambient glow */}
      <div className="pointer-events-none absolute left-1/2 top-1/4 h-72 w-72 -translate-x-1/2 rounded-full bg-[#00E5A0]/10 blur-[110px]" />

      {/* Main container */}
      <section className="relative w-full max-w-[380px] rounded-[32px] border border-[#00E5A0]/50 bg-[#111719]/80 p-6 shadow-[0_24px_70px_-18px_rgba(0,0,0,0.9),0_0_36px_-14px_rgba(0,229,160,0.4)] backdrop-blur-2xl">
        {/* Top section: Admin Approval Verified Ticket */}
        <div className="flex flex-col items-center">
          {isVerified ? (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#00E5A0]/55 bg-[#00E5A0]/12 px-3.5 py-1 text-xs font-semibold tracking-wide text-[#00E5A0] shadow-[0_0_18px_-6px_rgba(0,229,160,0.65)]">
              <BadgeCheck className="h-3.5 w-3.5 text-[#00E5A0]" />
              <span>Admin Verified</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#263235] bg-[#111719]/90 px-3.5 py-1 text-xs font-medium tracking-wide text-[#F5F7F7]/70">
              <ShieldAlert className="h-3.5 w-3.5 text-[#00B878]" />
              <span>Pending Admin Approval</span>
            </div>
          )}

          {/* Large square profile / team image placeholder */}
          <div className="mt-5 flex h-36 w-36 items-center justify-center overflow-hidden rounded-3xl border border-[#00E5A0]/55 bg-[#080B0D]/80 shadow-[0_0_30px_-10px_rgba(0,229,160,0.5)]">
            {profile?.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName || 'Player'}
                className="h-full w-full object-cover"
              />
            ) : (
              <Users className="h-14 w-14 stroke-[1.6] text-[#00E5A0]" />
            )}
          </div>
        </div>

        {/* Profile information section: 4 horizontal rounded cards */}
        <div className="mt-7 space-y-3">
          {/* 1. Normal / Name */}
          <div className="flex min-h-[58px] items-center gap-3.5 rounded-2xl border border-[#263235] bg-[#111719]/90 px-4 py-3 backdrop-blur-md">
            <User className="h-5 w-5 shrink-0 text-[#00E5A0]" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium uppercase tracking-widest text-[#F5F7F7]/50">
                Name
              </p>
              <p className="truncate text-sm font-semibold text-[#F5F7F7]">
                {profile?.displayName || 'Normal'}
              </p>
            </div>
          </div>

          {/* 2. Age */}
          <div className="flex min-h-[58px] items-center gap-3.5 rounded-2xl border border-[#263235] bg-[#111719]/90 px-4 py-3 backdrop-blur-md">
            <Calendar className="h-5 w-5 shrink-0 text-[#00B878]" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium uppercase tracking-widest text-[#F5F7F7]/50">
                Age
              </p>
              <p className="truncate text-sm font-semibold text-[#F5F7F7]">
                {age !== null ? `${age} yrs` : 'Age'}
              </p>
            </div>
          </div>

          {/* 3. DOB */}
          <div className="flex min-h-[58px] items-center gap-3.5 rounded-2xl border border-[#263235] bg-[#111719]/90 px-4 py-3 backdrop-blur-md">
            <CalendarDays className="h-5 w-5 shrink-0 text-[#00B878]" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium uppercase tracking-widest text-[#F5F7F7]/50">
                DOB
              </p>
              <p className="truncate text-sm font-semibold text-[#F5F7F7]">
                {profile?.dateOfBirth || 'DOB'}
              </p>
            </div>
          </div>

          {/* 4. Team Name (interactive with glowing green accent + chevron) */}
          <Link
            to="/teams"
            className="group flex min-h-[58px] items-center gap-3.5 rounded-2xl border border-[#00E5A0]/40 bg-[#111719]/95 px-4 py-3 shadow-[0_0_24px_-12px_rgba(0,229,160,0.45)] backdrop-blur-md transition duration-200 hover:border-[#00E5A0]/80 hover:shadow-[0_0_28px_-8px_rgba(0,229,160,0.6)] active:scale-[0.99]"
          >
            <Users className="h-5 w-5 shrink-0 text-[#00E5A0]" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium uppercase tracking-widest text-[#00E5A0]/80">
                Team Name
              </p>
              <p className="truncate text-sm font-semibold text-[#F5F7F7]">
                {teamName || 'Team Name'}
              </p>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-[#00E5A0] transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>
        </div>
      </section>
    </main>
  );
}

