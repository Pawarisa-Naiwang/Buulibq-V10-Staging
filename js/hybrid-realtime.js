import {app, auth} from './auth.js';
import {getDatabase, ref, onValue} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js';
// Opt-in only: paste the exact staging RTDB URL from Firebase Console.
const DATABASE_URL = 'https://buu-library-quest-staging-default-rtdb.asia-southeast1.firebasedatabase.app';
export function subscribeLobbySignal(callback) {
  if (!DATABASE_URL || !auth.currentUser) return () => {};
  let last = null;
  const signal = ref(getDatabase(app,DATABASE_URL),'hybrid/v11/lobbyRevision');
  return onValue(signal,snapshot => {
    const revision = snapshot.val()?.revision;
    if (typeof revision !== 'string' || revision === last) return;

    last = revision;
    callback();
  }, () => { console.warn('[Hybrid] Realtime unavailable; polling active'); });
}
