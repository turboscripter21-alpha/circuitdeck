// Firebase web-app config for Circuit Sim.
//
// Setup (once, in the Firebase console: https://console.firebase.google.com):
//   1. Create a project (or open an existing one).
//   2. Project settings (gear) → Your apps → Add app → Web. Register the app
//      and copy the firebaseConfig object into this file, replacing every
//      REPLACE_ME value below.
//   3. Build → Authentication → Get started → Sign-in method → Google → Enable.
//      Set the project support email when the console asks for one.
//   4. Authentication → Settings → Authorized domains: add
//      circuitdeck.vercel.app. Keep localhost (it is usually already listed).
//
// This file is loaded in the browser on purpose. The Firebase API key is a
// public client identifier, not a secret; authorized domains and the Google
// provider settings are what restrict who can sign in. Do not put a service
// account private key here.
//
// Until these values are replaced, the sign-in screen shows a developer notice.
// On localhost only, a bypass button lets you use the site without signing in.

export const firebaseConfig = {
  apiKey: 'REPLACE_ME',
  authDomain: 'REPLACE_ME',
  projectId: 'REPLACE_ME',
  storageBucket: 'REPLACE_ME',
  messagingSenderId: 'REPLACE_ME',
  appId: 'REPLACE_ME',
};

const REQUIRED = ['apiKey', 'authDomain', 'projectId', 'appId'];

export function isFirebaseConfigured() {
  return REQUIRED.every((k) => {
    const v = firebaseConfig[k];
    return typeof v === 'string' && v.trim() && v !== 'REPLACE_ME';
  });
}
