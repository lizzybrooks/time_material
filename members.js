// Time Material — joining the group.
// Signed out: the "next meeting" text ends with a link to join.
// Signed in:  the text shows the meeting details (from the database, members only),
//             who's attending, and a link to add or remove your own name. Each
//             person's name and email also go on a list only the organizer sees.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup,
  sendSignInLinkToEmail, isSignInWithEmailLink, signInWithEmailLink,
  updateProfile, signOut, deleteUser
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import {
  getFirestore, doc, getDoc, setDoc, deleteDoc, serverTimestamp, collection, onSnapshot
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

const auth = getAuth(initializeApp(firebaseConfig));
const db = getFirestore();

// shown to members when the meeting details haven't been filled in yet
const NO_DETAILS_YET = "Our next meeting will be in February 2027. Details are coming soon; we'll email you.";
const PENDING_KEY = 'tm-pending';   // { email, name } kept while someone waits for their link

const $ = (id) => document.getElementById(id);
const dialog = $('tm-dialog');
let pendingName = '';

// ---- storage that never breaks the page (private windows can refuse it) ----
const store = {
  get() { try { return JSON.parse(localStorage.getItem(PENDING_KEY)) || null; } catch { return null; } },
  set(v) { try { localStorage.setItem(PENDING_KEY, JSON.stringify(v)); } catch {} },
  clear() { try { localStorage.removeItem(PENDING_KEY); } catch {} }
};

// ---- links: invisible click areas over the link words the sketch draws -------
const linkLayer = $('tm-links');
const linkActions = {
  'Click to view details and RSVP': () => openDialog('choose'),
  'add my name': () => setAttending(true),
  'remove my name': () => setAttending(false),
  'sign out': () => signOut(auth),
  'leave the group': () => openDialog('leave')
};

function place() {
  window.tmHoverLink = null;
  const rects = window.tmLinkRects || {};
  const hits = Object.entries(rects).filter(([text]) => linkActions[text]).map(([text, r]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tm-hit';
    b.textContent = text;                       // read out by screen readers; drawn by the sketch
    const padY = r.size <= 13 ? 10 : 4;           // small corner links get a taller area, for fingers
    b.style.left = (r.x - 4) + 'px';
    b.style.top = (r.y - padY) + 'px';
    b.style.width = (r.w + 8) + 'px';
    b.style.height = (r.h + 2 * padY) + 'px';
    b.addEventListener('click', linkActions[text]);
    const hover = (on) => () => { window.tmHoverLink = on ? text : null; };
    b.addEventListener('mouseenter', hover(true));
    b.addEventListener('mouseleave', hover(false));
    b.addEventListener('focus', hover(true));
    b.addEventListener('blur', hover(false));
    return b;
  });
  linkLayer.replaceChildren(...hits);
}
window.addEventListener('tm-layout', place);
place();

// ---- the join dialog --------------------------------------------------------
function openDialog(view, error = '') {
  for (const s of dialog.querySelectorAll('[data-view]')) s.hidden = s.dataset.view !== view;
  $('tm-error').textContent = error;
  if (!dialog.open) dialog.showModal();
  const first = dialog.querySelector(`[data-view="${view}"] input, [data-view="${view}"] button`);
  if (first) first.focus();
}

function friendly(err) {
  console.error('Time Material sign-in:', err);
  switch (err && err.code) {
    case 'auth/quota-exceeded':
      return "We've hit today's limit for sign-in emails. Please try again tomorrow, or message @time.material on Instagram.";
    case 'auth/invalid-email':
      return "That email address doesn't look quite right.";
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code':
      return 'That link has expired or was already used. Send yourself a new one.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google window. Allow pop-ups for this site and try again.';
    case 'auth/network-request-failed':
      return "Couldn't reach the internet. Check your connection and try again.";
    case 'auth/unauthorized-domain':
      return "This web address isn't on Firebase's allowed list. Add it under Authentication → Settings → Authorized domains (when testing, use http://localhost).";
    case 'auth/operation-not-allowed':
      return 'This sign-in method is turned off. Turn it on under Authentication → Sign-in method.';
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/configuration-not-found':
      return 'The Firebase settings in firebase-config.js look wrong or incomplete.';
    default:
      return 'Something went wrong (' + ((err && err.code) || 'unknown error') + '). Please try again.';
  }
}

$('tm-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); }); // click outside

$('tm-google').addEventListener('click', async () => {
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
    dialog.close();
  } catch (err) {
    if (err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request') {
      openDialog('choose', friendly(err));
    }
  }
});

$('tm-use-email').addEventListener('click', () => openDialog('email'));
for (const b of dialog.querySelectorAll('[data-back]')) b.addEventListener('click', () => openDialog('choose'));

$('tm-email-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('tm-name').value.trim();
  const email = $('tm-email').value.trim();
  const send = e.submitter || e.target.querySelector('[type=submit]');
  send.disabled = true;
  try {
    await sendSignInLinkToEmail(auth, email, {
      url: location.origin + location.pathname,
      handleCodeInApp: true
    });
    store.set({ email, name });
    $('tm-sent-to').textContent = email;
    openDialog('sent');
  } catch (err) {
    openDialog('email', friendly(err));
  } finally {
    send.disabled = false;
  }
});

// opened the link on a different device or browser: ask for the email again
$('tm-confirm-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await finishEmailLink($('tm-confirm-email').value.trim(), $('tm-confirm-name').value.trim());
});

async function finishEmailLink(email, name) {
  pendingName = name || '';
  try {
    const { user } = await signInWithEmailLink(auth, email, location.href);
    if (name && !user.displayName) await updateProfile(user, { displayName: name });
    await saveMember(user);
    store.clear();
    if (dialog.open) dialog.close();
  } catch (err) {
    openDialog('email', friendly(err));
  } finally {
    history.replaceState(null, '', location.pathname);   // tidy the long link out of the address bar
  }
}

$('tm-leave').addEventListener('click', async () => {
  const user = auth.currentUser;
  if (!user) return dialog.close();
  try {
    if (current) await deleteDoc(doc(db, 'attending', current.key, 'people', user.uid));
    await deleteDoc(doc(db, 'members', user.uid));
    try { await deleteUser(user); }            // removes the sign-in record too, when Firebase allows it
    catch { await signOut(auth); }             // (it can ask for a fresh sign-in first; the list entry is gone either way)
    openDialog('left');
  } catch (err) {
    openDialog('leave', friendly(err));
  }
});

// ---- the member list and the meeting details --------------------------------
async function saveMember(user) {
  const ref = doc(db, 'members', user.uid);
  const snap = await getDoc(ref);
  const name = (user.displayName || pendingName || (snap.exists() && snap.data().name) || '').slice(0, 80);
  const provider = (user.providerData[0] && user.providerData[0].providerId) === 'google.com' ? 'google' : 'email link';
  const data = { name, email: user.email, provider };
  if (!snap.exists()) data.joined = serverTimestamp();
  await setDoc(ref, data, { merge: true });
}

// ---- the meeting and who's attending ----------------------------------------
// meeting/next holds `details` (the sentence members see) and `date` (any label
// for this meeting, e.g. "2027-01-30"). Attendance is kept per date, so changing
// the date for the next meeting starts a fresh list.
let current = null;          // { key, details, unsubscribe } while someone is signed in

async function loadMeeting() {
  try {
    const snap = await getDoc(doc(db, 'meeting', 'next'));
    const data = snap.exists() ? snap.data() : {};
    return {
      details: String(data.details || '').trim() || NO_DETAILS_YET,
      key: String(data.date || 'next').trim().replace(/\//g, '-') || 'next'
    };
  } catch (err) {
    console.error('Time Material: could not load the meeting details', err);
    return { details: NO_DETAILS_YET, key: 'next' };
  }
}

// the name others see: what the person gave, else the part of their email before the @
const displayName = (user) =>
  (user.displayName || pendingName || (user.email || '').split('@')[0]).slice(0, 40);

async function setAttending(going) {
  const user = auth.currentUser;
  if (!user || !current) return;
  const ref = doc(db, 'attending', current.key, 'people', user.uid);
  try {
    if (going) await setDoc(ref, { name: displayName(user), at: serverTimestamp() });
    else await deleteDoc(ref);
  } catch (err) {
    console.error('Time Material: could not update attendance', err);
  }
}

onAuthStateChanged(auth, async (user) => {
  if (current) { current.unsubscribe(); current = null; }
  if (!user) {
    window.tmSetMember(null);
    return;
  }
  saveMember(user).catch((err) => console.error('Time Material: could not save member', err));
  const meeting = await loadMeeting();
  if (auth.currentUser !== user) return;          // signed out while loading
  const show = (attending = [], going = false) =>
    window.tmSetMember({ details: meeting.details, name: displayName(user), attending, going });
  show();
  // the list updates live as people add or remove their names
  const unsubscribe = onSnapshot(collection(db, 'attending', meeting.key, 'people'), (snap) => {
    const people = snap.docs
      .map((d) => ({ id: d.id, name: String(d.data().name || ''), at: d.data({ serverTimestamps: 'estimate' }).at }))
      .sort((a, b) => (a.at ? a.at.toMillis() : Infinity) - (b.at ? b.at.toMillis() : Infinity));
    show(people.map((p) => p.name).filter(Boolean), people.some((p) => p.id === user.uid));
  }, (err) => console.error('Time Material: could not load who is attending', err));
  current = { key: meeting.key, details: meeting.details, unsubscribe };
});

// arrived from a sign-in email?
if (isSignInWithEmailLink(auth, location.href)) {
  const pending = store.get();
  if (pending && pending.email) finishEmailLink(pending.email, pending.name);
  else openDialog('confirm');
}
