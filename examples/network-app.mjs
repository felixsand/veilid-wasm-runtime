// SPDX-License-Identifier: MPL-2.0
import * as runtime from './runtime-entry.mjs';
import { jsonCodec } from './codec.mjs';
import { createNetworkSession } from './network-session.mjs';

const $ = (id) => document.getElementById(id);
let session = null;
let connected = false;
let busy = false;
let published = false;
let retrieved = false;
let generation = 0;
let watchCount = 0;
const notices = [];

function show(id, text) {
  $(id).textContent = text;
}

function controls() {
  const role = $('role').value;
  $('role').disabled = !!session || busy;
  $('publisher').hidden = role !== 'publisher';
  $('reader').hidden = role !== 'reader';
  $('connect').disabled = connected || busy;
  $('stop').disabled = !session || busy;
  $('publish').disabled = busy || !connected || published;
  $('update').disabled = busy || !connected || !published;
  $('read').disabled = busy || !connected;
  $('watch').disabled = busy || !connected || !retrieved;
  $('capability-in').readOnly = retrieved || busy;
}

async function run(operation) {
  if (busy) return;
  busy = true;
  controls();
  try {
    await operation();
  } catch (error) {
    show('status', 'Operation failed: ' + runtime.publicError(error).message);
  } finally {
    busy = false;
    controls();
  }
}

function appendNotice(line) {
  notices.push(new Date().toISOString() + ' ' + line);
  if (notices.length > 30) notices.shift();
  show('notifications', notices.join('\n\n'));
}

function receiveNotice(notice, token) {
  if (token !== generation) return;
  if (notice.kind === 'watch-ended') {
    show('watch-status', 'Watch ended. Register again before testing another update.');
    appendNotice('Native watch ended.');
    return;
  }
  if (notice.kind !== 'watch-change') {
    appendNotice('Native change without a watch association; not counted as watch evidence.');
    return;
  }

  watchCount++;
  $('notifications').dataset.watchCount = String(watchCount);
  $('notifications').dataset.lastSequence = String(notice.sequence ?? '');
  let value = 'No value bytes in notification; retrieve explicitly after observing the event.';
  if (notice.bytes) {
    try {
      value = JSON.stringify(
        JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(notice.bytes)),
      );
    } catch {
      value = 'Notification contains undecodable value bytes.';
    }
  }
  show('watch-status', 'Native watch notifications received: ' + watchCount);
  appendNotice(
    'ValueChange · sequence ' +
      (notice.sequence ?? 'not supplied') +
      ' · remaining count ' +
      notice.count +
      '\n' +
      value,
  );
}

$('role').addEventListener('change', controls);
$('connect').addEventListener('click', () =>
  run(async () => {
    if (!session) {
      const token = ++generation;
      session = createNetworkSession(runtime, jsonCodec, $('role').value, {
        progress: (message) => show('status', message),
        onNotice: (notice) => receiveNotice(notice, token),
      });
    }
    await session.connect();
    connected = true;
    show('status', 'Public Internet routing ready. This is not a DHT delivery guarantee.');
  }),
);

$('publish').addEventListener('click', () =>
  run(async () => {
    show('status', 'Publishing initial revision; waiting for SDK-local confirmation…');
    const result = await session.publish();
    $('capability-out').value = result.recordKey;
    published = true;
    show(
      'publication',
      JSON.stringify({ revision: result.revision, confirmation: result.outcome }, null, 2),
    );
    show(
      'status',
      'Initial publication confirmed locally. Transfer the read capability to the Reader.',
    );
  }),
);

$('update').addEventListener('click', () =>
  run(async () => {
    show('status', 'Publishing next revision…');
    const result = await session.update();
    show(
      'publication',
      JSON.stringify({ revision: result.revision, confirmation: 'SDK-local' }, null, 2),
    );
    show('status', 'Update confirmed locally. Check the Reader for a native watch notification.');
  }),
);

$('read').addEventListener('click', () =>
  run(async () => {
    show('status', 'Retrieving DHT value with forced network refresh…');
    const result = await session.read($('capability-in').value.trim());
    retrieved = result !== null;
    show(
      'retrieval',
      result
        ? JSON.stringify({ value: result.value, sequence: result.seq }, null, 2)
        : 'No value returned yet. Retry retrieval.',
    );
    show(
      'status',
      'Retrieval completed. A cached result alone is not proof of fresh remote delivery.',
    );
  }),
);

$('watch').addEventListener('click', () =>
  run(async () => {
    show('status', 'Requesting native watch…');
    const previousCount = watchCount;
    const accepted = await session.watch();
    if (watchCount === previousCount) {
      show(
        'watch-status',
        accepted
          ? 'Watch requested; remote reconciliation is pending. Wait for a native notification.'
          : 'Watch not active. Retry registration.',
      );
    }
    show('status', 'Watch request finished.');
  }),
);

$('stop').addEventListener('click', () =>
  run(async () => {
    const { closeWarning } = await session.stop();
    generation++;
    session = null;
    connected = published = retrieved = false;
    watchCount = 0;
    delete $('notifications').dataset.watchCount;
    delete $('notifications').dataset.lastSequence;
    notices.length = 0;
    $('capability-out').value = '';
    $('capability-in').value = '';
    show('publication', 'No publication yet.');
    show('retrieval', 'No retrieval yet.');
    show('watch-status', 'Watch not requested.');
    show('notifications', 'No native watch notifications yet.');
    show(
      'status',
      'Peer stopped. Remote DHT copies may remain.' +
        (closeWarning ? ' Record cleanup reported a warning; native shutdown succeeded.' : ''),
    );
  }),
);

controls();
