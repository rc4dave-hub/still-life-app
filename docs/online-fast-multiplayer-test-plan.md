# Online-fast multiplayer validation plan

Run this against a deployment built from the `Online-fast` branch. Keep the test clients on separate devices where possible.

## Automated checks

The `Validate Online-fast` GitHub Actions workflow runs:

- `npm run typecheck`
- `npm test`
- `npm run lint`
- `npm run build`

The workflow reconciles the npm lockfile before installing dependencies. Review the exported `online-fast-package-lock` artifact and commit any resulting lockfile update to `Online-fast`.

## Manual multiplayer matrix

| Scenario | Setup | Pass criteria |
| --- | --- | --- |
| Two devices, same Wi-Fi | One host and one client | Join, start, move, use actions, and finish a round without stuck inputs or stale snapshots. |
| Two devices, different networks | Host on Wi-Fi; client on cellular or another Wi-Fi | Both peers connect; gameplay remains responsive; no repeated reconnect loop. |
| Three or more players | One host and at least two clients | Every admitted player receives current snapshots; one client's disconnect does not stall others. |
| Private room | Host enables a password; try wrong then correct password | Wrong password is denied; correct password joins; denied peer cannot send gameplay input. |
| Background and resume | Background a client app for 10–20 seconds, then resume | Client recovers or clearly reports host loss; no permanently stale connection after returning. |
| Host background and resume | Background the host, then resume | Clients recover when possible; host state does not silently diverge. |
| Network transition | Switch a client from Wi-Fi to cellular during a round | Peer reconnects or shows a clear disconnect; the rest of the room continues. |

For each run, record device/browser, network type, player count, observed RTT, selected ICE candidate type (`host`, `srflx`, or `relay`), and any reconnects.

## TURN validation

Without `TURN_URLS` and `TURN_SHARED_SECRET`, the app intentionally uses STUN/direct ICE only. To validate relay fallback, configure coturn REST credentials as server-side environment variables, redeploy the signaling service, and repeat the different-network and network-transition cases. Confirm at least one peer reports candidate type `relay` when direct connectivity is blocked.

Do not put the coturn shared secret or long-lived TURN credentials in the client bundle, repository, or test report.
