(function () {
  'use strict';

  var screens = document.querySelectorAll('[data-screen]');
  var navItems = document.querySelectorAll('[data-view]');
  var targetButtons = document.querySelectorAll('[data-view-target]');
  var deviceValue = document.getElementById('deviceValue');

  function session() {
    try {
      return JSON.parse(localStorage.getItem('darksidex_auth_session') || 'null');
    } catch (error) {
      return null;
    }
  }

  function show(view) {
    screens.forEach(function (screen) {
      screen.classList.toggle('is-visible', screen.getAttribute('data-screen') === view);
    });
    navItems.forEach(function (item) {
      item.classList.toggle('is-active', item.getAttribute('data-view') === view);
    });
    window.scrollTo(0, 0);
  }

  function logout() {
    var current = session();
    if (!current) {
      window.location.replace('/login.html');
      return;
    }
    fetch('/api/logout-device', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: current.key, device_fp: current.deviceFingerprint })
    });
  }

  navItems.forEach(function (item) {
    item.addEventListener('click', function () {
      show(item.getAttribute('data-view'));
    });
  });

  targetButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      show(button.getAttribute('data-view-target'));
    });
  });

  document.querySelectorAll('[data-action="logout"]').forEach(function (button) {
    button.addEventListener('click', logout);
  });

  var current = session();
  if (deviceValue && current && current.deviceFingerprint) {
    deviceValue.textContent = current.deviceFingerprint;
  }
})();
