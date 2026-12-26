# Configuration

> For new integrations, see the [managed API guide](managed-api.md). This guide also documents the compatible 0.1.x advanced API.

`makeConfig(client, namespace, overrides)` starts with upstream defaults and returns a VeilidConfig. It sets namespace, optional program name and supported overrides; it does not start the SDK.

| Option | Default / behavior |
|---|---|
| programName | Upstream default; supply a stable unique application identifier |
| bootstrap | Upstream list unless a nonempty string array is supplied |
| maxConnections | Upstream default; override only after measuring workload |
| transport | auto (preserves upstream configuration); wss or webtransport for diagnostics |

The diagnostic modes restrict connections and bootstrap protocols; a WSS-only mode may fail to start on HTTPS because WSS bootstrap alone does not provide suitable peer connectivity. Prefer auto. Browser limitations are documented in [the upstream SDK README](../vendor/README.md).

Node options: required loadSdk; loadConfig defaults to an empty configuration, acquireLease to no lock, sleep to setTimeout, clock to Date.now, attachTimeout to 90,000 ms, adapterFactory to null, connectionLabel to Veilid, busyMessage to a generic tab warning. The timeout is a readiness polling budget, not cancellation of all underlying SDK calls.

## Browser leases

Pass `acquireLease: (name, options) => browserLease('my-app:' + name, undefined, options)` to prevent same-origin cores with the same lock name from using the namespace concurrently. Without Web Locks browserLease returns null, not an exclusive lock. Foreground acquisition may wait for 5 seconds by default; background acquisition fails immediately if busy. No lock is stolen. A lock remains held if native shutdown fails.

`coordinateBrowserLease(node, { channelName })` configures lease acquisition and returns a channel cleanup function. Release requests are advisory: the base node's yieldIdleLease returns false. Override only if the caller can prove there are no active operations and safely shut down. Use distinct same-origin channel/lock names and do not assume coordination across origins or devices.
