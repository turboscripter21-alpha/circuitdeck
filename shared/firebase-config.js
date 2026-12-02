// Firebase web-app config for Circuit Sim.
//
// Firebase project: circuitsim-app (display name "Circuit Sim"). Console:
// https://console.firebase.google.com/project/circuitsim-app
//
// The Google provider and the authorized domains (circuitsim-app.vercel.app,
// circuitdeck.vercel.app, localhost) are set in firebase.json and applied with
//   npx -y firebase-tools@latest deploy --only auth
// To reuse this site with another Firebase project: create a web app, replace the
// values below with `firebase apps:sdkconfig WEB <appId>`, update .firebaserc, and deploy.
//
// This file is loaded in the browser on purpose. The Firebase API key is a
// public client identifier, not a secret; authorized domains and the Google
// provider settings are what restrict who can sign in. Do not put a service
// account private key here.
//
// If a value is ever reset to REPLACE_ME, the sign-in screen shows a developer notice
// and, on localhost only, a bypass button lets you use the site without signing in.

export const firebaseConfig = {
  apiKey: 'AIzaSyBXGluthcYQHz40t8PnKYGU8b-iKE_dLgA',
  authDomain: 'circuitsim-app.firebaseapp.com',
  projectId: 'circuitsim-app',
  storageBucket: 'circuitsim-app.firebasestorage.app',
  messagingSenderId: '235579298716',
  appId: '1:235579298716:web:04bf36d0c4a31df2fe6e59',
};

const REQUIRED = ['apiKey', 'authDomain', 'projectId', 'appId'];

export function isFirebaseConfigured() {
  return REQUIRED.every((k) => {
    const v = firebaseConfig[k];
    return typeof v === 'string' && v.trim() && v !== 'REPLACE_ME';
  });
}
