
import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';

import {
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  onAuthStateChanged,
  signOut,
  type User,
} from 'firebase/auth';

import {
  doc,
  onSnapshot,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';

import { auth, googleProvider, db } from '../../firebase';

type PlayerProfile = {
  xp: number;
  level: number;
  displayName: string;
  photoURL: string;
};

export function ProfilePanel() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [opened, setOpened] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  // Auth listener
  useEffect(() => {
    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
  }, []);

  // Lightweight Firestore profile listener
  useEffect(() => {
    if (!user) {
      setProfile(null);
      return;
    }

    const profileRef = doc(db, 'players', user.uid);

    return onSnapshot(
      profileRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          void setDoc(
            profileRef,
            {
              displayName: user.displayName || 'Rider',
              photoURL: user.photoURL || '',
              xp: 0,
              level: 1,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          ).catch((error) => {
            console.error('Profile creation failed:', error);
            setMessage('Could not create online profile.');
          });

          return;
        }

        const data = snapshot.data();
        const xp = Math.max(0, Number(data.xp) || 0);

        setProfile({
          xp,
          level: Math.floor(xp / 100) + 1,
          displayName: data.displayName || user.displayName || 'Rider',
          photoURL: data.photoURL || user.photoURL || '',
        });
      },
      (error) => {
        console.error('Profile loading failed:', error);
        setMessage('Could not load online profile.');
      }
    );
  }, [user]);

  // Google login
  const handleGoogleLogin = async () => {
    if (loading) return;

    setLoading(true);
    setMessage('');

    try {
      if (Capacitor.isNativePlatform()) {
        const result = await FirebaseAuthentication.signInWithGoogle({
          useCredentialManager: false,
        });

        const idToken = result.credential?.idToken;
        const accessToken = result.credential?.accessToken;

        if (!idToken) {
          throw new Error('Google did not return an ID token.');
        }

        const credential = GoogleAuthProvider.credential(
          idToken,
          accessToken || undefined
        );

        await signInWithCredential(auth, credential);
      } else {
        await signInWithPopup(auth, googleProvider);
      }

      setMessage('Google login successful!');
    } catch (error) {
      console.error('Google login failed:', error);

      const errorText =
        error instanceof Error ? error.message : String(error);

      if (
        errorText.includes('10:') ||
        errorText.toLowerCase().includes('developer_error')
      ) {
        setMessage('Google configuration error. Check Firebase SHA-1.');
      } else {
        setMessage(errorText || 'Google login failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Logout
  const handleLogout = async () => {
    try {
      await signOut(auth);
      setProfile(null);
      setMessage('Logged out.');
    } catch (error) {
      console.error('Logout failed:', error);
      setMessage('Could not log out.');
    }
  };

  const xp = profile?.xp || 0;
  const level = profile?.level || 1;
  const levelXP = xp % 100;

  return (
    <div className="fixed left-1/2 top-3 z-[100] -translate-x-1/2 text-white">

      {/* Profile Button */}
      <button
        type="button"
        onClick={() => setOpened((value) => !value)}
        className="flex items-center gap-2 rounded-full border border-amber-500/40 bg-black/95 px-3 py-2 shadow-lg"
      >
        {user?.photoURL ? (
          <img
            src={user.photoURL}
            alt="Avatar"
            loading="lazy"
            className="h-6 w-6 rounded-full object-cover"
          />
        ) : (
          <span className="text-base">👤</span>
        )}

        <span className="text-[10px] font-black tracking-wider text-amber-300">
          {user ? 'PROFILE' : 'LOGIN'}
        </span>

        <span className="text-[10px] text-zinc-400">
          {opened ? '▲' : '▼'}
        </span>
      </button>

      {/* Profile Panel */}
      {opened && (
        <div className="absolute left-1/2 mt-2 w-[min(280px,calc(100vw-24px))] -translate-x-1/2 rounded-2xl border border-amber-500/40 bg-[#080808] p-4 shadow-2xl">

          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-black tracking-wide text-amber-300">
              RIDER PROFILE
            </h2>

            <button
              type="button"
              onClick={() => setOpened(false)}
              className="rounded-lg bg-zinc-800 px-3 py-1 text-sm"
            >
              ✕
            </button>
          </div>

          {user ? (
            <>
              {/* Player Details */}
              <div className="flex items-center gap-3">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt="Player"
                    loading="lazy"
                    className="h-12 w-12 rounded-full border-2 border-amber-400 object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-800 text-2xl">
                    🏍️
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">
                    {profile?.displayName || user.displayName || 'Rider'}
                  </p>

                  <p className="truncate text-[11px] text-zinc-400">
                    {user.email || 'Google Account'}
                  </p>
                </div>
              </div>

              {/* XP and Level */}
              <div className="mt-4 rounded-xl border border-amber-500/25 bg-zinc-900 p-3">

                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-300">
                    PLAYER LEVEL
                  </span>

                  <span className="text-lg font-black text-amber-300">
                    {level}
                  </span>
                </div>

                <div className="mt-2 flex justify-between text-[11px] text-zinc-400">
                  <span>LEVEL XP</span>
                  <span>{levelXP} / 100</span>
                </div>

                <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-700">
                  <div
                    className="h-full rounded-full bg-amber-400"
                    style={{ width: `${levelXP}%` }}
                  />
                </div>

                <p className="mt-2 text-[10px] text-zinc-500">
                  Total XP: {xp}
                </p>
              </div>

              {/* Logout */}
              <button
                type="button"
                onClick={handleLogout}
                className="mt-4 w-full rounded-xl bg-red-900 py-3 text-xs font-black tracking-wide text-white"
              >
                SIGN OUT
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full rounded-xl bg-white p-3 text-xs font-black text-black disabled:opacity-50"
            >
              {loading ? 'CONNECTING...' : '🔵 CONTINUE WITH GOOGLE'}
            </button>
          )}

          {message && (
            <p className="mt-3 break-words text-center text-[11px] text-amber-200">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
