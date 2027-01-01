(function(){
  "use strict";

  /* ===================== NON-BLOCKING GOOGLE FONTS ===================== */
  const gfLink = document.getElementById('google-fonts');
  if (gfLink) {
    if (gfLink.sheet) gfLink.media = 'all';
    else gfLink.addEventListener('load', () => { gfLink.media = 'all'; }, { once: true });
  }

  /* ===================== STATE ===================== */
  let EVENTS = [];          // Danh sách sự kiện của file đang chọn
  let refDate = new Date(); // Luôn mặc định là ngày hôm nay
  let currentMode = 'month';// 'month' | 'week' | 'agenda'
  let activeFileName = '';
  let FILES_MAP = {};       // { 'filename.ics': [events] }
  let ALL_FILE_NAMES = [];
  let lastFocusedEl = null;

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const MONTH_NAMES_HEADING = (y, m) => 'Tháng ' + (m + 1) + ', ' + y;
  const WEEKDAYS_FULL = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const WEEKDAYS_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

  function pad2(n) { return n < 10 ? ('0' + n) : ('' + n); }
  function startOfWeek(d) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const offset = (x.getDay() + 6) % 7; // Monday=0
    x.setDate(x.getDate() - offset);
    return x;
  }
  function weekHeadingText(d) {
    const mon = startOfWeek(d);
    const sun = new Date(mon);
    sun.setDate(sun.getDate() + 6);
    return pad2(mon.getDate()) + '/' + pad2(mon.getMonth() + 1) + ' – ' + pad2(sun.getDate()) + '/' + pad2(sun.getMonth() + 1) + '/' + sun.getFullYear();
  }
  function dateKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function fmtTime(d) { return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function fmtDateVN(d) { return WEEKDAYS_FULL[d.getDay()] + ', ' + pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear(); }
  function fmtDateShort(d) { return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear(); }

  function eventsForDay(y, m, d) {
    return EVENTS.filter(e => {
      const s = e.start, en = e.end;
      const dayStart = new Date(y, m, d, 0, 0, 0);
      const dayEnd = new Date(y, m, d, 23, 59, 59);
      return s <= dayEnd && en > dayStart;
    }).sort((a, b) => a.start - b.start);
  }

  /* ===================== RENDER: MONTH GRID ===================== */
  function renderMonth() {
    const y = refDate.getFullYear(), m = refDate.getMonth();
    $('#month-heading').textContent = MONTH_NAMES_HEADING(y, m);

    const grid = $('#month-grid');
    grid.replaceChildren();

    const firstOfMonth = new Date(y, m, 1);
    const firstWeekday = (firstOfMonth.getDay() + 6) % 7; // Monday=0
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const daysInPrevMonth = new Date(y, m, 0).getDate();

    const today = new Date();
    const cells = [];

    for (let i = 0; i < firstWeekday; i++) {
      const d = daysInPrevMonth - firstWeekday + 1 + i;
      cells.push({ y: m === 0 ? y - 1 : y, m: m === 0 ? 11 : m - 1, d, outside: true });
    }
    for (let d = 1; d <= daysInMonth; d++) cells.push({ y, m, d, outside: false });
    while (cells.length % 7 !== 0 || cells.length < 35) {
      const lastCell = cells[cells.length - 1];
      const nextDate = new Date(lastCell.y, lastCell.m, lastCell.d + 1);
      cells.push({ y: nextDate.getFullYear(), m: nextDate.getMonth(), d: nextDate.getDate(), outside: true });
    }

    const frag = document.createDocumentFragment();
    for (const c of cells) {
      const cellBtn = document.createElement('button');
      cellBtn.type = 'button';
      cellBtn.className = 'day-cell' + (c.outside ? ' outside' : '');
      const isToday = !c.outside && c.y === today.getFullYear() && c.m === today.getMonth() && c.d === today.getDate();

      const dayEvents = eventsForDay(c.y, c.m, c.d);
      cellBtn.setAttribute('aria-label', fmtDateVN(new Date(c.y, c.m, c.d)) + (dayEvents.length ? ', ' + dayEvents.length + ' sự kiện' : ', không có sự kiện'));

      const numSpan = document.createElement('span');
      numSpan.className = 'date-num' + (isToday ? ' today' : '');
      numSpan.textContent = c.d;
      cellBtn.appendChild(numSpan);

      const maxShow = 3;
      dayEvents.slice(0, maxShow).forEach(ev => {
        const chip = document.createElement('span');
        chip.className = 'event-chip' + (ev.allDay ? ' allday' : '') + ' cat-' + (ev.category || 'normal');
        chip.textContent = ev.allDay ? ev.title : (fmtTime(ev.start) + ' ' + ev.title);
        cellBtn.appendChild(chip);
      });
      if (dayEvents.length > maxShow) {
        const more = document.createElement('span');
        more.className = 'more-link';
        more.textContent = '+' + (dayEvents.length - maxShow) + ' khác';
        cellBtn.appendChild(more);
      }

      cellBtn.addEventListener('click', () => openDayModal(c.y, c.m, c.d));
      frag.appendChild(cellBtn);
    }
    grid.appendChild(frag);
  }

  /* ===================== RENDER: WEEK VIEW ===================== */
  function renderWeek() {
    $('#month-heading').textContent = weekHeadingText(refDate);

    const grid = $('#week-grid');
    grid.replaceChildren();

    const mon = startOfWeek(refDate);
    const today = new Date();
    const frag = document.createDocumentFragment();

    for (let i = 0; i < 7; i++) {
      const d = new Date(mon); d.setDate(mon.getDate() + i);
      const y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
      const isToday = y === today.getFullYear() && m === today.getMonth() && day === today.getDate();

      const col = document.createElement('div');
      col.className = 'week-day-col';

      const head = document.createElement('div');
      head.className = 'week-day-head' + (d.getDay() === 0 ? ' sun' : '');

      const wdName = document.createElement('div');
      wdName.className = 'wd-name';
      wdName.textContent = WEEKDAYS_SHORT[d.getDay()];
      head.appendChild(wdName);

      const wdNum = document.createElement('div');
      wdNum.className = 'wd-num' + (isToday ? ' today' : '');
      wdNum.textContent = day;
      head.appendChild(wdNum);
      col.appendChild(head);

      const evWrap = document.createElement('div');
      evWrap.className = 'week-events';
      const dayEvents = eventsForDay(y, m, day);
      if (dayEvents.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'week-empty';
        empty.textContent = '—';
        evWrap.appendChild(empty);
      } else {
        for (const ev of dayEvents) {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'week-event-item' + (ev.allDay ? ' allday' : '') + ' cat-' + (ev.category || 'normal');

          const timeSpan = document.createElement('span');
          timeSpan.className = 'week-event-time';
          timeSpan.textContent = ev.allDay ? 'Cả ngày' : fmtTime(ev.start) + '–' + fmtTime(ev.end);
          item.appendChild(timeSpan);

          const titleSpan = document.createElement('span');
          titleSpan.className = 'week-event-title';
          titleSpan.textContent = ev.title;
          item.appendChild(titleSpan);

          item.addEventListener('click', () => openEventModal(ev));
          evWrap.appendChild(item);
        }
      }
      col.appendChild(evWrap);
      frag.appendChild(col);
    }
    grid.appendChild(frag);
  }

  /* ===================== RENDER: AGENDA ===================== */
  function renderAgenda() {
    const list = $('#agenda-list');
    list.replaceChildren();
    if (EVENTS.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'Không có sự kiện nào.';
      list.appendChild(empty);
      return;
    }
    const groups = {};
    const order = [];
    for (const ev of EVENTS) {
      const key = dateKey(ev.start);
      if (!groups[key]) { groups[key] = []; order.push(key); }
      groups[key].push(ev);
    }
    const frag = document.createDocumentFragment();
    for (const key of order) {
      const evs = groups[key];
      const groupDiv = document.createElement('div');
      groupDiv.className = 'agenda-group';
      const dateDiv = document.createElement('div');
      dateDiv.className = 'agenda-date';
      dateDiv.textContent = fmtDateVN(evs[0].start);
      groupDiv.appendChild(dateDiv);
      for (const ev of evs) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'agenda-item cat-' + (ev.category || 'normal');
        const time = document.createElement('span');
        time.className = 'agenda-time mono';
        time.textContent = ev.allDay ? 'Cả ngày' : (fmtTime(ev.start) + '–' + fmtTime(ev.end));
        const main = document.createElement('span');
        main.className = 'agenda-main';
        const title = document.createElement('span');
        title.className = 'agenda-title';
        title.textContent = ev.title;
        main.appendChild(title);
        if (ev.location) {
          const meta = document.createElement('span');
          meta.className = 'agenda-meta';
          meta.textContent = '📍 ' + ev.location;
          main.appendChild(meta);
        }
        item.appendChild(time);
        item.appendChild(main);
        item.addEventListener('click', () => openEventModal(ev));
        groupDiv.appendChild(item);
      }
      frag.appendChild(groupDiv);
    }
    list.appendChild(frag);
  }

  /* ===================== MODAL ===================== */
  const CATEGORY_LABELS = {
    normal: 'Lịch học thường',
    midterm: 'Thi giữa học phần',
    practical: 'Lịch thực hành',
    final: 'Thi cuối học phần',
    holiday: 'Lịch nghỉ lễ'
  };

  function showModal() {
    lastFocusedEl = document.activeElement;
    const overlay = $('#modal-overlay');
    overlay.hidden = false;
    $('#modal-close').focus();
  }

  function closeModal() {
    const overlay = $('#modal-overlay');
    if (overlay.hidden) return;
    overlay.hidden = true;
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
    }
    lastFocusedEl = null;
  }

  function openDayModal(y, m, d) {
    const evs = eventsForDay(y, m, d);
    $('#modal-date').textContent = fmtDateVN(new Date(y, m, d));
    const body = $('#modal-body');
    body.replaceChildren();
    if (evs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'Không có sự kiện nào trong ngày này.';
      body.appendChild(empty);
    } else {
      for (const ev of evs) body.appendChild(renderEventDetail(ev));
    }
    showModal();
  }

  function openEventModal(ev) {
    $('#modal-date').textContent = fmtDateVN(ev.start);
    const body = $('#modal-body');
    body.replaceChildren();
    body.appendChild(renderEventDetail(ev));
    showModal();
  }

  function makeDetailRow(labelText, valueText, extraClass) {
    const r = document.createElement('div');
    r.className = 'ev-detail-row';
    const lbl = document.createElement('span');
    lbl.className = 'lbl';
    lbl.textContent = labelText;
    const val = document.createElement('span');
    if (extraClass) val.className = extraClass;
    val.textContent = valueText;
    r.appendChild(lbl);
    r.appendChild(val);
    return r;
  }

  function renderEventDetail(ev) {
    const wrap = document.createElement('div');
    wrap.className = 'ev-detail';

    const cat = ev.category || 'normal';
    const badge = document.createElement('div');
    badge.className = 'cat-badge cat-' + cat;
    badge.textContent = CATEGORY_LABELS[cat] || CATEGORY_LABELS.normal;
    wrap.appendChild(badge);

    const title = document.createElement('div');
    title.className = 'ev-detail-title';
    title.textContent = ev.title;
    wrap.appendChild(title);

    const timeText = ev.allDay
      ? 'Cả ngày, ' + fmtDateShort(ev.start)
      : fmtTime(ev.start) + ' – ' + fmtTime(ev.end) + ', ' + fmtDateShort(ev.start);
    wrap.appendChild(makeDetailRow('Thời gian', timeText));

    if (ev.location) {
      wrap.appendChild(makeDetailRow('Địa điểm', ev.location));
    }
    if (ev.description) {
      wrap.appendChild(makeDetailRow('Mô tả', ev.description, 'ev-detail-desc'));
    }
    return wrap;
  }

  $('#modal-close').addEventListener('click', closeModal);
  $('#modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'modal-overlay') closeModal();
  });

  function trapModalFocus(e) {
    const overlay = $('#modal-overlay');
    if (overlay.hidden || e.key !== 'Tab') return;
    const focusables = Array.from(overlay.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
      .filter(el => !el.disabled && el.offsetParent !== null);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('#modal-overlay').hidden) {
        closeModal();
      } else {
        closePickerMenu(true);
      }
      return;
    }
    trapModalFocus(e);
  });

  /* ===================== CONTROLS & NAVIGATION ===================== */
  function updateHeading() {
    $('#month-heading').textContent = currentMode === 'week'
      ? weekHeadingText(refDate)
      : (currentMode === 'agenda' ? 'Lịch trình' : MONTH_NAMES_HEADING(refDate.getFullYear(), refDate.getMonth()));
  }

  function renderAll() {
    if (currentMode === 'month') renderMonth();
    else if (currentMode === 'week') renderWeek();
    else if (currentMode === 'agenda') renderAgenda();
    updateHeading();
  }

  function setMode(mode) {
    currentMode = mode;
    const isMonth = mode === 'month';
    const isWeek = mode === 'week';
    const isAgenda = mode === 'agenda';
    $('#seg-month').classList.toggle('active', isMonth);
    $('#seg-week').classList.toggle('active', isWeek);
    $('#seg-agenda').classList.toggle('active', isAgenda);
    $('#seg-month').setAttribute('aria-pressed', String(isMonth));
    $('#seg-week').setAttribute('aria-pressed', String(isWeek));
    $('#seg-agenda').setAttribute('aria-pressed', String(isAgenda));
    $('#month-view').hidden = !isMonth;
    $('#week-view').hidden = !isWeek;
    $('#agenda-view').hidden = !isAgenda;
    renderAll();
  }

  function shiftRef(direction) {
    if (currentMode === 'week') {
      refDate = new Date(refDate.getTime() + direction * 7 * 86400000);
    } else {
      refDate = new Date(refDate.getFullYear(), refDate.getMonth() + direction, 1);
    }
    renderAll();
  }

  $('#btn-prev').addEventListener('click', () => shiftRef(-1));
  $('#btn-next').addEventListener('click', () => shiftRef(1));
  $('#btn-today').addEventListener('click', () => {
    refDate = new Date();
    renderAll();
  });

  $('#seg-month').addEventListener('click', () => setMode('month'));
  $('#seg-week').addEventListener('click', () => setMode('week'));
  $('#seg-agenda').addEventListener('click', () => setMode('agenda'));

  /* ===================== ICS PICKER DROPDOWN ===================== */
  function closePickerMenu(restoreFocus) {
    const pickerMenu = $('#ics-picker-menu');
    const pickerBtn = $('#ics-picker-btn');
    const picker = $('#ics-picker');
    if (!pickerMenu || pickerMenu.hidden) return;
    pickerMenu.hidden = true;
    if (picker) picker.classList.remove('open');
    if (pickerBtn) {
      pickerBtn.setAttribute('aria-expanded', 'false');
      if (restoreFocus) pickerBtn.focus();
    }
  }

  function initIcsPicker(fileNames) {
    const pickerMenu = $('#ics-picker-menu');
    const pickerBtn = $('#ics-picker-btn');
    const picker = $('#ics-picker');
    if (!pickerMenu || !fileNames || !fileNames.length) return;

    pickerMenu.replaceChildren();
    fileNames.forEach(fname => {
      const loaded = Object.prototype.hasOwnProperty.call(FILES_MAP, fname);
      const evCount = loaded ? FILES_MAP[fname].length : null;
      const isSelected = fname === activeFileName;
      const item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(isSelected));
      item.className = 'ics-menu-item' + (isSelected ? ' active' : '');
      item.dataset.file = fname;

      const nameSpan = document.createElement('span');
      nameSpan.className = 'ics-item-name';
      nameSpan.textContent = fname;
      item.appendChild(nameSpan);

      const countSpan = document.createElement('span');
      countSpan.className = 'ics-item-count';
      countSpan.textContent = evCount === null ? '...' : (evCount + ' sự kiện');
      item.appendChild(countSpan);

      item.addEventListener('click', (e) => {
        e.stopPropagation();
        switchIcsFile(fname);
        closePickerMenu(true);
      });

      item.addEventListener('keydown', (e) => {
        const items = $$('.ics-menu-item');
        const idx = items.indexOf(item);
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          items[(idx + 1) % items.length].focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          items[(idx - 1 + items.length) % items.length].focus();
        }
      });

      pickerMenu.appendChild(item);
    });

    if (pickerBtn && !pickerBtn._hasClick) {
      pickerBtn._hasClick = true;
      pickerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = pickerMenu.hidden;
        pickerMenu.hidden = !willOpen;
        if (picker) picker.classList.toggle('open', willOpen);
        pickerBtn.setAttribute('aria-expanded', String(willOpen));
        if (willOpen) {
          const activeItem = pickerMenu.querySelector('.ics-menu-item.active') || pickerMenu.querySelector('.ics-menu-item');
          if (activeItem) activeItem.focus();
        }
      });
    }

    if (!document._hasPickerOutsideClick) {
      document._hasPickerOutsideClick = true;
      document.addEventListener('click', (e) => {
        if (picker && !picker.contains(e.target)) {
          closePickerMenu(false);
        }
      });
    }
  }

  function switchIcsFile(fileName) {
    if (!FILES_MAP[fileName]) return;
    activeFileName = fileName;
    localStorage.setItem('tkb_classic_active_file', fileName);

    EVENTS = FILES_MAP[fileName];
    $('#current-ics-name').textContent = fileName;
    $('#status-tag').textContent = EVENTS.length + ' sự kiện';

    $$('.ics-menu-item').forEach(el => {
      const isActive = el.dataset.file === fileName;
      el.classList.toggle('active', isActive);
      el.setAttribute('aria-selected', String(isActive));
    });

    // Mặc định là ngày hôm nay
    refDate = new Date();
    renderAll();
  }

  /* ===================== LOAD FILES FROM ICS/ FOLDER ===================== */
  async function fetchAndParseIcs(fname) {
    const res = await fetch("ics/" + fname);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    FILES_MAP[fname] = IcsParser.parseIcs(text);
    return fname;
  }

  async function loadFilesFromIcsFolder() {
    let fileList = ["01_Y2C.ics", "02_Ck_iu.ics", "03_Chinh.ics"];

    // 1. Thử đọc danh sách file từ ics/files.json
    try {
      const res = await fetch("ics/files.json");
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json) && json.length > 0) fileList = json;
      }
    } catch (err) {
      console.log("Dùng danh sách ics mặc định");
    }

    ALL_FILE_NAMES = fileList;
    const saved = localStorage.getItem('tkb_classic_active_file');
    const primaryFile = (saved && fileList.includes(saved)) ? saved : fileList[0];
    const remainingFiles = fileList.filter(f => f !== primaryFile);

    // 2. Tải & hiển thị ngay file đang chọn để tránh chuỗi waterfall tuần tự
    let primaryLoaded = false;
    try {
      await fetchAndParseIcs(primaryFile);
      primaryLoaded = true;
      activeFileName = primaryFile;
      initIcsPicker(ALL_FILE_NAMES);
      switchIcsFile(activeFileName);
    } catch (err) {
      console.warn("Lỗi tải file ics/" + primaryFile, err);
    }

    // 3. Tải song song các file .ics còn lại ở nền
    if (remainingFiles.length > 0) {
      await Promise.allSettled(
        remainingFiles.map(fname =>
          fetchAndParseIcs(fname).catch(err => {
            console.warn("Lỗi tải file ics/" + fname, err);
          })
        )
      );
    }

    const availableNames = fileList.filter(f => Object.prototype.hasOwnProperty.call(FILES_MAP, f));
    if (availableNames.length === 0) {
      $('#current-ics-name').textContent = 'Không có dữ liệu';
      $('#status-tag').textContent = 'Chưa có file .ics';
      return;
    }

    if (!primaryLoaded) {
      activeFileName = availableNames[0];
      initIcsPicker(availableNames);
      switchIcsFile(activeFileName);
    } else {
      // Cập nhật lại số lượng sự kiện cho các file nền
      initIcsPicker(availableNames);
    }
  }

  /* ===================== TỰ ĐỘNG SANG NGÀY MỚI (MIDNIGHT WATCHER) ===================== */
  let lastCheckedDate = new Date().toDateString();
  setInterval(() => {
    const todayStr = new Date().toDateString();
    if (todayStr !== lastCheckedDate) {
      lastCheckedDate = todayStr;
      renderAll();
    }
  }, 15000);

  /* ===================== SERVICE WORKER ===================== */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(err => console.log('SW fail:', err));
    });
  }

  // Khởi động khi tải xong trang: render khung lịch ngay để giảm CLS trước khi dữ liệu .ics về
  document.addEventListener('DOMContentLoaded', () => {
    renderAll();
    loadFilesFromIcsFolder();
  });

})();
