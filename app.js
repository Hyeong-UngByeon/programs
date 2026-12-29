'use strict';

(function () {
  var APPS_URL = './apps.json';
  var ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
  var VERSION_RE = /^(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})$/;
  var DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var SHA256_RE = /^[a-f0-9]{64}$/;
  var ICON_RE = /^icons\/[A-Za-z0-9_-]+\.png$/;
  var OWNER_RE = /^[A-Za-z0-9_-]{1,39}$/;
  var SEGMENT_RE = /^[A-Za-z0-9._-]+$/;

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function isValidDate(value) {
    if (typeof value !== 'string') {
      return false;
    }
    var match = DATE_RE.exec(value);
    if (!match) {
      return false;
    }
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return false;
    }
    var parsed = new Date(Date.UTC(year, month - 1, day));
    return (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    );
  }

  function isValidIconPath(value) {
    return typeof value === 'string' && ICON_RE.test(value);
  }

  function isValidDownloadUrl(value) {
    if (typeof value !== 'string' || value.length === 0) {
      return false;
    }
    if (value !== value.trim()) {
      return false;
    }
    if (value.indexOf('..') !== -1 || value.indexOf('\\') !== -1) {
      return false;
    }

    var parsed;
    try {
      parsed = new URL(value);
    } catch (_) {
      return false;
    }

    if (parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.hostname !== 'github.com') {
      return false;
    }
    if (parsed.port !== '' || parsed.username !== '' || parsed.password !== '') {
      return false;
    }
    if (parsed.search !== '' || parsed.hash !== '') {
      return false;
    }

    var segments = parsed.pathname.split('/').filter(function (seg) {
      return seg.length > 0;
    });
    if (segments.length !== 6) {
      return false;
    }
    if (segments[2] !== 'releases' || segments[3] !== 'download') {
      return false;
    }

    var owner = segments[0];
    var repo = segments[1];
    var tag = segments[4];
    var filename = segments[5];

    if (!OWNER_RE.test(owner) || owner === '.' || owner === '..') {
      return false;
    }
    if (!SEGMENT_RE.test(repo) || repo === '.' || repo === '..') {
      return false;
    }
    if (!SEGMENT_RE.test(tag) || tag === '.' || tag === '..') {
      return false;
    }
    if (!SEGMENT_RE.test(filename) || filename === '.' || filename === '..') {
      return false;
    }

    return true;
  }

  function sanitizeVersion(raw) {
    if (!isPlainObject(raw)) {
      return null;
    }
    if (typeof raw.version !== 'string' || !VERSION_RE.test(raw.version)) {
      return null;
    }
    if (!isValidDate(raw.date)) {
      return null;
    }
    if (typeof raw.size !== 'number' || !Number.isFinite(raw.size) || raw.size <= 0) {
      return null;
    }
    if (!isValidDownloadUrl(raw.url)) {
      return null;
    }

    var sha256 =
      typeof raw.sha256 === 'string' && SHA256_RE.test(raw.sha256) ? raw.sha256 : null;

    var notes = [];
    if (Array.isArray(raw.notes)) {
      for (var i = 0; i < raw.notes.length; i += 1) {
        if (typeof raw.notes[i] === 'string') {
          var line = raw.notes[i].trim();
          if (line.length > 0) {
            notes.push(line);
          }
        }
      }
    }

    return {
      version: raw.version,
      date: raw.date,
      size: raw.size,
      sha256: sha256,
      url: raw.url,
      notes: notes
    };
  }

  function sanitizeApp(raw) {
    if (!isPlainObject(raw)) {
      return null;
    }
    if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) {
      return null;
    }
    if (typeof raw.name !== 'string') {
      return null;
    }
    var name = raw.name.trim();
    if (name.length === 0) {
      return null;
    }

    if (!Array.isArray(raw.versions) || raw.versions.length === 0) {
      return null;
    }

    var latest = sanitizeVersion(raw.versions[0]);
    if (!latest) {
      return null;
    }

    var pastVersions = [];
    for (var i = 1; i < raw.versions.length; i += 1) {
      var candidate = sanitizeVersion(raw.versions[i]);
      if (candidate) {
        pastVersions.push(candidate);
      }
    }

    var summary = typeof raw.summary === 'string' ? raw.summary.trim() : '';
    var icon = isValidIconPath(raw.icon) ? raw.icon : null;

    var requires = [];
    if (Array.isArray(raw.requires)) {
      for (var j = 0; j < raw.requires.length; j += 1) {
        if (typeof raw.requires[j] === 'string') {
          var req = raw.requires[j].trim();
          if (req.length > 0) {
            requires.push(req);
          }
        }
      }
    }

    return {
      id: raw.id,
      name: name,
      summary: summary,
      icon: icon,
      requires: requires,
      latest: latest,
      pastVersions: pastVersions
    };
  }

  function formatMegabytes(bytes) {
    var mb = bytes / (1024 * 1024);
    if (mb < 0.1) {
      return Math.max(mb, 0.01).toFixed(2) + ' MB';
    }
    return mb.toFixed(1) + ' MB';
  }

  function getMonogram(name) {
    var chars = Array.from(name);
    return chars.length > 0 ? chars[0] : '?';
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (typeof text === 'string') {
      node.textContent = text;
    }
    return node;
  }

  function createFallbackIcon(name) {
    var span = el('span', 'app-icon-fallback', getMonogram(name));
    span.setAttribute('aria-hidden', 'true');
    return span;
  }

  function createIconShelf(app, isSingle) {
    var shelf = el('div', 'app-icon-shelf');
    var frame = el('div', 'app-icon-frame');

    if (app.icon) {
      var img = document.createElement('img');
      img.className = 'app-icon-img';
      img.src = app.icon;
      img.alt = '';
      img.width = isSingle ? 128 : 96;
      img.height = isSingle ? 128 : 96;
      img.decoding = 'async';
      img.addEventListener('error', function () {
        frame.replaceChildren(createFallbackIcon(app.name));
      });
      frame.appendChild(img);
    } else {
      frame.appendChild(createFallbackIcon(app.name));
    }

    shelf.appendChild(frame);
    return shelf;
  }

  function createMetaList(versionInfo) {
    var dl = el('dl', 'app-meta');
    var items = [
      { label: '버전', value: versionInfo.version },
      { label: '크기', value: formatMegabytes(versionInfo.size) },
      { label: '날짜', value: versionInfo.date }
    ];

    for (var i = 0; i < items.length; i += 1) {
      var row = el('div', 'app-meta-row');
      row.appendChild(el('dt', 'app-meta-label', items[i].label));
      row.appendChild(el('dd', 'app-meta-value', items[i].value));
      dl.appendChild(row);
    }

    return dl;
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var area = document.createElement('textarea');
        area.className = 'sr-only';
        area.value = text;
        area.setAttribute('readonly', '');
        document.body.appendChild(area);
        area.select();
        var ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(area);
        if (ok) {
          resolve();
        } else {
          reject(new Error('copy_failed'));
        }
      } catch (err) {
        reject(err);
      }
    });
  }

  function createSection(title, content) {
    var section = el('section', 'detail-section');
    section.appendChild(el('h3', 'detail-title', title));
    section.appendChild(content);
    return section;
  }

  function createNotes(latest) {
    var list = el('ul', 'notes-list');
    for (var i = 0; i < latest.notes.length; i += 1) {
      list.appendChild(el('li', '', latest.notes[i]));
    }
    return list;
  }

  function createHistory(app) {
    var list = el('ul', 'history-list');
    for (var i = 0; i < app.pastVersions.length; i += 1) {
      var v = app.pastVersions[i];
      var item = el('li', 'history-item');

      item.appendChild(el('span', 'history-version', v.version));
      item.appendChild(el('span', 'history-value', v.date));
      item.appendChild(el('span', 'history-value', formatMegabytes(v.size)));

      var link = el('a', 'history-download', '다운로드');
      link.href = v.url;
      link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', app.name + ' ' + v.version + ' 다운로드');
      item.appendChild(link);

      list.appendChild(item);
    }

    return list;
  }

  function createChecksum(latest) {
    var body = el('div', 'hash');

    var box = el('div', 'hash-box');
    var code = el('code', 'hash-value', latest.sha256);
    var copyBtn = el('button', 'copy-button', '복사');
    copyBtn.type = 'button';

    var status = el('p', 'copy-status', '');
    status.setAttribute('aria-live', 'polite');

    var resetTimer = null;
    copyBtn.addEventListener('click', function () {
      if (resetTimer !== null) {
        clearTimeout(resetTimer);
        resetTimer = null;
      }
      copyTextToClipboard(latest.sha256).then(
        function () {
          copyBtn.textContent = '복사됨';
          status.textContent = 'SHA-256 값을 클립보드에 복사했습니다.';
          resetTimer = setTimeout(function () {
            copyBtn.textContent = '복사';
            status.textContent = '';
            resetTimer = null;
          }, 2200);
        },
        function () {
          copyBtn.textContent = '복사';
          status.textContent = '자동 복사에 실패했습니다. 값을 직접 선택해 복사하세요.';
        }
      );
    });

    box.appendChild(code);
    box.appendChild(copyBtn);
    body.appendChild(box);
    body.appendChild(status);
    return body;
  }

  function createDetails(app) {
    var details = el('details', 'app-detail');
    var hasPast = app.pastVersions.length > 0;
    details.appendChild(
      el('summary', 'app-detail-summary', hasPast ? '바뀐 점과 지난 버전' : '바뀐 점')
    );
    var body = el('div', 'app-detail-body');
    if (app.latest.notes.length > 0) {
      body.appendChild(createSection(app.latest.version + '에서 바뀐 점', createNotes(app.latest)));
    }
    if (hasPast) {
      body.appendChild(createSection('지난 버전', createHistory(app)));
    }
    if (app.latest.sha256) {
      body.appendChild(createSection('파일 확인 값 (SHA-256)', createChecksum(app.latest)));
    }
    details.appendChild(body);
    return details;
  }

  function createAppCard(app, isSingle) {
    var article = el('article', 'app-card ' + (isSingle ? 'app-card--single' : 'app-card--list'));

    var hero = el('div', 'app-hero');
    hero.appendChild(createIconShelf(app, isSingle));

    var info = el('div', 'app-info');
    info.appendChild(el('h2', 'app-name', app.name));
    if (app.summary) {
      info.appendChild(el('p', 'app-summary', app.summary));
    }
    if (app.requires.length > 0) {
      var reqBox = el('div', 'app-requires');
      reqBox.appendChild(el('span', 'app-requires-label', '필요한 것'));
      var reqList = el('ul', 'app-requires-list');
      for (var i = 0; i < app.requires.length; i += 1) {
        reqList.appendChild(el('li', 'app-require-item', app.requires[i]));
      }
      reqBox.appendChild(reqList);
      info.appendChild(reqBox);
    }
    hero.appendChild(info);

    var action = el('div', 'app-action');
    var downloadLink = el('a', 'download-button', '다운로드');
    downloadLink.href = app.latest.url;
    downloadLink.rel = 'noopener noreferrer';
    downloadLink.setAttribute('aria-label', app.name + ' ' + app.latest.version + ' 다운로드');
    action.appendChild(downloadLink);
    action.appendChild(createMetaList(app.latest));
    hero.appendChild(action);

    article.appendChild(hero);

    article.appendChild(createDetails(app));

    return article;
  }

  function renderLoading(root) {
    root.setAttribute('aria-busy', 'true');
    var box = el('div', 'status-box');
    box.setAttribute('role', 'status');
    box.appendChild(el('p', 'status-message', '프로그램 목록을 불러오는 중입니다.'));
    root.replaceChildren(box);
  }

  function renderError(root, onRetry) {
    root.setAttribute('aria-busy', 'false');
    var box = el('div', 'status-box');
    box.setAttribute('role', 'alert');
    box.appendChild(el('p', 'status-message', '프로그램 목록을 불러오지 못했습니다.'));
    box.appendChild(
      el('p', 'status-detail', '잠시 뒤 다시 시도하거나 네트워크 연결을 확인하세요.')
    );
    var retryBtn = el('button', 'retry-button', '다시 시도');
    retryBtn.type = 'button';
    retryBtn.addEventListener('click', onRetry);
    box.appendChild(retryBtn);
    root.replaceChildren(box);
  }

  function renderEmpty(root) {
    root.setAttribute('aria-busy', 'false');
    var box = el('div', 'status-box');
    box.setAttribute('role', 'status');
    box.appendChild(el('p', 'status-message', '아직 등록된 프로그램이 없습니다.'));
    root.replaceChildren(box);
  }

  function renderApps(root, apps) {
    root.setAttribute('aria-busy', 'false');
    if (apps.length === 0) {
      renderEmpty(root);
      return;
    }

    var isSingle = apps.length === 1;
    var list = el('div', 'app-list');
    for (var i = 0; i < apps.length; i += 1) {
      list.appendChild(createAppCard(apps[i], isSingle));
    }
    root.replaceChildren(list);
  }

  function loadApps(root, isRetry) {
    renderLoading(root);

    fetch(APPS_URL, { cache: isRetry ? 'reload' : 'no-cache' })
      .then(function (response) {
        if (!response.ok) {
          throw new Error('http_' + response.status);
        }
        return response.json();
      })
      .then(function (data) {
        if (!isPlainObject(data) || data.schema !== 1 || !Array.isArray(data.apps)) {
          throw new Error('invalid_schema');
        }

        var validApps = [];
        for (var i = 0; i < data.apps.length; i += 1) {
          var app = sanitizeApp(data.apps[i]);
          if (app) {
            validApps.push(app);
          }
        }
        renderApps(root, validApps);
      })
      .catch(function () {
        renderError(root, function () {
          loadApps(root, true);
        });
      });
  }

  function init() {
    var root = document.getElementById('app-root');
    if (!root) {
      return;
    }
    loadApps(root, false);
  }

  init();
})();
