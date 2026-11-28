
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

  useEffect(() => {
    return onAuthStateChanged(auth, setUser);
  }, []);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      return;
    }

    const profileRef = doc(db, 'players', user.uid);

    const unsubscribe = onSnapshot(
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

    return unsubscribe;
  }, [user]);

  const handleGoogleLogin = async () => {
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
        setMessage(
          'Google configuration error. Check Android SHA-1 in Firebase.'
        );
      } else {
        setMessage(errorText || 'Google login failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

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

  return (
    <div className="fixed left-1/2 top-3 z-[100] -translate-x-1/2 text-white">

      <button
        type="button"
        onClick={() => setOpened((value) => !value)}
        className="flex items-center gap-1.5 rounded-full border border-amber-500/50 bg-black/90 px-2.5 py-1.5 shadow-lg"
      >
        {user?.photoURL ? (
          <img
            src={user.photoURL}
            alt="Avatar"
            className="h-6 w-6 rounded-full object-cover"
          />
        ) : (
          <span className="text-base">👤</span>
        )}

        <span className="text-[10px] font-bold tracking-wide text-amber-300">
          {user ? 'PROFILE' : 'LOGIN'}
        </span>
      </button>

      {opened && (
        <div className="relative left-1/2 mt-2 w-[min(280px,calc(100vw-24px))] -translate-x-1/2 rounded-2xl border border-amber-500/40 bg-[#080808]/95 p-4 shadow-2xl">

          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-black text-amber-300">
              RIDER PROFILE
            </h2>

            <button
              type="button"
              onClick={() => setOpened(false)}
              className="rounded-lg bg-zinc-800 px-3 py-1"
            >
              ✕
            </button>
          </div>

          {user ? (
            <>
              <div className="flex items-center gap-3">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt="Player avatar"
                    className="h-14 w-14 rounded-full border-2 border-amber-400 object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-800 text-3xl">
                    🏍️
                  </div>
                )}

                <div className="min-w-0">
                  <p className="truncate font-bold">
                    {profile?.displayName || user.displayName || 'Rider'}
                  </p>
                  <p className="truncate text-xs text-zinc-400">
                    {user.email}
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-amber-500/30 bg-zinc-900 p-3">
                <div className="flex justify-between">
                  <span className="text-sm text-zinc-300">
                    PLAYER LEVEL
                  </span>
                  <span className="font-black text-amber-300">
                    {profile?.level || 1}
                  </span>
                </div>

                <div className="mt-2 flex justify-between text-xs text-zinc-400">
                  <span>XP</span>
                  <span>
                    {profile?.xp || 0} / {((profile?.level || 1) * 100)}
                  </span>
                </div>

                <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-700">
                  <div
                    className="h-full rounded-full bg-amber-400"
                    style={{
                      width: `${((profile?.xp || 0) % 100)}%`,
                    }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="mt-4 w-full rounded-xl bg-red-800 p-3 font-bold"
              >
                Sign Out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full rounded-xl bg-white p-3 text-sm font-bold text-black disabled:opacity-50"
            >
              {loading ? 'Connecting...' : '🔵 Continue with Google'}
            </button>
          )}

          {message && (
            <p className="mt-3 break-words text-xs text-amber-200">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
