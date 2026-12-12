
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

  // Firestore profile listener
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

      {/* Premium Profile Button */}
      <button
        type="button"
        onClick={() => setOpened((value) => !value)}
        className="
          group relative flex items-center gap-2 overflow-hidden
          rounded-full border border-amber-400/60
          bg-gradient-to-b from-zinc-900 to-black
          px-4 py-2.5
          shadow-[0_0_12px_rgba(245,158,11,0.18)]
          transition-all duration-300
          hover:border-amber-300
          hover:shadow-[0_0_20px_rgba(245,158,11,0.4)]
          active:scale-95
        "
      >
        <span className="absolute inset-0 bg-gradient-to-r from-transparent via-amber-400/10 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

        {user?.photoURL ? (
          <img
            src={user.photoURL}
            alt="Avatar"
            loading="lazy"
            className="relative h-6 w-6 rounded-full border border-amber-400 object-cover"
          />
        ) : (
          <span className="relative flex h-6 w-6 items-center justify-center rounded-full border border-amber-400/60 bg-amber-500/10 text-sm">
            👤
          </span>
        )}

        <span className="relative text-[10px] font-black tracking-[2px] text-amber-300">
          {user ? 'PROFILE' : 'LOGIN'}
        </span>

        <span className="relative text-[10px] text-amber-500 transition-transform duration-300">
          {opened ? '▲' : '▼'}
        </span>
      </button>

      {/* Profile Panel */}
      {opened && (
        <div
          className="
            absolute left-1/2 mt-3
            w-[min(290px,calc(100vw-24px))]
            -translate-x-1/2 overflow-hidden
            rounded-2xl border border-amber-500/40
            bg-gradient-to-b from-[#15120b] via-[#090909] to-black
            p-4
            shadow-[0_0_30px_rgba(245,158,11,0.18)]
            animate-in fade-in slide-in-from-top-2 duration-200
          "
        >
          {/* Header */}
          <div className="mb-4 flex items-center justify-between border-b border-amber-500/20 pb-3">
            <div>
              <h2 className="text-sm font-black tracking-[2px] text-amber-300">
                RIDER PROFILE
              </h2>
              <p className="mt-1 text-[9px] tracking-[2px] text-zinc-500">
                ROYAL ENFIELD EDITION
              </p>
            </div>

            <button
              type="button"
              onClick={() => setOpened(false)}
              className="
                rounded-lg border border-zinc-700
                bg-zinc-900 px-3 py-1.5
                text-sm text-zinc-300
                transition-all hover:border-amber-400
                hover:text-amber-300 active:scale-95
              "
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
                    className="h-12 w-12 rounded-full border-2 border-amber-400 object-cover shadow-[0_0_12px_rgba(245,158,11,0.2)]"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/50 bg-amber-500/10 text-2xl">
                    🏍️
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white">
                    {profile?.displayName || user.displayName || 'Rider'}
                  </p>

                  <p className="truncate text-[11px] text-zinc-400">
                    {user.email || 'Google Account'}
                  </p>
                </div>
              </div>

              {/* XP and Level */}
              <div className="mt-4 rounded-xl border border-amber-500/25 bg-gradient-to-br from-zinc-900 to-black p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold tracking-wider text-zinc-300">
                    PLAYER LEVEL
                  </span>

                  <span className="text-xl font-black text-amber-300">
                    {level}
                  </span>
                </div>

                <div className="mt-2 flex justify-between text-[11px] text-zinc-400">
                  <span>LEVEL XP</span>
                  <span className="font-bold text-amber-300">
                    {levelXP} / 100
                  </span>
                </div>

                <div className="mt-2 h-2 overflow-hidden rounded-full border border-zinc-700 bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-600 to-yellow-300 shadow-[0_0_8px_rgba(245,158,11,0.5)] transition-all duration-500"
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
                className="
                  mt-4 w-full rounded-xl
                  border border-red-500/40
                  bg-gradient-to-r from-red-950 to-red-900
                  py-3 text-xs font-black tracking-[2px] text-red-100
                  shadow-[0_0_12px_rgba(220,38,38,0.12)]
                  transition-all duration-200
                  hover:border-red-400 hover:shadow-[0_0_18px_rgba(220,38,38,0.25)]
                  active:scale-[0.98]
                "
              >
                SIGN OUT
              </button>
            </>
          ) : (
            <>
              {/* Login Welcome */}
              <div className="mb-4 text-center">
                <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full border border-amber-400/40 bg-amber-500/10 text-3xl shadow-[0_0_18px_rgba(245,158,11,0.15)]">
                  🏍️
                </div>

                <h3 className="text-sm font-black tracking-wider text-white">
                  JOIN THE RIDE
                </h3>

                <p className="mt-1 text-[10px] text-zinc-400">
                  Sign in to access your rider profile
                </p>
              </div>

              {/* Google Login */}
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={loading}
                className="
                  group relative flex w-full items-center
                  justify-center gap-3 overflow-hidden
                  rounded-xl border border-amber-400/60
                  bg-gradient-to-b from-zinc-800 to-black
                  p-3
                  text-xs font-black tracking-wider text-amber-300
                  shadow-[0_0_14px_rgba(245,158,11,0.15)]
                  transition-all duration-300
                  hover:border-amber-300
                  hover:shadow-[0_0_22px_rgba(245,158,11,0.35)]
                  active:scale-[0.98]
                  disabled:cursor-not-allowed disabled:opacity-50
                "
              >
                <span className="absolute inset-0 bg-gradient-to-r from-transparent via-amber-400/10 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

                <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-white text-base font-black text-blue-600">
                  G
                </span>

                <span className="relative">
                  {loading ? 'CONNECTING...' : 'CONTINUE WITH GOOGLE'}
                </span>
              </button>

              <p className="mt-3 text-center text-[9px] tracking-wide text-zinc-600">
                YOUR RIDER PROFILE • YOUR PROGRESS
              </p>
            </>
          )}

          {message && (
            <p className="mt-3 break-words rounded-lg border border-amber-500/20 bg-amber-500/5 p-2 text-center text-[11px] text-amber-200">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
