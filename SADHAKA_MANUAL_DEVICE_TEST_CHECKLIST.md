# SADHAKA — Manual Physical-Device & Browser Test Checklist

**Purpose:** Tracks verification steps that **cannot** run in headless Node.js / pytest because they require a real Android/iOS camera, two devices, a live Firebase inbox, or a desktop browser session.

---

## 1. Camera & Live Pose Tracking (Physical Android / iOS Device)

- [ ] Install dev-client or release build (`npm run android:release` or EAS build) with `EXPO_PUBLIC_BACKEND_API_URL` pointing to your LAN/staging HTTPS backend.
- [ ] Verify camera permission prompt appears cleanly on first launch of `CameraScreen`.
- [ ] Deny camera permission → verify clean permission-denied screen (no crash, no black screen, option to open Settings or use Manual Entry).
- [ ] Grant camera permission → verify MediaPipe BlazePose skeleton overlay renders smoothly at live frame rate.
- [ ] **Push-ups:** Stand facing camera and bend arms → **0 reps**. Assume plank, do 3 clean reps → **3 valid reps**. Do 1 shallow rep → **INCORRECT**. Do 1 hip-sag rep → **HIP SAG cue**. Verify side-profile with occluded far arm counts valid reps accurately.
- [ ] **Squats:** Do 2 clean deep squats → **2 valid reps**. Do 1 shallow `140°` dip → **discarded (0 reps)**.
- [ ] **Plank:** Stand upright → timer stays paused (`ALIGN_BODY`). Hold proper plank 10s → accumulates ~10s. Drop hips (`SAG`) → timer pauses & badge turns red even after >1s accumulated. Resume → timer continues from saved time.
- [ ] **Standing Broad Jump:** Stand behind line → wait for `TAKEOFF_READY` → crouch, jump, land steadily → verify result emitted once. **Measure actual physical tape distance vs app estimate on 5 jumps** to calibrate real-world accuracy.
- [ ] **Video Recording:** Confirm recorded `.mp4` plays back inside `AssessmentResultsScreen` (`TrialVideoPreview`) and local file persists until backend upload confirms `uploaded`.

## 2. Authentication, Recovery & Account Switching (Physical Device + Firebase)

- [ ] Register a new athlete email account online → confirm Firebase user + Firestore `users/{uid}` doc created.
- [ ] Disconnect internet → try signing up → verify explicit offline error (no fake local account created).
- [ ] Disconnect internet → try signing in → verify explicit offline error (no passwordless bypass).
- [ ] Tap **Forgot Password?** on `LoginScreen` → confirm Firebase password-reset email arrives in inbox and resets password cleanly.
- [ ] Confirm `AthleteProfileScreen` shows **unverified** / no fake `'VERIFIED ATHLETE'` badge by default.
- [ ] Open `GovIdentityVerificationScreen` → confirm **PROTOTYPE UI ONLY** notice is shown and no Aadhaar number is stored or submitted.
- [ ] Log in as **Athlete A**, record 1 offline assessment → log out → log in as **Athlete B** → verify Athlete A's pending record is **NOT** visible and **NOT** uploaded under Athlete B.

## 3. Offline Reconnect & Two-Device History Sync

- [ ] **Device A:** Enable Airplane Mode → complete 1 manual assessment and 1 camera assessment → close & reopen app → verify both appear as pending in History.
- [ ] **Device A:** Re-enable Wi-Fi / Mobile Data → confirm automatic reconnection sync pushes both records to backend (`syncStatus='synced'`, zero duplicates on repeated app foregrounding).
- [ ] **Device B:** Sign in with the **same athlete account** → pull/launch → verify both assessments from Device A appear in History with correct scores and video playback status.
- [ ] **Device B:** Complete 1 offline assessment → reconnect → verify Device A's history is preserved and Device B's pending row syncs without duplicating or overwriting pending local rows.

## 4. Coach & Admin Web Dashboards (Desktop Browser)

- [ ] Open `http://localhost:8000/coach/` → confirm **Coach Login overlay** appears (no auto-login, no coach switcher dropdown).
- [ ] Sign in with a valid coach JWT account → verify overview KPIs, trends, roster, athlete detail, recommendations, and feedback load with zero console errors.
- [ ] Play an uploaded assessment video in Coach Dashboard → confirm playback works with HTTP 206 seeking and closes cleanly.
- [ ] Open `http://localhost:8000/admin/` → confirm **Admin Login overlay** appears.
- [ ] Sign in with a valid admin JWT account → create a test coach (password >= 8 chars), suspend/reactivate an athlete, update a system setting, reload server, and verify **both status and setting persisted in the database**.
- [ ] Click each CSV export button → confirm file downloads cleanly with authenticated Bearer header (no `401`) and spreadsheet formula strings remain quoted.
