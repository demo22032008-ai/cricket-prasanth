import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, CheckCheck } from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import { useAuth } from '@/hooks/useAuth';
import type { NotificationItem } from '@/types';

const fallbackNotifications: NotificationItem[] = [
  {
    id: 'welcome-1',
    title: 'Welcome to CricPulse',
    message: 'Your cricket player profile and digital ID card are ready.',
    time: 'Just now',
    read: false,
    accent: 'emerald',
  },
];

export function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>(fallbackNotifications);
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!db || !user) {
      setNotifications(fallbackNotifications);
      return;
    }

    const q = query(
      collection(db, 'notifications'),
      where('uid', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(10)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (snapshot.empty) {
          setNotifications(fallbackNotifications);
          return;
        }
        const items: NotificationItem[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const created = data.createdAt?.toDate?.();
          return {
            id: docSnap.id,
            title: String(data.title ?? 'Notification'),
            message: String(data.message ?? ''),
            time: created ? created.toLocaleDateString() : 'Recent',
            read: Boolean(data.read),
            accent: (data.accent as NotificationItem['accent']) ?? 'emerald',
            link: typeof data.link === 'string' ? data.link : undefined,
          };
        });
        setNotifications(items);
      },
      () => {
        // Fallback gracefully if composite index is not yet created
        setNotifications(fallbackNotifications);
      }
    );

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
    if (!db || !user) return;

    const unreadDocs = notifications.filter((n) => !n.read && !n.id.startsWith('welcome-'));
    await Promise.allSettled(
      unreadDocs.map((item) =>
        updateDoc(doc(db!, 'notifications', item.id), { read: true })
      )
    );
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Notifications"
        className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-600 transition hover:border-emerald-400/50 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-emerald-400/40 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow-[0_0_10px_rgba(244,63,94,0.8)]">
            {unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="absolute right-0 mt-2 w-80 origin-top-right rounded-2xl border border-slate-200 bg-white/95 p-3 backdrop-blur-2xl shadow-2xl dark:border-white/15 dark:bg-slate-950/90 z-50"
          >
            <div className="mb-2 flex items-center justify-between px-2 py-1">
              <span className="text-sm font-semibold text-slate-900 dark:text-white">Notifications</span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </button>
              )}
            </div>

            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (db && user && !item.read && !item.id.startsWith('welcome-')) {
                      updateDoc(doc(db, 'notifications', item.id), { read: true }).catch(() => {});
                    }
                    setOpen(false);
                    if (item.link) navigate(item.link);
                  }}
                  className={`w-full text-left rounded-xl border p-2.5 transition cursor-pointer ${
                    item.read
                      ? 'border-white/5 bg-white/[0.02] text-slate-400 hover:bg-white/[0.05]'
                      : 'border-emerald-500/20 bg-emerald-500/[0.06] text-slate-200 hover:bg-emerald-500/[0.12]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{item.title}</span>
                    <span className="text-[10px] text-slate-400">{item.time}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{item.message}</p>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
