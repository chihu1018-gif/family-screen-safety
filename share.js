(function () {
  const pairingCodeEl = document.getElementById('pairingCode');
  const deviceInfoEl = document.getElementById('deviceInfo');
  const shareStatusEl = document.getElementById('shareStatus');
  const localPreview = document.getElementById('localPreview');
  const btnRegen = document.getElementById('btnRegen');
  const btnCopy = document.getElementById('btnCopy');
  const btnAllowAll = document.getElementById('btnAllowAll');
  const btnStopShare = document.getElementById('btnStopShare');

  let deviceId = null;
  let ownerToken = null;
  let pairingCode = null;
  let activeStream = null;
  let lastViewerId = null;
  let requestedSource = 'front';
  let registering = false;

  const socket = io();
  const rtc = new WebRTCClient(socket, {
    onStateChange: (state) => {
      if (state === 'connected') {
        setStatus(true, `Sharing live (${labelOf(requestedSource)})`);
      }
    },
  });

  function labelOf(source) {
    if (source === 'screen') return 'Screen';
    if (source === 'back') return 'Back Camera';
    return 'Front Camera';
  }

  function setStatus(online, text) {
    shareStatusEl.className = `status ${online ? 'online' : 'offline'}`;
    shareStatusEl.textContent = text;
  }

  function loadCreds() {
    try {
      deviceId = localStorage.getItem('fss_deviceId');
      ownerToken = localStorage.getItem('fss_ownerToken');
      pairingCode = localStorage.getItem('fss_pairingCode');
    } catch (_) {}
  }

  function saveCreds() {
    try {
      localStorage.setItem('fss_deviceId', deviceId);
      localStorage.setItem('fss_ownerToken', ownerToken);
      localStorage.setItem('fss_pairingCode', pairingCode);
    } catch (_) {}
  }

  function clearCreds() {
    deviceId = null;
    ownerToken = null;
    pairingCode = null;
    try {
      localStorage.removeItem('fss_deviceId');
      localStorage.removeItem('fss_ownerToken');
      localStorage.removeItem('fss_pairingCode');
    } catch (_) {}
  }

  async function registerFresh() {
    if (registering) return;
    registering = true;
    try {
      clearCreds();
      const res = await fetch('/api/device/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: navigator.platform || 'Web Browser' }),
      });
      const data = await res.json();
      deviceId = data.deviceId;
      ownerToken = data.ownerToken;
      pairingCode = data.pairingCode;
      saveCreds();
      pairingCodeEl.textContent = pairingCode || '---';
      deviceInfoEl.textContent = `Device ID: ${deviceId.slice(0, 8)}…`;
      socket.emit('device:join', { deviceId, ownerToken });
    } catch (err) {
      deviceInfoEl.textContent = 'Connection error — please refresh';
    } finally {
      registering = false;
    }
  }

  async function registerOrJoin() {
    loadCreds();
    if (!deviceId || !ownerToken) {
      await registerFresh();
      return;
    }
    pairingCodeEl.textContent = pairingCode || '---';
    deviceInfoEl.textContent = `Device ID: ${deviceId.slice(0, 8)}…`;
    socket.emit('device:join', { deviceId, ownerToken });
  }

  async function startStream(source) {
    requestedSource = source || 'front';
    stopSharing(false);
    try {
      if (requestedSource === 'screen') {
        activeStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      } else {
        activeStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: requestedSource === 'front' ? 'user' : { ideal: 'environment' } },
          audio: false,
        });
      }
      localPreview.srcObject = activeStream;
      localPreview.style.display = 'block';
      btnStopShare.disabled = false;
      setStatus(true, `Sharing: ${labelOf(requestedSource)}`);

      activeStream.getVideoTracks().forEach((track) => {
        track.addEventListener('ended', () => stopSharing(true));
      });

      if (lastViewerId) {
        await rtc.sendOffer(activeStream, lastViewerId, deviceId);
      }
    } catch (err) {
      setStatus(false, `Permission denied: ${err.message}`);
    }
  }

  function stopSharing(notify = true) {
    if (activeStream) {
      activeStream.getTracks().forEach((t) => t.stop());
      activeStream = null;
    }
    rtc.close();
    localPreview.srcObject = null;
    localPreview.style.display = 'none';
    btnStopShare.disabled = true;
    setStatus(false, 'Not sharing');
    if (notify) socket.emit('device:stopped');
  }

  socket.on('device:ready', (data) => {
    pairingCode = data.pairingCode;
    pairingCodeEl.textContent = pairingCode;
    deviceInfoEl.textContent = `Connected • ${data.name}`;
  });

  socket.on('error:message', async (err) => {
    if (err && /invalid device/i.test(err.message || '')) {
      await registerFresh();
    }
  });

  socket.on('viewer:request', async ({ source, viewerId }) => {
    lastViewerId = viewerId;
    requestedSource = source || 'front';
    await startStream(requestedSource);
  });

  socket.on('viewer:stop', () => {
    stopSharing(false);
  });

  socket.on('signal:answer', ({ sdp }) => {
    rtc.handleAnswer(sdp);
  });

  socket.on('signal:ice', ({ candidate }) => {
    rtc.handleIce(candidate);
  });

  btnRegen.addEventListener('click', async () => {
    if (!deviceId || !ownerToken) {
      await registerFresh();
      return;
    }
    const res = await fetch('/api/device/regen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, ownerToken }),
    });
    if (res.ok) {
      const data = await res.json();
      pairingCode = data.pairingCode;
      pairingCodeEl.textContent = pairingCode;
      saveCreds();
    } else {
      await registerFresh();
    }
  });

  btnCopy.addEventListener('click', async () => {
    if (!pairingCode) return;
    try {
      await navigator.clipboard.writeText(pairingCode);
      btnCopy.textContent = 'Copied!';
      setTimeout(() => (btnCopy.textContent = 'Copy'), 1500);
    } catch (_) {}
  });

  btnAllowAll.addEventListener('click', () => startStream(requestedSource));
  btnStopShare.addEventListener('click', () => stopSharing(true));

  registerOrJoin();
})();
