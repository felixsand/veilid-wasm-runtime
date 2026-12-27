// SPDX-License-Identifier: MPL-2.0
import type { Configuration, Sdk } from './types.js';

/** Return upstream configuration with a stable namespace and supported overrides. */
export function makeConfig(
  client: Sdk['veilidClient'],
  namespace: string,
  overrides: Configuration = {},
) {
  const config = client.defaultConfig();
  config.programName = overrides.programName ?? config.programName;
  config.namespace = namespace;
  if (Array.isArray(overrides.bootstrap) && overrides.bootstrap.length) {
    if (!overrides.bootstrap.every((v) => typeof v === 'string' && v.length > 0))
      throw new Error('Invalid bootstrap configuration.');
    config.network.routingTable.bootstrap = [...overrides.bootstrap];
  }
  if (overrides.maxConnections !== undefined)
    config.network.maxConnections = overrides.maxConnections;
  const transport = overrides.transport ?? 'auto';
  if (!['auto', 'wss', 'webtransport'].includes(transport))
    throw new Error('Invalid diagnostic transport mode.');
  if (transport !== 'auto') {
    const p = config.network.protocol;
    p.ws.connect = false;
    p.wss!.connect = transport === 'wss';
    p.webtransport!.connect = transport === 'webtransport';
    config.network.routingTable.bootstrapProtocols = [transport === 'wss' ? 'WSS' : 'WTS'];
  }
  // Use the SDK's default concurrency budget. Application schedulers
  // bound costly scans/reads instead of starving foreground operations.
  return config;
}
