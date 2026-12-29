# Google Sign-In Research — Guy's Games

> **Card:** `t_bb07e380@deckless-games` — Research: Google Sign-In for Nuxt + PocketBase auth
> **Author:** Oracle
> **Date:** 2026-12-28

---

## TL;DR — Recommended Approach

**Use PocketBase's built-in OAuth2 (the "All-in-one" popup flow) directly from the client-side PocketBase SDK.** Do NOT add `nuxt-auth-utils` or `@sidebase/nuxt-auth` — PocketBase already handles the full Google OAuth2 dance (popup, token exchange, user creation, account linking) and your existing `useAuth()` composable already manages the auth cookie. Adding a second auth module would create a parallel session system for no benefit.

**Complexity:** ~30 lines of new code + Google Cloud Console setup + PocketBase admin config. No new npm packages.

---

## 1. PocketBase's Built-in OAuth2 Support

### What PocketBase offers out of the box

PocketBase has **native OAuth2 support** for 14+ providers including Google, GitHub, Microsoft, Apple, GitLab, Discord, Spotify, Twitch, and more. No plugins or extensions needed.

**How it's configured:**
- PocketBase Admin UI → Collections → `users` → Edit (⚙️) → Options → OAuth2
- Enable the Google provider
- Paste Client ID + Client Secret from Google Cloud Console
- Set redirect URL: `https://yourdomain.com/api/oauth2-redirect` (PB's built-in handler)

**What PocketBase handles automatically:**
1. Opens a popup window with Google's sign-in page
2. User authenticates with Google
3. Google redirects back to PB's `/api/oauth2-redirect`
4. PB exchanges the auth code for tokens (using the client secret stored server-side — never exposed to browser)
5. PB creates a new user OR links to an existing user with the same email
6. PB returns a PB auth token + user record
7. The popup closes and the SDK receives the auth data via a one-off realtime subscription

### Two flows available

| Flow | Method | When to use |
|------|--------|-------------|
| **All-in-one (recommended)** | `pb.collection('users').authWithOAuth2({ provider: 'google' })` | Client-side SPA/PWA — our use case. Opens popup, handles everything in one call. |
| **Manual code exchange** | `listAuthMethods()` → `authWithOAuth2Code()` | Server-side SSR where you need to control the redirect. More complex. |

For Guy's Games (Nuxt 4 PWA with PocketBase), the **All-in-one flow** is the correct choice.

### What PB returns after OAuth2

```ts
const authData = await pb.collection('users').authWithOAuth2({ provider: 'google' })
// authData = {
//   token: string,        // PB JWT auth token
//   record: UserRecord,   // the user record (id, email, name, avatarURL, etc.)
//   meta: {
//     id: string,         // Google user ID
//     email: string,
//     name: string,
//     avatarURL: string,  // Google profile photo
//     accessToken: string, // Google access token (short-lived)
//     refreshToken?: string, // Only if `access_type=offline` + `prompt=consent` requested
//   }
// }
```

### Account linking (new users vs returning users)

- **New user (no matching email):** PB auto-creates a user record in the `users` collection, populated with Google's name/email/avatar.
- **Returning user (email matches existing):** PB auto-links the Google OAuth2 to the existing account. No duplicate accounts.
- **OAuth2-only user:** If a user only ever signs in via Google, they'll have no password set. They can set one later via PB's password reset flow if needed.

---

## 2. Nuxt Auth Patterns (and why none of them are needed here)

### Option A: `nuxt-auth-utils` (by Atinux / Nuxt team)

- **What it is:** Lightweight session management with encrypted cookies + OAuth helpers for 60+ providers.
- **How it works:** Server-side OAuth redirect flow. Creates `/auth/google` route that redirects to Google, then handles callback at `/auth/google/callback`.
- **Session storage:** Encrypted cookie session managed by `nuxt-auth-utils`, separate from PocketBase.
- **Problem for us:** This would create a **parallel session system** alongside PocketBase. You'd have two auth tokens, two session stores, and no clean way to bridge them. It's designed for apps that don't already have a backend auth system.

### Option B: `@sidebase/nuxt-auth`

- **What it is:** NextAuth ported to Nuxt. Full-featured auth module with 60+ OAuth providers, adapters, JWT management.
- **Problem for us:** Same as above — it's a complete auth system designed to be THE auth layer. Layering it on top of PocketBase means managing two auth systems. Also pins `next-auth@~4.21.1` (known version pinning issue).

### Option C: Custom server-side OAuth (manual code exchange)

- **What it is:** Implement the OAuth2 redirect flow in Nuxt server routes (`/api/auth/google` → Google → `/api/auth/callback/google` → exchange code with PB).
- **Problem for us:** More code, more moving parts, SSR complexity. The PocketBase popup flow does the same thing in one line.

### Option D: PocketBase SDK `authWithOAuth2` (RECOMMENDED)

- **What it is:** Use the PocketBase JS SDK's built-in OAuth2 method directly in the browser.
- **Why this wins:**
  - Already have `useAuth()` composable wrapping PB auth
  - Already have PB SDK wired as a Nuxt plugin (`$pb`)
  - Already have `pb_auth` cookie management
  - PocketBase handles user creation, account linking, token management
  - One auth system, one source of truth
  - ~10 lines of code to add to `useAuth()`
  - Zero new npm packages

---

## 3. Integration Plan — How to Wire It

### Step 1: Google Cloud Console Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a project (or use existing)
3. Go to **APIs & Services → OAuth consent screen**
   - Choose **External** (unless you have a Google Workspace org)
   - Fill in app name, user support email, developer contact
   - Scopes: `email`, `profile` (default, no need to add more)
   - Add test users (required while app is in "Testing" mode)
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**
   - Application type: **Web application**
   - Name: `Guy's Games`
   - Authorized JavaScript origins: `http://127.0.0.1:8090` (dev) + `https://yourdomain.com` (prod)
   - Authorized redirect URIs: `http://127.0.0.1:8090/api/oauth2-redirect` (dev) + `https://yourdomain.com/api/oauth2-redirect` (prod)
5. Copy **Client ID** and **Client Secret**

### Step 2: PocketBase Admin Config

1. Open PocketBase admin: `http://127.0.0.1:8090/_/`
2. Go to **Collections → users → Edit (⚙️) → Options → OAuth2**
3. Enable **Google** provider
4. Paste Client ID + Client Secret
5. Save

### Step 3: Add `loginWithGoogle()` to `useAuth()`

```ts
// In layers/core/app/composables/useAuth.ts — add to the AuthState interface:
loginWithGoogle: () => Promise<AuthUser>

// Implementation:
async function loginWithGoogle(): Promise<AuthUser> {
  if (import.meta.server) throw new Error('OAuth2 is client-side only')
  const pb = (useNuxtApp() as any).$pb
  const authData = await pb.collection('users').authWithOAuth2({ provider: 'google' })
  // authData.token is the PB auth token; we need to write it to the cookie
  // so our existing SSR cookie-based flow picks it up
  const cookieValue = JSON.stringify({
    token: authData.token,
    record: authData.record
  })
  document.cookie = `pb_auth=${encodeURIComponent(cookieValue)}; path=/; max-age=2592000; SameSite=Lax`
  user.value = userFromAuthCookie(
    parsePbAuthCookie(cookieValue),
    useRuntimeConfig().public.pocketbaseUrl
  )
  return user.value!
}
```

### Step 4: Add "Sign in with Google" button to login page

```vue
<!-- In app/pages/login.vue — add below the SIGN IN button: -->
<UButton
  class="gg-auth__google font-pixel"
  data-google-signin
  :ui="{ base: BTN_SECONDARY }"
  label="SIGN IN WITH GOOGLE"
  :disabled="pending"
  @click="googleSignIn"
/>

<script setup>
async function googleSignIn() {
  try {
    pending.value = true
    error.value = ''
    await loginWithGoogle()
    await navigateTo(redirectTarget.value)
  } catch (err) {
    error.value = authErrorMessage(err, 'Google sign-in failed. Try again.')
  } finally {
    pending.value = false
  }
}
</script>
```

### Step 5: Handle PWA popup quirks

Since Guy's Games is a PWA, there are known popup issues on iOS Safari:

```ts
// If popup is blocked (especially on iOS PWA), use a custom urlCallback:
async function loginWithGoogle(): Promise<AuthUser> {
  if (import.meta.server) throw new Error('OAuth2 is client-side only')
  const pb = (useNuxtApp() as any).$pb

  // Detect if we're in a standalone PWA (iOS) — popups don't work there
  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as any).standalone

  if (isStandalone) {
    // In PWA standalone mode, redirect in-place instead of popup
    const authMethods = await pb.collection('users').listAuthMethods()
    const google = authMethods.oauth2?.providers?.find((p: any) => p.name === 'google')
    if (!google) throw new Error('Google OAuth not configured')
    // Store state for verification on return
    localStorage.setItem('oauth2_provider', JSON.stringify(google))
    const redirectURL = `${window.location.origin}/api/oauth2-redirect`
    window.location.href = google.authUrl + redirectURL
    return // page will reload after redirect
  }

  // Desktop / regular browser: use the popup flow
  const authData = await pb.collection('users').authWithOAuth2({ provider: 'google' })
  // ... (same cookie write as above)
}
```

### Files to create/modify

| File | Change |
|------|--------|
| `layers/core/app/composables/useAuth.ts` | Add `loginWithGoogle()` method |
| `app/pages/login.vue` | Add "Sign in with Google" button |
| `app/pages/register.vue` | Add "Sign up with Google" button (same flow — PB auto-creates user) |
| `.env` / `.env.example` | No new env vars needed (PB stores Google keys in its DB, not env) |
| `nuxt.config.ts` | No changes needed |
| `package.json` | No new packages |

---

## 4. Token Handling

### What tokens are involved

| Token | Where it lives | Lifetime | Purpose |
|-------|---------------|----------|---------|
| **PB auth token** | `pb_auth` cookie + PB SDK `authStore` | 24h (auto-refreshed) | API calls to PocketBase |
| **Google access token** | PB server-side (in `meta.accessToken`) | ~1h | PB uses it to fetch user profile |
| **Google refresh token** | Only if explicitly requested | Long-lived | PB uses it to get new access tokens |
| **PB refresh** | Automatic via SDK | 24h sliding | PB SDK auto-refreshes before expiry |

### Key points

- **You never handle Google tokens directly.** PocketBase exchanges the OAuth code for tokens server-side. Your app only sees the PB auth token.
- **PB auth tokens auto-refresh.** The SDK calls `authRefresh()` automatically before the token expires.
- **If you need the Google access token** (e.g., to call Google APIs on the user's behalf), it's in `authData.meta.accessToken` right after `authWithOAuth2()`. Store it server-side — don't write it to cookies.
- **Refresh tokens from Google** are only returned if you add `access_type=offline` and `prompt=consent` to the auth URL. For a simple sign-in, you don't need them.

---

## 5. Security Considerations

### CSRF Protection

- **Built-in:** PocketBase's OAuth2 flow uses PKCE (Proof Key for Code Exchange) automatically. The SDK generates a `codeVerifier` and the `state` parameter is verified on redirect.
- **No action needed** — the SDK handles this.

### Redirect URI Validation

- **Critical:** The redirect URI registered in Google Cloud Console must EXACTLY match what PocketBase expects.
- PB's default: `https://yourdomain.com/api/oauth2-redirect`
- Local dev: `http://127.0.0.1:8090/api/oauth2-redirect`
- **Gotcha:** `localhost` and `127.0.0.1` are NOT interchangeable. Use `127.0.0.1` (Google requires it for local dev).

### Scopes

- **Minimal scopes recommended:** Just `email` and `profile` (the defaults).
- Don't request unnecessary scopes — it triggers additional Google review requirements.
- If you later need Google Drive or Calendar access, those require separate OAuth consent screening.

### Client Secret Security

- The Google Client Secret lives in the PocketBase database (encrypted). It is NEVER sent to the browser.
- Do NOT put the client secret in `.env` or `nuxt.config.ts` — PocketBase stores it in its own admin settings.

### PWA-Specific

- **iOS PWA:** Popups are blocked in standalone mode. Use `window.location.href` redirect instead (see Step 5 above).
- **Android PWA:** Custom tabs work well with the popup flow.
- **Safari desktop:** May block popups if the click handler uses `async/await`. The PB docs recommend calling `authWithOAuth2` synchronously (without `await` before the call).

### Cookie Security

- The existing `pb_auth` cookie should have: `SameSite=Lax`, `Secure` (in production), `HttpOnly` (when written by server routes).
- For the OAuth flow, the cookie is initially set client-side after popup closes. The server route should re-set it with `HttpOnly` on the next API call.

### Unverified Google Apps

- While your Google OAuth app is in "Testing" mode, only explicitly added test users can sign in.
- To go public, you must submit for Google verification (takes days/weeks, requires a privacy policy).
- For development and soft launch, testing mode is fine.

---

## 6. Cost

### Google OAuth2 / Sign-In

| Item | Cost |
|------|------|
| Google OAuth2 API | **Free** |
| Google Sign-In (authentication) | **Free** — no per-user charge |
| Google Cloud project | **Free** — no billing account required for OAuth |
| Quotas | 10,000 new user authorizations per 24h (default). Request increase if needed. |
| Google verification (to go public) | **Free** but requires privacy policy + terms of service |

### PocketBase

| Item | Cost |
|------|------|
| PocketBase OAuth2 | **Free** — built into PocketBase |
| Self-hosted PB | Free (single binary) |
| PocketHost.io (if using) | Free tier available |

### Total cost: $0

Google Sign-In is completely free. No per-login fees, no monthly charges, no billing account required. The only cost is your time to set it up.

### Quotas & Limits

| Limit | Default | Action if exceeded |
|-------|---------|-------------------|
| New user sign-ups via OAuth | 10,000 / 24h sliding window | Request quota increase in Google Cloud Console |
| OAuth token grants | Varies by app history | Google auto-scales for legitimate apps |
| Google API calls (userinfo) | Covered by PB's token exchange | Not billed to you |

---

## 7. Implementation Complexity

### Effort estimate

| Task | Time | Lines of code |
|------|------|---------------|
| Google Cloud Console setup | 15 min | 0 |
| PocketBase admin config | 5 min | 0 |
| Add `loginWithGoogle()` to useAuth | 15 min | ~20 |
| Add button to login.vue | 10 min | ~15 |
| Add button to register.vue | 5 min | ~5 |
| PWA standalone handling | 15 min | ~15 |
| Testing | 20 min | 0 |
| **Total** | **~85 min** | **~55 lines** |

### Complexity rating: LOW

This is one of the simplest auth features to add because PocketBase does 90% of the work. The hardest part is the Google Cloud Console setup (clicking through the UI).

---

## 8. Gotchas & Pitfalls

### 1. Popup blocking on Safari / iOS
- **Problem:** Safari blocks `window.open()` inside `async` handlers.
- **Fix:** Call `authWithOAuth2()` synchronously (no `await` before it), or use the `urlCallback` option to control how the URL is opened.
- **iOS PWA:** Popups don't work at all in standalone mode. Use `window.location.href` redirect.

### 2. `localhost` vs `127.0.0.1`
- Google rejects `localhost` as a redirect URI for local dev. Use `127.0.0.1:8090`.

### 3. PocketBase v0.23+ moved OAuth2 config
- OAuth2 settings are no longer in Settings → Auth Providers.
- They're now under **Collections → {auth collection} → Edit → Options → OAuth2**.

### 4. Google "Testing" mode limits
- Only test users can sign in while the app is in Testing mode.
- To allow anyone to sign in, submit for verification (requires privacy policy URL + terms of service).

### 5. Account linking by email
- If a user registers with email first, then tries Google sign-in with the same email, PB auto-links them.
- If the Google email is different from the registered email, it creates a NEW account.
- **Decision:** This is the correct default behavior. Don't try to manually link accounts.

### 6. Avatar conflicts
- Google provides an avatar URL. PB stores it in the user record.
- If the user later uploads a custom avatar (your existing `uploadAvatar()`), it overwrites the Google one.
- This is fine — custom avatar takes priority.

### 7. SSR + OAuth
- PocketBase's popup OAuth flow is client-side only. It cannot run during SSR.
- Always guard with `if (import.meta.server) throw new Error(...)`.
- The button click handler only runs in the browser, so this is naturally safe.

### 8. Cookie sync after popup
- After the popup closes and PB returns the auth token, you need to:
  1. Write the `pb_auth` cookie so SSR picks it up on next page load
  2. Update the client-side `useAuth()` reactive state
  3. Sync the PB SDK's `authStore` so subsequent API calls use the new token
- This is the same pattern as your existing `login()` method — just copy it.

---

## 9. Alternative: `nuxt-auth-utils` + PocketBase (NOT recommended but documented)

If you ever wanted the Google OAuth to go through Nuxt server routes instead of the PB popup, here's the shape:

```ts
// server/routes/auth/google.get.ts
export default defineOAuthGoogleEventHandler({
  async onSuccess(event, { user, tokens }) {
    // user = Google profile { email, name, picture }
    // tokens = Google tokens { access_token, refresh_token, id_token }

    // Exchange Google identity for a PB auth token:
    // 1. Look up or create user in PB via admin SDK
    // 2. Set PB auth cookie
    // 3. Redirect to app

    await setUserSession(event, { user: { googleId: user.id, email: user.email } })
    return sendRedirect(event, '/')
  }
})
```

**Why not this:**
- Duplicates auth logic (Google→PB user mapping has to be reimplemented)
- Two session systems running in parallel
- More code to maintain
- PB already does all of this natively

**When this would make sense:**
- If you needed server-side access to the Google token at login time (e.g., to call Google APIs during sign-in)
- If you were using a different backend that doesn't have native OAuth

---

## 10. Summary & Decision

| Criterion | PocketBase OAuth2 (recommended) | nuxt-auth-utils | @sidebase/nuxt-auth |
|-----------|-------------------------------|-----------------|---------------------|
| New packages | 0 | 1 | 2 (+ next-auth pin) |
| New server routes | 0 | 1 | 1 + catch-all |
| Auth systems | 1 (PB) | 2 (PB + auth-utils) | 2 (PB + sidebase) |
| Lines of code | ~55 | ~120 | ~150 |
| PWA compatible | Yes (with standalone handling) | Yes | Yes |
| SSR safe | Yes (client-only guard) | Yes (server-side) | Yes (server-side) |
| Account linking | Built into PB | Manual | Manual |
| Cost | $0 | $0 | $0 |
| Complexity | Low | Medium | Medium-High |

**Decision:** Use PocketBase's native `authWithOAuth2({ provider: 'google' })` in the existing `useAuth()` composable. No new packages, no new server routes, no parallel auth system.

---

## References

- [PocketBase OAuth2 Authentication Docs](https://pocketbase.io/docs/authentication/#authenticate-with-oauth2)
- [Google Cloud OAuth2 Setup](https://console.cloud.google.com/apis/credentials)
- [PocketBase + Nuxt SSR Discussion #6404](https://github.com/pocketbase/pocketbase/discussions/6404)
- [PocketBase iOS PWA OAuth Issue #2429](https://github.com/pocketbase/pocketbase/discussions/2429)
- [nuxt-auth-utils Module](https://nuxt.com/modules/auth-utils)
- [Pocketvue (PocketBase + Nuxt 4 starter)](https://github.com/fayazara/pocketvue) — reference implementation with Google OAuth
