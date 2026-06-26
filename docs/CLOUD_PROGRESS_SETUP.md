# Cloud progress + anonymous identity — setup

The app now gives each device a **silent Appwrite anonymous user** on first
launch (no login screen). That userId:
- lets the backend enforce the daily rep cap per device, and
- lets us back up streaks/progress to the cloud (with local storage as the
  offline-first cache).

Everything below is optional — if you skip it, the app still works fully with
**local** persistence. Cloud sync just activates once the IDs are filled in.

## 1. Enable Anonymous auth (required for the userId)
Appwrite Console → **Auth → Settings** → enable the **Anonymous** login method.
Without this, `createAnonymousSession()` fails, `userId` stays null, and the app
falls back to local-only (no crash).

## 2. Create the progress database + collection
1. **Databases → Create database** → copy its **Database ID**.
2. Inside it, **Create collection** (name it `progress`) → copy its **Collection ID**.
3. In the collection's **Settings**: turn **Document Security ON**.
4. In **Permissions**: add **Create** for role **Users** (lets a device create its
   own doc; read/update/delete are set per-document automatically on create).
5. Add these **Attributes**:
   | Key | Type | Size | Required | Default |
   |---|---|---|---|---|
   | `userId` | String | 64 | yes | — |
   | `current` | Integer | — | no | 0 |
   | `longest` | Integer | — | no | 0 |
   | `lastActiveDate` | String | 16 | no | — |
   | `bestReflexMs` | Integer | — | no | — |
   | `scoreHistory` | String | 8192 | no | — |
   | `activeDays` | String | 8192 | no | — |
   | `gamification` | String | 8192 | no | — |

## 3. Put the IDs in app.json
Fill `expo.extra`:
```json
"appwriteProgressDatabaseId": "<your Database ID>",
"appwriteProgressCollectionId": "<your Collection ID>"
```
Then restart: `npx expo start -c`.

## How it behaves
- On launch: ensure anonymous session → load the user's cloud doc → **merge**
  with local (so neither offline nor cloud progress is lost: latest streak wins,
  longest = max, best reflex = min, longer score history wins) → write the merged
  result back.
- On every progress change: debounced save to the cloud (1.5s).
- Document id = userId, so it's a single doc per device, upserted in place.

## Note on the rep cap (separate collection)
The cost cap lives in the **analyze-rep function** and needs its own
`USAGE_DATABASE_ID` / `USAGE_COLLECTION_ID` env + a usage collection (see the
function README). The anonymous `userId` now flows to the function, so the cap
works as soon as that usage collection exists.
