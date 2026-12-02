import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { db } from '@/config/firebase';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { GlassCard } from '@/components/ui/GlassCard';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { DigitalPlayerCard } from '@/components/profile/DigitalPlayerCard';
import { useAuth } from '@/hooks/useAuth';
import { calculateAge } from '@/utils/player';
import type { PublicPlayerProfile } from '@/types';

export function PublicPlayerPage() {
  const { playerId } = useParams<{ playerId: string }>();
  const { profile: ownProfile } = useAuth();

  const [publicPlayer, setPublicPlayer] = useState<PublicPlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function fetchPublicPlayer() {
      if (!playerId) {
        setError('Invalid player ID.');
        setLoading(false);
        return;
      }

      if (!db) {
        setError('Firestore is not configured.');
        setLoading(false);
        return;
      }

      try {
        const snap = await getDoc(doc(db, 'publicPlayers', playerId));
        if (!active) return;

        if (!snap.exists()) {
          setError('Player profile not found.');
        } else {
          setPublicPlayer(snap.data() as PublicPlayerProfile);
        }
      } catch {
        if (active) {
          setError('Unable to load public player card.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchPublicPlayer();
    return () => {
      active = false;
    };
  }, [playerId]);

  // Age is never stored in Firestore; compute dynamically only if viewing own profile
  const liveAge =
    ownProfile?.playerId === playerId ? calculateAge(ownProfile?.dateOfBirth) : null;

  return (
    <div className="flex min-h-screen flex-col bg-pitch-grid">
      <Navbar />

      <main className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <div className="w-full max-w-md space-y-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-emerald-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to CricPulse
          </Link>

          {loading ? (
            <GlassCard className="p-12">
              <LoadingSpinner label="Loading digital player card..." />
            </GlassCard>
          ) : error || !publicPlayer ? (
            <GlassCard className="p-8 text-center">
              <AlertCircle className="mx-auto h-10 w-10 text-amber-400" />
              <h1 className="mt-3 font-display text-lg font-bold text-white">
                {error ?? 'Player Not Found'}
              </h1>
              <p className="mt-1 text-xs text-slate-400">
                This QR link may belong to an unregistered or private player ID.
              </p>
              <div className="mt-5">
                <Link to="/">
                  <PrimaryButton variant="secondary" size="sm">
                    Return Home
                  </PrimaryButton>
                </Link>
              </div>
            </GlassCard>
          ) : (
            <DigitalPlayerCard
              playerId={publicPlayer.playerId}
              displayName={publicPlayer.displayName}
              photoURL={publicPlayer.photoURL}
              hometown={publicPlayer.hometown}
              age={liveAge}
              cricketRoles={publicPlayer.cricketRoles}
              battingStyle={publicPlayer.battingStyle}
              bowlingStyle={publicPlayer.bowlingStyle}
              verificationStatus={publicPlayer.verificationStatus}
              showPublicLink={false}
            />
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}

