# Authentication and account administration

The browser uses one origin for the web app and authentication API. Put both behind the office HTTPS proxy, forward the public origin unchanged, and keep the API and database private. Forward `/api/` to NestJS or use the Next.js auth and account rewrites. Set `INVENTORY_API_ORIGIN` before building the web app if the internal API address differs from the default loopback address. Use the same value when running the build. Avoid logging OIDC callback query strings, cookies and request bodies at the proxy.

## Microsoft Entra ID

1. In the company's tenant, register a single-tenant confidential web application. Register the exact HTTPS redirect URI at `/api/auth/entra/callback` on the public inventory origin.
2. Set `AUTH_PUBLIC_ORIGIN`, `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID` and `ENTRA_CLIENT_SECRET` in protected backend settings. The browser and backend need outbound connectivity to Microsoft for sign-in, discovery and key retrieval. Require TLS and a trusted office certificate. Keep `AUTH_ALLOW_LOOPBACK_HTTP=false`.
3. An administrator provisions each staff account from the account panel using its employee reference, display name and tenant object ID from an authoritative directory source. Verify the mapping before provisioning. New staff receive the employee role. Grant other roles explicitly after provisioning. Provisioning links an existing employee directory record by reference or creates it if absent. Directory imports leave sign-in identity and permissions unchanged.
4. Validate the HTTPS callback and a pilot account in a test tenant, including an unmapped user and a disabled user. Exercise Entra conditional access, proxy logging and cert trust before shared use.

The backend requests `openid profile` via authorization code with PKCE. The library verifies the token signature and protocol claims. The app matches the validated tenant and object IDs against the preprovisioned record. Email, token group claims and display names grant no roles. A cancelled or failed login returns to the web app with a generic message.

## Sessions and access controls

- Sessions expire after 30 minutes. The database holds token hashes. Browsers receive Secure, HttpOnly, SameSite cookies over HTTPS. The short-lived OIDC transaction cookie allows the Microsoft callback and is consumed once. API mutations require the configured Origin as CSRF protection.
- The backend checks session expiry, enabled state, employment status and current roles on each protected request. Logging out revokes the local session. The Microsoft browser session is managed separately by Entra.
- Only a `SUPER_ADMIN` can provision accounts or change another staff account's status and roles. Inventory permissions belong to their later modules and should be denied by default. Accounts marked Leaving or Left lose access immediately, as do accounts where sign-in is disabled. Role or access changes revoke all existing sessions for that account. Enabling the account again requires a new sign-in.
- Audit events store sign-in, sign-out, provisioning and access-change outcomes. Role and status events contain before and after values. They exclude secrets, callback query strings, email and passwords.
- Existing sessions rely on the inventory database and remain active until expiry or local revocation during a Microsoft outage. New staff sign-ins fail safely. Review database and Entra status separately when diagnosing login problems.

| Route                                                           | Access                                                                                        |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `GET /api/auth/methods`                                         | Public sign-in availability flags                                                             |
| `GET /api/auth/entra` and `GET /api/auth/entra/callback`        | Enabled Entra setup and validated callback state                                              |
| `POST /api/auth/emergency` and `POST /api/auth/logout`          | Same-origin request. Emergency access also requires explicit enablement and valid credentials |
| `GET /api/auth/session`                                         | Current session's own account                                                                 |
| `GET /api/admin/accounts?after=<id>`                            | Super admin. Pages of up to 50 accounts                                                       |
| `POST /api/admin/accounts` and `PATCH /api/admin/accounts/<id>` | Super admin and same-origin request                                                           |

## Emergency administration

Create individually named recovery accounts from an authorized server shell. Build the backend first. Use an approved password manager to generate and store a random password of at least 20 characters. Pipe it through protected standard input. For Bash, `read -rs inventory_recovery_password` waits for input with echo disabled. Use a trusted terminal and unset the shell variable afterward.

```sh
read -rs inventory_recovery_password
printf '%s' "$inventory_recovery_password" | npm run auth:emergency -w backend -- create operator-name
unset inventory_recovery_password
```

Set `AUTH_EMERGENCY_ENABLED=true` on the intended instance when granting break-glass access. The endpoint allows at most eight attempts per minute and two concurrent password checks per API process, for the planned single-instance deployment. Configure network-level rate limits before shared use. The application never exposes password hashes or lets the web interface edit emergency accounts.

Use `npm run auth:emergency -w backend -- disable operator-name` to revoke credentials and existing sessions. To replace a credential, provision a new named account, verify it, then disable the old one. Record who ran shell operations in the server's operating records. Application audit records these as system actions. Exercise recovery periodically and handle account custody through IT.

For a synthetic loopback browser check, use `NODE_ENV=development`, `API_HOST=127.0.0.1`, `AUTH_PUBLIC_ORIGIN=http://127.0.0.1:3000` and `AUTH_ALLOW_LOOPBACK_HTTP=true` with a disposable database and synthetic emergency account. Serve both apps on loopback. The backend rejects this mode outside development or when Entra settings are present. Integration tests inject a mock provider through the app factory. The running API has no mock identity endpoint.
