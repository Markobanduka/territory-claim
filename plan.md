# Implementation plan

Approved 2026-12-29.

A walking game that paints your real-world map. A 20 m wide brush follows the player, and only
ground they have never covered earns points. The riskiest part comes first: if a locked phone
can't record a walk reliably, nothing else matters. Each phase ends with a check that must pass
before the next begins.

## Phases

### Phase 0: Get it on a phone
- Commit the current work.
- Set up Expo cloud builds and install our own Android build on the phone.
- **Check:** email and Google sign-in work, the player stays signed in after a restart, and guests don't.

### Phase 0.5: Player on the map (brought forward from Phases 1 and 3)
- Ask for location after sign-in or guest entry, covering refused, approximate-only and switched-off location.
- Show a tilted 3D paper city with Brush in a true-to-scale 20 m circle. Drag turns the map, pinch zooms, and the camera always follows the player.
- Nothing is recorded or painted yet.
- **Check:** on the phone, the prompt appears, Brush stands in the right place, follows a short walk, and the map moves smoothly.

### Phase 1: Walk recorder
- Add Start/Stop and Android's ongoing "recording" notification.
- Save every GPS reading to SQLite before any processing, in a separate database per account. Guests use memory only.
- Detect an interrupted walk on reopening and offer to resume.
- Show recording details on a plain debug screen for now.
- **Check:** an hour's walk, locked and in airplane mode, has no unexplained gaps. A restart mid-walk loses nothing already recorded.

### Phase 2: Painting engine
- Build it as standalone code with no screen or phone dependencies, using `clipper2-ts`.
- Store the map in squares a few hundred metres wide.
- Tune these starting values on recorded walks:

| Rule | Starting value |
|---|---|
| Ignore readings less accurate than | 25 m |
| Treat as standing still | under 3 m of movement |
| Join a gap if | under 60 s and at a walkable speed |
| Pause painting | above 20 km/h for 15 s |

- **Check:** automated tests cover repeat streets (0 points), both sides of a wide street, crossing squares, gaps, drift and driving. Real walks look right when replayed.

### Phase 3: Map and walk screens
- Paint and score live in cobalt on the existing map during a walk, then show a summary and walk history.
- Save the surrounding map for offline use.
- **Check:** paint stays smooth on the phone during a long walk, and a saved area works in airplane mode.

### Phase 4: Sync and accounts
- Create the Supabase tables `walks`, `walk_points` and `painted_squares`. Each player can reach only their own rows.
- Upload in the background with retries, add the Wi-Fi-only setting, and restore the map on a new phone.
- Keep the map and tracking available when a sign-in expires, and warn before signing out with unsynced walks.
- Delete raw points after 30 days, and add in-app account deletion.
- **Check:** uploading a walk twice changes nothing, one account can't read another's data, and a fresh install restores the same map and score.

### Phase 5: Hardening
- Add guidance for Android battery savers, crash reporting without location data, and clear states for denied permission or weak GPS.
- Check large text, screen readers, reduced motion and battery use.
- **Check:** the full "Done" list below passes on the phone.

### Phase 6: Google Play
- Set up production Clerk with our own Google credentials, and the paid Supabase plan.
- Add the privacy policy, terms, 13+ rating, store listing and app icon.
- Run Google's closed test, fix what testers find, then publish.

### Later: iPhone
Needs a paid Apple Developer account. Build for iPhone, repeat the Phase 1 and 5 checks, then submit to the App Store.

## Needed from the owner

| When | What |
|---|---|
| Phase 0 | Install the build on the Android phone |
| Phases 1–3 | Real walks, including one wide street and one area with tall buildings |
| Phase 4 | A Supabase account |
| Before Phase 6 | The final app name, a domain name, a Google Play developer account and testers |

The app name also sets the permanent store ID, which can't change after publishing. A placeholder is used until then.

## Product decisions

- **Scope:** personal maps, points, area and walk history. Not in v1: leaderboards, friends, sharing, always-on tracking, cycling, driving, ads, purchases, reminder notifications, tablet layouts, other languages.
- **Movement:** walking and running only.
- **GPS:** filtered and smoothed, never snapped to streets, so both sides of a wide street can be painted.
- **Score:** 1 point per 100 m², always calculated from total painted area, so repeat walks and repeated uploads can't add points.
- **Guests:** progress lives in memory only. It is never saved or uploaded, and it ends when the app closes or the guest signs in.
- **Sync:** over any connection, with a Wi-Fi-only setting. Map downloads use Wi-Fi by default.
- **Expired sign-in:** the map and tracking keep working, and only sync pauses.
- **Privacy:** the painted map is kept permanently, raw GPS points are deleted from the server after 30 days and from the phone once synced, and players can delete their account in the app.
- **Audience:** ages 13+, English only, metric units.
- **Builds:** Expo cloud builds. Android Studio is not used.

## Technical findings behind the plan

- **Permissions:** in `expo-location` 58.0.24, a walk started from the open app needs only "While using the app" access on both platforms, because Android runs a foreground service and iOS uses the location background mode. Don't request "Always".
- **Expo Go:** MapLibre doesn't run in it, and neither does iOS background location. Both need our own build.
- **Painting maths:** `clipper2-ts` 3.0.1 measured a straight 1 km walk at 20,312 m² (exact answer 20,314) and a repeat at 0. After 100 simulated one-hour walks the map took about 0.5 MB. This ran on a PC, so phone speed is unverified.
- **Merging is order-independent,** so two phones on one account can't conflict.
- **Clerk:** a session lifetime other than 7 days needs a paid plan in production. Offline sign-in uses an experimental Clerk feature.
- **Supabase:** free projects pause after a week without activity, so launch needs the paid plan.

## Open risks

1. **GPS accuracy (highest):** between tall buildings the error can be as large as the brush.
2. **Android battery savers:** some phone brands stop background apps.
3. **Uninstalling before syncing** loses those walks.
4. **iPhone:** locked-phone tracking stays untested until there is an Apple account.
5. **Store review:** both stores look closely at location use.
6. **OpenFreeMap** has no uptime guarantee.
7. **Future leaderboards:** v1 trusts the phone's calculation, so social features will need server-side checks.

## Done

All of these work on a real Android phone:

- A one-hour walk, locked and in airplane mode, is recorded in full.
- A restart mid-walk loses nothing already recorded.
- Repeating a street earns 0 points.
- The walk syncs once online, and the map reappears on a new phone.
