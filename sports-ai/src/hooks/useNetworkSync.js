import { useEffect, useState, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { syncPendingSessions, pullRemoteSessions } from '../services/sessionSync';
import { syncReferenceData } from '../services/referenceDataSync';
import { syncUserProfile } from '../services/profileSync';
import { getTestsFromLocalDb, getSportsFromLocalDb } from '../services/localDb';

/**
 * Custom React Hook for automatic offline-first synchronization & network state detection.
 * 
 * Features:
 *  - Subscribes to NetInfo connectivity state.
 *  - Subscribes to AppState (foreground / launch events).
 *  - Triggers push sync (sessions) strictly for the active authenticated user.
 *  - Triggers pull sync (remote session history & reference data) on launch or reconnection.
 *  - Detects first-time launch without internet (needsFirstTimeSetup).
 * 
 * @param {string} userId - Authenticated user ID (Firebase UID)
 */
export function useNetworkSync(userId = null) {
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [needsFirstTimeSetup, setNeedsFirstTimeSetup] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const prevIsOnline = useRef(null);
  const isSyncingRef = useRef(false);
  const isOnlineRef = useRef(true);

  /**
   * Checks if local reference data exists.
   * If database is empty and network is offline, sets needsFirstTimeSetup = true.
   */
  const checkFirstTimeSetupStatus = useCallback(async (onlineStatus) => {
    try {
      const tests = await getTestsFromLocalDb();
      const sports = await getSportsFromLocalDb();
      
      const hasLocalData = (tests && tests.length > 0) || (sports && sports.length > 0);
      
      if (!hasLocalData && !onlineStatus) {
        setNeedsFirstTimeSetup(true);
      } else {
        setNeedsFirstTimeSetup(false);
      }
    } catch (err) {
      console.warn('[useNetworkSync] Error checking first time setup status:', err);
    }
  }, []);

  /**
   * Triggers full bidirectional synchronization:
   * 1. Pull reference data (SAI test definitions and sports)
   * 2. Push user pending sessions & recommendations (strictly scoped to userId)
   * 3. Pull remote session history for authenticated user
   */
  const syncAll = useCallback(async (currentOnlineState = isOnlineRef.current) => {
    if (isSyncingRef.current) return;
    isSyncingRef.current = true;
    setIsSyncing(true);
    try {
      if (currentOnlineState) {
        // 1. Reference Data Pull
        await syncReferenceData(true).catch(err => console.warn('[useNetworkSync] Reference pull note:', err));

        // 2. User-Scoped Push Sync & Safe Profile Sync (skip guests and mock seed user)
        if (userId && !userId.startsWith('guest:') && userId !== 'athlete-current' && userId !== 'user_athlete_001') {
          await syncUserProfile(userId).catch(err => console.warn('[useNetworkSync] Profile sync note:', err));
          await syncPendingSessions(userId).catch(err => console.warn('[useNetworkSync] Session push note:', err));
          // 3. User History Pull (Restoration on new devices)
          await pullRemoteSessions(userId).catch(err => console.warn('[useNetworkSync] History pull note:', err));
        }

        setLastSyncedAt(new Date());
        setNeedsFirstTimeSetup(false);
      } else {
        console.log('[useNetworkSync] Device offline. Skipping cloud sync operations.');
        await checkFirstTimeSetupStatus(false);
      }
    } catch (error) {
      console.error('[useNetworkSync] Error during syncAll operation:', error);
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  }, [userId, checkFirstTimeSetupStatus]);

  // -------------------------------------------------------------------------
  // NetInfo Event Listener (Connectivity change)
  // -------------------------------------------------------------------------
  useEffect(() => {
    const unsubscribeNetInfo = NetInfo.addEventListener(state => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      isOnlineRef.current = online;
      setIsOnline(online);

      // Trigger sync if connectivity was restored (offline -> online transition)
      if (prevIsOnline.current === false && online) {
        console.log('[useNetworkSync] Network connection restored. Triggering auto-sync...');
        syncAll(true).catch(err => console.error('[useNetworkSync] Auto sync error on reconnect:', err));
      }

      prevIsOnline.current = online;
      checkFirstTimeSetupStatus(online);
    });

    return () => {
      unsubscribeNetInfo();
    };
  }, [syncAll, checkFirstTimeSetupStatus]);

  // -------------------------------------------------------------------------
  // AppState Listener (Launch & Foreground detection)
  // -------------------------------------------------------------------------
  useEffect(() => {
    // Initial sync trigger on hook mount (App Launch)
    NetInfo.fetch().then(state => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      isOnlineRef.current = online;
      setIsOnline(online);
      prevIsOnline.current = online;

      if (online) {
        syncAll(true);
      } else {
        checkFirstTimeSetupStatus(false);
      }
    });

    const subscription = AppState.addEventListener('change', nextAppState => {
      if (nextAppState === 'active') {
        console.log('[useNetworkSync] App came to foreground. Triggering sync...');
        NetInfo.fetch().then(state => {
          const online = Boolean(state.isConnected && state.isInternetReachable !== false);
          isOnlineRef.current = online;
          setIsOnline(online);
          if (online) {
            syncAll(true).catch(err => console.error('[useNetworkSync] Foreground sync error:', err));
          }
        });
      }
    });

    return () => {
      subscription.remove();
    };
  }, [syncAll, checkFirstTimeSetupStatus]);

  // -------------------------------------------------------------------------
  // Trigger Sync when User Logs In
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (userId && !userId.startsWith('guest:') && userId !== 'athlete-current' && userId !== 'user_athlete_001' && isOnlineRef.current) {
      console.log(`[useNetworkSync] Active user set to ${userId}. Triggering initial sync...`);
      syncAll(true).catch(err => console.warn('[useNetworkSync] User login sync note:', err));
    }
  }, [userId, syncAll]);

  return {
    isOnline,
    isSyncing,
    needsFirstTimeSetup,
    setupWarningMessage: needsFirstTimeSetup 
      ? 'Please connect to the internet to complete first-time setup.' 
      : null,
    lastSyncedAt,
    syncAll
  };
}
