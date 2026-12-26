(function () {
  'use strict';

  var BROKER = 'wss://broker.emqx.io:8084/mqtt';
  var PREFIX = 'dafeiyu-chatroom/v1/';
  var CLIENT_ID = 'dfy-' + Math.random().toString(36).slice(2, 10);

  var qs = new URLSearchParams(location.search);
  var room = (qs.get('room') || 'lobby').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'lobby';
  var nick = localStorage.getItem('dfy_nick') || '';
  var rooms = JSON.parse(localStorage.getItem('dfy_rooms') || '["lobby"]');
  if (rooms.indexOf(room) === -1) rooms.push(room);

  var topic = PREFIX + room;
  var client = null;
  var seen = {};
  var onlineMap = {};

  var $ = function (id) { return document.getElementById(id); };
  var messagesEl = $('messages');
  var chatArea = $('chatArea');
  var statusText = $('statusText');
  var onlinePill = $('onlinePill');
  var input = $('input');
  var sendBtn = $('sendBtn');
  var settingsModal = $('settingsModal');

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function colorOf(name) {
    var h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
    return 'hsl(' + h + ', 62%, 48%)';
  }

  function setStatus(text, cls) {
    statusText.textContent = text;
    statusText.className = 'brand-sub' + (cls ? ' ' + cls : '');
  }

  function scrollBottom() {
    chatArea.scrollTop = chatArea.scrollHeight;
  }

  function addSystem(text) {
    var d = document.createElement('div');
    d.className = 'msg system';
    d.innerHTML = '<div class="bubble">' + esc(text) + '</div>';
    messagesEl.appendChild(d);
    scrollBottom();
  }

  function addMessage(data) {
    var id = data.id || (data.from + ':' + data.ts + ':' + data.text);
    if (seen[id]) return;
    seen[id] = true;
    if (Object.keys(seen).length > 400) seen = {};

    if (data.type === 'join') {
      onlineMap[data.from] = data.ts;
      updateOnline();
      if (data.from !== CLIENT_ID) addSystem(data.nick + ' 进了房间');
      return;
    }
    if (data.type === 'leave') {
      delete onlineMap[data.from];
      updateOnline();
      return;
    }
    if (data.type === 'ping') {
      onlineMap[data.from] = data.ts;
      updateOnline();
      return;
    }
    if (data.type !== 'msg') return;

    onlineMap[data.from] = data.ts;
    updateOnline();
    var mine = data.from === CLIENT_ID;
    var d = document.createElement('div');
    d.className = 'msg' + (mine ? ' me' : '');
    var initial = (data.nick || '?').slice(0, 1).toUpperCase();
    var time = new Date(data.ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    d.innerHTML =
      '<div class="avatar" style="background:' + colorOf(data.nick || '?') + '">' + esc(initial) + '</div>' +
      '<div class="msg-body">' +
        '<div class="msg-meta"><span class="msg-name">' + esc(data.nick || '匿名') + '</span><span class="msg-time">' + time + '</span></div>' +
        '<div class="bubble">' + esc(data.text) + '</div>' +
      '</div>';
    messagesEl.appendChild(d);
    while (messagesEl.children.length > 200) messagesEl.removeChild(messagesEl.firstChild);
    scrollBottom();
  }

  function updateOnline() {
    var cutoff = Date.now() - 70000;
    var n = 0;
    Object.keys(onlineMap).forEach(function (k) {
      if (onlineMap[k] < cutoff) delete onlineMap[k];
      else n++;
    });
    onlinePill.textContent = '在线 ' + n;
  }

  function publish(obj) {
    if (!client || !client.connected) return false;
    client.publish(topic, JSON.stringify(obj), { qos: 0 });
    return true;
  }

  function sendText() {
    var text = input.value.trim();
    if (!text) return;
    if (!nick) {
      openSettings();
      return;
    }
    if (!publish({ type: 'msg', id: CLIENT_ID + ':' + Date.now() + ':' + Math.random().toString(36).slice(2, 6), from: CLIENT_ID, nick: nick, text: text, ts: Date.now() })) {
      setStatus('未连接，稍等一下', 'err');
      return;
    }
    input.value = '';
    autoGrow();
    sendBtn.disabled = false;
  }

  function autoGrow() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  }

  function renderRooms() {
    var tabs = $('roomTabs');
    tabs.innerHTML = '';
    rooms.forEach(function (r) {
      var b = document.createElement('button');
      b.className = 'room-tab' + (r === room ? ' active' : '');
      b.textContent = '#' + r;
      b.onclick = function () { location.href = './?room=' + encodeURIComponent(r); };
      tabs.appendChild(b);
    });
  }

  function openSettings() {
    $('nickInput').value = nick;
    $('roomInput').value = room;
    settingsModal.hidden = false;
    $('nickInput').focus();
  }

  function connect() {
    if (typeof mqtt === 'undefined') {
      setStatus('脚本加载失败，请刷新', 'err');
      return;
    }
    setStatus('连接中…');
    client = mqtt.connect(BROKER, {
      clientId: CLIENT_ID,
      clean: true,
      connectTimeout: 10000,
      reconnectPeriod: 2000,
      keepalive: 30
    });

    client.on('connect', function () {
      setStatus('已连接 · #' + room, 'ok');
      client.subscribe(topic, { qos: 0 }, function (err) {
        if (err) { setStatus('订阅失败', 'err'); return; }
        publish({ type: 'join', from: CLIENT_ID, nick: nick || '匿名', ts: Date.now() });
        addSystem('欢迎来到 #' + room + '，发条消息打个招呼吧');
      });
    });

    client.on('message', function (t, payload) {
      if (t !== topic) return;
      try { addMessage(JSON.parse(payload.toString())); } catch (e) {}
    });

    client.on('reconnect', function () { setStatus('重连中…'); });
    client.on('offline', function () { setStatus('掉线了，重连中…', 'err'); });
    client.on('error', function () { setStatus('连接异常，重连中…', 'err'); });
    client.on('close', function () { setStatus('已断开', 'err'); });
  }

  setInterval(function () {
    if (client && client.connected) publish({ type: 'ping', from: CLIENT_ID, nick: nick || '匿名', ts: Date.now() });
    updateOnline();
  }, 25000);

  sendBtn.onclick = sendText;
  input.addEventListener('input', autoGrow);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      sendText();
    }
  });

  $('emojiBar').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-emoji]');
    if (!b) return;
    input.value += b.getAttribute('data-emoji');
    input.focus();
    autoGrow();
  });

  $('settingsBtn').onclick = openSettings;
  $('cancelSettings').onclick = function () { settingsModal.hidden = true; };
  $('saveSettings').onclick = function () {
    var newNick = $('nickInput').value.trim().slice(0, 20);
    var newRoom = $('roomInput').value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
    if (!newNick) newNick = '匿名' + Math.floor(100 + Math.random() * 900);
    nick = newNick;
    localStorage.setItem('dfy_nick', nick);
    if (newRoom && newRoom !== room) {
      if (rooms.indexOf(newRoom) === -1) rooms.push(newRoom);
      localStorage.setItem('dfy_rooms', JSON.stringify(rooms));
      location.href = './?room=' + encodeURIComponent(newRoom);
      return;
    }
    settingsModal.hidden = true;
    if (client && client.connected) publish({ type: 'join', from: CLIENT_ID, nick: nick, ts: Date.now() });
  };

  $('addRoomBtn').onclick = function () {
    $('roomInput').value = '';
    $('nickInput').value = nick;
    settingsModal.hidden = false;
    $('roomInput').focus();
  };

  renderRooms();
  if (!nick) {
    nick = '匿名' + Math.floor(100 + Math.random() * 900);
    localStorage.setItem('dfy_nick', nick);
  }
  connect();
})();
