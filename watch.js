(function () {
  const pairingInput = document.getElementById('pairingInput');
  const btnConnect = document.getElementById('btnConnect');
  const connStatusEl = document.getElementById('connStatus');
  const savedListEl = document.getElementById('savedList');
  const viewerCard = document.getElementById('viewerCard');
  const deviceNameEl = document.getElementById('deviceName');
  const onlineStatusEl = document.getElementById('onlineStatus');
  const remoteVideo = document.getElementById('remoteVideo');
  const videoPlaceholder = document.getElementById('videoPlaceholder');
  const btnViewScreen = document.getElementById('btnViewScreen');
  const btnViewFront = document.getElementById('btnViewFront');
  const btnViewBack = document.getElementById('btnViewBack');
  const btnFullscreen = document.getElementById('btnFullscreen');
  const btnRecord = document.getElementById('btnRecord');
  const recStatusEl = document.getElementById('recStatus');
  const btnStopView = document.getElementById('btnStopView');
  const btnDisconnect = document.getElementById('btnDisconnect');
  const recordingsCard = document.getElementById('recordingsCard');
  const recordingsList = document.getElementById('recordingsList');
  const replayVideo = document.getElementById('replayVideo');

  let currentDevice = null;
  let currentStream = null;
  let mediaRecorder = null;
  let recordedChunks = [];
  let clips = [];

  const socket = io();
  const rtc = new WebRTCClient(socket, {
    onTrack: (stream) => {
      currentStream = stream;
      remoteVideo.srcObject = stream;
      remoteVideo.play().catch(() => {});
      videoPlaceholder.style.display = 'none';
      btnStopView.disabled = false;
      btnRecord.disabled = false;
    },
    onStateChange: (state) => {
      if (state === 'disconnected' || state === 'failed' || state === 'closed') {
        stopRecording();
        currentStream = null;
        videoPlaceholder.style.display = 'block';
        videoPlaceholder.textContent = 'Stream ended';
        btnStopView.disabled = true;
        btnRecord.disabled = true;
      }
    },
  });

  function loadSaved() {
    try {
      return JSON.parse(localStorage.getItem('fss_saved_devices') || '[]');
    } catch (_) {
      return [];
    }
  }

  function saveDevice(device) {
    const list = loadSaved().filter((d) => d.pairingCode !== device.pairingCode);
    list.unshift({ name: device.name, pairingCode: device.pairingCode });
    try {
      localStorage.setItem('fss_saved_devices', JSON.stringify(list.slice(0, 10)));
    } catch (_) {}
    renderSaved();
  }

  function renderSaved() {
    const list = loadSaved();
    if (!list.length) {
      savedListEl.innerHTML = 'No saved devices';
      return;
    }
    savedListEl.innerHTML = '';
    list.forEach((d) => {
      const row = document.createElement('div');
      row.className = 'pairing-item';
      row.innerHTML = `<div class="pairing-meta"><strong>${d.name}</strong><span>${d.pairingCode}</span></div>`;
      const btn = document.createElement('button');
      btn.className = 'primary';
      btn.textContent = 'Connect';
      btn.addEventListener('click', () => {
        pairingInput.value = d.pairingCode;
        connectToCode(d.pairingCode);
      });
      row.appendChild(btn);
      savedListEl.appendChild(row);
    });
  }

  function renderClips() {
    if (!clips.length) {
      recordingsCard.style.display = 'none';
      return;
    }
    recordingsCard.style.display = 'block';
    recordingsList.innerHTML = '';
    clips.forEach((clip) => {
      const row = document.createElement('div');
      row.className = 'pairing-item';
      row.innerHTML = `<div class="pairing-meta"><strong>${clip.title}</strong><span>${clip.time}</span></div>`;
      const actions = document.createElement('div');
      actions.className = 'row';

      const btnPlay = document.createElement('button');
      btnPlay.className = 'primary';
      btnPlay.textContent = '▶ เล่นย้อนหลัง';
      btnPlay.addEventListener('click', () => {
        replayVideo.src = clip.url;
        replayVideo.style.display = 'block';
        replayVideo.play().catch(() => {});
      });

      const linkDl = document.createElement('a');
      linkDl.href = clip.url;
      linkDl.download = clip.filename;
      linkDl.textContent = '⬇ โหลด';
      linkDl.style.cssText = 'color:#38bdf8;font-size:0.85rem;font-weight:600;text-decoration:none;padding:8px 10px;';

      actions.appendChild(btnPlay);
      actions.appendChild(linkDl);
      row.appendChild(actions);
      recordingsList.appendChild(row);
    });
  }

  function toggleRecording() {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      stopRecording();
      return;
    }
    if (!currentStream) {
      recStatusEl.textContent = 'ยังไม่มีภาพให้บันทึก';
      return;
    }
    try {
      recordedChunks = [];
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : 'video/webm';
      mediaRecorder = new MediaRecorder(currentStream, { mimeType });
      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordedChunks.push(e.data);
      };
      mediaRecorder.onstop = () => {
        if (!recordedChunks.length) return;
        const blob = new Blob(recordedChunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const now = new Date();
        const time = now.toLocaleTimeString();
        clips.unshift({
          title: `คลิป #${clips.length + 1}`,
          time,
          url,
          filename: `fss-replay-${now.getTime()}.webm`,
        });
        recStatusEl.textContent = `บันทึกเสร็จแล้ว (${time}) — ดูย้อนหลังได้ที่กล่องด้านล่าง`;
        renderClips();
      };
      mediaRecorder.start(1000);
      btnRecord.textContent = '⏹ หยุดบันทึก';
      btnRecord.classList.add('danger');
      recStatusEl.textContent = '● กำลังบันทึกภาพเพื่อดูย้อนหลัง...';
    } catch (err) {
      recStatusEl.textContent = `เบราว์เซอร์นี้ไม่รองรับการบันทึก: ${err.message}`;
    }
  }

  function stopRecording() {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      try {
        mediaRecorder.stop();
      } catch (_) {}
    }
    btnRecord.textContent = '⏺ บันทึกดูย้อนหลัง';
    btnRecord.classList.remove('danger');
  }

  function openFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    if (remoteVideo.requestFullscreen) {
      remoteVideo.requestFullscreen().catch(() => {});
    } else if (remoteVideo.webkitEnterFullscreen) {
      remoteVideo.webkitEnterFullscreen();
    } else if (remoteVideo.webkitRequestFullscreen) {
      remoteVideo.webkitRequestFullscreen();
    }
  }

  function setConnStatus(online, text) {
    connStatusEl.innerHTML = `<span class="status ${online ? 'online' : 'offline'}">${text}</span>`;
  }

  function setDeviceOnline(online) {
    onlineStatusEl.className = `status ${online ? 'online' : 'offline'}`;
    onlineStatusEl.textContent = online ? 'Online' : 'Offline';
  }

  function connectToCode(raw) {
    const code = String(raw || '').trim().toUpperCase();
    if (!code) return;
    setConnStatus(false, `Connecting to ${code}...`);
    socket.emit('viewer:join', { pairingCode: code });
  }

  function requestSource(source) {
    if (!currentDevice) return;
    videoPlaceholder.style.display = 'block';
    videoPlaceholder.textContent = `Requesting ${source}...`;
    socket.emit('viewer:request', { deviceId: currentDevice.deviceId, source });
  }

  function stopViewing() {
    stopRecording();
    if (currentDevice) {
      socket.emit('viewer:stop', { deviceId: currentDevice.deviceId });
    }
    rtc.close();
    currentStream = null;
    remoteVideo.srcObject = null;
    videoPlaceholder.style.display = 'block';
    videoPlaceholder.textContent = 'Select a source below';
    btnStopView.disabled = true;
    btnRecord.disabled = true;
  }

  socket.on('viewer:joined', (data) => {
    currentDevice = data;
    viewerCard.style.display = 'block';
    deviceNameEl.textContent = data.name;
    setDeviceOnline(data.online);
    setConnStatus(true, `Connected to ${data.pairingCode}`);
    saveDevice(data);
  });

  socket.on('viewer:error', (err) => {
    setConnStatus(false, err.message || 'Unable to connect');
  });

  socket.on('device:status', ({ deviceId, online }) => {
    if (currentDevice && currentDevice.deviceId === deviceId) {
      setDeviceOnline(online);
    }
  });

  socket.on('device:stopped', () => {
    stopRecording();
    rtc.close();
    currentStream = null;
    remoteVideo.srcObject = null;
    videoPlaceholder.style.display = 'block';
    videoPlaceholder.textContent = 'Device stopped sharing';
    btnStopView.disabled = true;
    btnRecord.disabled = true;
  });

  socket.on('signal:offer', ({ from, sdp }) => {
    if (!currentDevice) return;
    rtc.handleOffer(sdp, from, currentDevice.deviceId);
  });

  socket.on('signal:ice', ({ candidate }) => {
    rtc.handleIce(candidate);
  });

  btnConnect.addEventListener('click', () => connectToCode(pairingInput.value));
  pairingInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') connectToCode(pairingInput.value);
  });
  btnViewScreen.addEventListener('click', () => requestSource('screen'));
  btnViewFront.addEventListener('click', () => requestSource('front'));
  btnViewBack.addEventListener('click', () => requestSource('back'));
  btnFullscreen.addEventListener('click', openFullscreen);
  btnRecord.addEventListener('click', toggleRecording);
  btnStopView.addEventListener('click', stopViewing);
  btnDisconnect.addEventListener('click', () => {
    stopViewing();
    currentDevice = null;
    viewerCard.style.display = 'none';
    setConnStatus(false, 'Not connected');
  });

  renderSaved();
})();
