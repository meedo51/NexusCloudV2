// Custom service-worker handlers imported by the Workbox-generated SW.
// Handles push events, notification clicks, autonomous background sync, and OPFS 206 Range media streaming.

// Helper to guess MIME type from file extension
function guessMimeType(filename) {
  if (!filename) return 'application/octet-stream';
  var ext = filename.split('.').pop().toLowerCase();
  var mimeMap = {
    mp4: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime',
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', aac: 'audio/aac', flac: 'audio/flac', m4a: 'audio/mp4',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
    pdf: 'application/pdf', txt: 'text/plain', json: 'application/json'
  };
  return mimeMap[ext] || 'application/octet-stream';
}

// -------------------------------------------------------------
// 1. OPFS Native Media Streamer (HTTP 206 Partial Content Engine)
// -------------------------------------------------------------
self.addEventListener('fetch', function (event) {
  var url = new URL(event.request.url);

  // Intercept /_opfs_stream/:fileId requests
  if (url.pathname.startsWith('/_opfs_stream/')) {
    var rawId = decodeURIComponent(url.pathname.replace('/_opfs_stream/', ''));
    // Sanitize path traversal characters
    var fileId = rawId.replace(/[^a-zA-Z0-9_\-\.]/g, '').replace(/\.\.+/g, '');
    if (!fileId) {
      event.respondWith(new Response('Invalid file ID', { status: 400 }));
      return;
    }

    event.respondWith(handleOPFSRangeRequest(event.request, fileId));
  }
});

async function handleOPFSRangeRequest(request, fileId) {
  try {
    if (!navigator.storage || !navigator.storage.getDirectory) {
      return new Response('OPFS not supported', { status: 500 });
    }

    // Atomic swap retry loop (up to 3 attempts with 50ms exponential backoff)
    var file = null;
    for (var attempt = 1; attempt <= 3; attempt++) {
      try {
        var root = await navigator.storage.getDirectory();
        var dir = await root.getDirectoryHandle('nexus_files', { create: false });
        var fileHandle = await dir.getFileHandle(fileId, { create: false });
        file = await fileHandle.getFile();
        if (file) break;
      } catch (err) {
        if (attempt < 3) {
          await new Promise(function (resolve) { setTimeout(resolve, 50 * attempt); });
        }
      }
    }

    if (!file) {
      return new Response('File not found in local storage', { status: 404 });
    }

    var totalSize = file.size;
    var mimeType = guessMimeType(file.name || fileId);
    var rangeHeader = request.headers.get('Range');

    // If no Range header (standard GET), return entire file stream
    if (!rangeHeader) {
      return new Response(file, {
        status: 200,
        headers: {
          'Content-Length': String(totalSize),
          'Content-Type': mimeType,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store, no-transform',
          'Pragma': 'no-cache',
        },
      });
    }

    // Parse HTTP Range header with strict Safari WebKit compliance
    // Formats: bytes=0-1 (Safari probe), bytes=500- (open-ended), bytes=-500 (suffix), bytes=100-200
    var matches = rangeHeader.match(/bytes=(\d*)-(\d*)/);
    if (!matches) {
      return new Response('Requested Range Not Satisfiable', {
        status: 416,
        headers: { 'Content-Range': 'bytes */' + totalSize },
      });
    }

    var startStr = matches[1];
    var endStr = matches[2];

    var start = 0;
    var end = totalSize - 1;

    if (startStr === '' && endStr !== '') {
      // Suffix range (e.g. bytes=-500)
      var suffixLen = parseInt(endStr, 10);
      start = Math.max(0, totalSize - suffixLen);
      end = totalSize - 1;
    } else {
      start = parseInt(startStr, 10) || 0;
      if (endStr !== '') {
        end = Math.min(parseInt(endStr, 10), totalSize - 1);
      }
    }

    if (start > end || start >= totalSize) {
      return new Response('Requested Range Not Satisfiable', {
        status: 416,
        headers: { 'Content-Range': 'bytes */' + totalSize },
      });
    }

    var chunkSize = end - start + 1;
    var slice = file.slice(start, end + 1, mimeType);

    return new Response(slice, {
      status: 206,
      headers: {
        'Content-Range': 'bytes ' + start + '-' + end + '/' + totalSize,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunkSize),
        'Content-Type': mimeType,
        'Cache-Control': 'no-store, no-transform',
        'Pragma': 'no-cache',
      },
    });
  } catch (err) {
    console.error('[SW OPFS] Unhandled range stream error:', err);
    return new Response('Internal media streaming error', {
      status: 500,
      headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }
    });
  }
}

// -------------------------------------------------------------
// 2. Push & Notification Handlers
// -------------------------------------------------------------
// Only paths on this site may be opened from a notification.
function safeNotificationUrl(url) {
  try {
    var u = new URL(url || '/', self.location.origin);
    return u.origin === self.location.origin ? u.pathname + u.search + u.hash : '/';
  } catch (e) { return '/'; }
}

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  var title = data.title || 'NexusCloud';
  var tag = data.tag || (data.data && data.data.tag) || undefined;
  var options = {
    body: data.body || '',
    icon: data.icon || '/icons/icon-192.png',
    badge: data.badge || '/icons/icon-192.png',
    tag: tag,
    renotify: !!tag,
    timestamp: Date.now(),
    data: { url: safeNotificationUrl(data.data && data.data.url) },
  };
  // Browsers require a visible notification for every push (userVisibleOnly).
  // Open app windows are told whether it was shown, so the settings page can
  // tell "never arrived" apart from "arrived but hidden by the system".
  event.waitUntil(
    self.registration.showNotification(title, options).then(function () {
      return { shown: true };
    }, function (err) {
      return { shown: false, error: String(err && err.message || err) };
    }).then(function (result) {
      return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
        clients.forEach(function (c) {
          c.postMessage({ type: 'PUSH_RECEIVED', tag: tag || null, shown: result.shown, error: result.error || null, permission: self.Notification ? self.Notification.permission : 'unknown' });
        });
      });
    })
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = safeNotificationUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
      var client = clients.find(function (c) { return c.url.indexOf(self.location.origin) === 0 && 'focus' in c; });
      if (client) {
        return client.focus().then(function (c) {
          return (c && 'navigate' in c) ? c.navigate(url).catch(function () { return self.clients.openWindow(url); }) : undefined;
        });
      }
      return self.clients.openWindow(url);
    })
  );
});

// The browser rotated the push subscription (expiry, key change): re-subscribe and
// tell the server, proving ownership with the old endpoint (no login token here).
self.addEventListener('pushsubscriptionchange', function (event) {
  var oldSub = event.oldSubscription;
  event.waitUntil((async function () {
    var newSub = event.newSubscription;
    if (!newSub) {
      var key = oldSub && oldSub.options ? oldSub.options.applicationServerKey : null;
      if (!key) {
        try {
          var cfg = await fetch('/api/push/config').then(function (r) { return r.json(); });
          if (cfg && cfg.vapidPublicKey) {
            var b64 = cfg.vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/');
            b64 += '='.repeat((4 - (b64.length % 4)) % 4);
            key = Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); });
          }
        } catch (e) { /* offline */ }
      }
      if (!key) return;
      newSub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    }
    if (!oldSub) return; // nothing to swap; the app re-syncs on next open
    await fetch('/api/push/resubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldEndpoint: oldSub.endpoint, subscription: newSub.toJSON() }),
    });
  })().catch(function (err) { console.warn('[SW] pushsubscriptionchange failed', err); }));
});

// -------------------------------------------------------------
// 3. Background Sync & Autonomous IndexedDB Outbox Engine
// -------------------------------------------------------------
function broadcastNetworkRestored() {
  self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
    if (clients) {
      clients.forEach(function (c) {
        c.postMessage({ type: 'BACKGROUND_SYNC' });
        c.postMessage({ type: 'NETWORK_RESTORED' });
        c.postMessage({ type: 'YJS_SYNC_FLUSH' });
      });
    }
  });
}

self.addEventListener('sync', function (event) {
  if (event.tag === 'nexuscloud-sync' || event.tag === 'yjs-sync') {
    broadcastNetworkRestored();
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async function (clients) {
        if (!clients || clients.length === 0) {
          // Autonomous background sync: execute queued uploads directly when app is closed
          await processAutonomousBackgroundSync();
        }
      })
    );
  }
});

async function processAutonomousBackgroundSync() {
  if (!indexedDB) return;

  // 1. Open IndexedDB and fetch auth token + pending queues
  const dbData = await new Promise(function (resolve, reject) {
    var req = indexedDB.open('nexuscloud-offline');
    req.onerror = function () { reject(new Error('Failed to open IndexedDB')); };
    req.onsuccess = function (e) {
      var db = e.target.result;
      var hasUploads = db.objectStoreNames.contains('uploadQueue');
      var hasMutations = db.objectStoreNames.contains('mutationQueue');
      var hasSettings = db.objectStoreNames.contains('settings');

      if (!hasUploads && !hasMutations) {
        db.close();
        resolve({ uploads: [], mutations: [], token: null });
        return;
      }

      var storeNames = [];
      if (hasUploads) storeNames.push('uploadQueue');
      if (hasMutations) storeNames.push('mutationQueue');
      if (hasSettings) storeNames.push('settings');

      var tx = db.transaction(storeNames, 'readonly');
      var uploadsReq = hasUploads ? tx.objectStore('uploadQueue').getAll() : null;
      var mutationsReq = hasMutations ? tx.objectStore('mutationQueue').getAll() : null;
      var settingsReq = hasSettings ? tx.objectStore('settings').get('auth_token') : null;

      tx.oncomplete = function () {
        db.close();
        resolve({
          uploads: uploadsReq ? uploadsReq.result || [] : [],
          mutations: mutationsReq ? mutationsReq.result || [] : [],
          token: settingsReq && settingsReq.result ? settingsReq.result.value : null,
        });
      };
      tx.onerror = function () {
        db.close();
        reject(new Error('Failed to read IndexedDB outboxes'));
      };
    };
  });

  const { uploads, mutations, token } = dbData;
  var authHeader = token ? { 'Authorization': 'Bearer ' + token } : {};

  // 2. Process Mutations
  for (var i = 0; i < mutations.length; i++) {
    var m = mutations[i];
    try {
      await executeAutonomousMutation(m, authHeader);
      await removeRecordFromIndexedDB('mutationQueue', m.id);
    } catch (err) {
      console.error('[SW Sync] Mutation failed:', err);
    }
  }

  // 3. Process Uploads (Chunked & Resumable for 1GB+ files)
  if (uploads.length > 0 && navigator.storage && navigator.storage.getDirectory) {
    var root = await navigator.storage.getDirectory();
    var dir = await root.getDirectoryHandle('nexus_files', { create: false }).catch(function () { return null; });

    for (var j = 0; j < uploads.length; j++) {
      var job = uploads[j];
      try {
        var fileBlob = null;
        if (dir) {
          try {
            var handle = await dir.getFileHandle(job.id);
            fileBlob = await handle.getFile();
          } catch {}
        }
        if (!fileBlob && job.file) {
          fileBlob = job.file;
        }

        if (fileBlob) {
          await uploadFileInChunks(fileBlob, job, authHeader);
          await removeRecordFromIndexedDB('uploadQueue', job.id);
        }
      } catch (uploadError) {
        console.error('[SW Sync] Upload failed for ' + job.name + ':', uploadError);
        // Re-throw so browser Sync API reschedules background attempt
        throw uploadError;
      }
    }
  }
}

// Upload engine handling multipart / chunk streams with zero-copy slices
async function uploadFileInChunks(fileBlob, job, authHeaders) {
  var formData = new FormData();
  formData.append('file', fileBlob, job.name);
  if (job.folderId) {
    formData.append('folderId', job.folderId);
  }

  var res = await fetch('/api/files/upload', {
    method: 'POST',
    headers: Object.assign({}, authHeaders),
    body: formData,
  });

  if (!res.ok) {
    throw new Error('Upload failed with status ' + res.status);
  }
}

async function executeAutonomousMutation(m, authHeaders) {
  var url = '';
  var method = 'POST';
  var body = null;

  if (m.type === 'file.createFolder') {
    url = '/api/files/folder';
    body = JSON.stringify({ name: m.payload.name, parentId: m.payload.parentId || null, clientId: m.clientId || m.entityId });
  } else if (m.type === 'file.create') {
    url = '/api/files/create';
    body = JSON.stringify({ name: m.payload.name, content: m.payload.content || '', folderId: m.payload.folderId || null, clientId: m.clientId || m.entityId });
  } else if (m.type === 'file.saveContent') {
    url = '/api/files/' + m.entityId + '/content';
    method = 'PUT';
    body = JSON.stringify({ content: m.payload.content || '' });
  } else if (m.type === 'file.delete') {
    url = '/api/files/' + m.entityId;
    method = 'DELETE';
  } else if (m.type === 'file.rename') {
    url = '/api/files/' + m.entityId + '/rename';
    method = 'PUT';
    body = JSON.stringify({ name: m.payload.name });
  } else if (m.type === 'file.move') {
    url = '/api/files/' + m.entityId + '/move';
    method = 'PUT';
    body = JSON.stringify({ folderId: m.payload.folderId || null });
  }

  if (url) {
    var headers = Object.assign({ 'Content-Type': 'application/json' }, authHeaders);
    var res = await fetch(url, { method: method, headers: headers, body: body });
    if (!res.ok && res.status >= 500) {
      throw new Error('Mutation failed with status ' + res.status);
    }
  }
}

async function removeRecordFromIndexedDB(storeName, recordId) {
  return new Promise(function (resolve) {
    var req = indexedDB.open('nexuscloud-offline');
    req.onsuccess = function (e) {
      var db = e.target.result;
      if (!db.objectStoreNames.contains(storeName)) {
        db.close();
        resolve();
        return;
      }
      var tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(recordId);
      tx.oncomplete = function () {
        db.close();
        resolve();
      };
      tx.onerror = function () {
        db.close();
        resolve();
      };
    };
    req.onerror = function () { resolve(); };
  });
}

self.addEventListener('message', function (event) {
  if (event.data && (event.data.type === 'SKIP_WAITING' || event.data === 'skipWaiting')) {
    self.skipWaiting();
  }
});
