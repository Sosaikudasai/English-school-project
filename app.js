(function () {
  'use strict';

  var CONFIG = Object.assign({
    endpoint: '',
    demo: false,
    formVersion: '1.0'
  }, window.SURVEY_CONFIG || {});

  var params = new URLSearchParams(window.location.search);
  var DEMO = CONFIG.demo === true || params.get('demo') === '1';
  var ENDPOINT = String(CONFIG.endpoint || '').trim();

  var form = document.getElementById('survey-form');
  var steps = Array.prototype.slice.call(form.querySelectorAll('.step'));
  var progressWrap = document.getElementById('progress-wrap');
  var progressFill = document.getElementById('progress-fill');
  var progressLabel = document.getElementById('progress-label');
  var progressBar = document.getElementById('progress-bar');
  var successScreen = document.getElementById('success-screen');
  var draftBanner = document.getElementById('draft-banner');
  var endpointNote = document.getElementById('endpoint-note');
  var submitBtn = document.getElementById('submit-btn');
  var submitError = document.getElementById('submit-error');
  var demoNote = document.getElementById('demo-note');
  var napFields = document.getElementById('nap-fields');
  var pdssList = document.getElementById('pdss-list');

  var TOTAL_STEPS = 6;
  var currentStep = 0;
  var startedAt = null;
  var submitted = false;
  var submissionId = makeId();

  if (!ENDPOINT && !DEMO) {
    draftBanner.hidden = false;
    endpointNote.hidden = false;
    submitBtn.disabled = true;
  }

  // ---------- PDSS-R ----------
  var PDSS_ITEMS = [
    'Как часто вы засыпаете или чувствуете сонливость во время занятий?',
    'Как часто вы засыпаете или чувствуете сонливость, выполняя домашнее задание?',
    'Чувствуете ли вы себя обычно бодрым большую часть дня?',
    'Как часто вы чувствуете себя уставшим и раздражительным в течение дня?',
    'Как часто вы испытываете трудности пробуждения по утрам?',
    'Как часто вы снова засыпаете после того, как проснётесь утром?',
    'Как часто вам нужна посторонняя помощь, чтобы проснуться утром?',
    'Как часто вы думаете, что вам не хватает сна?'
  ];

  var PDSS_OPTIONS = [
    ['0', 'Никогда'],
    ['1', 'Редко'],
    ['2', 'Иногда'],
    ['3', 'Часто'],
    ['4', 'Всегда']
  ];

  function renderPdss() {
    PDSS_ITEMS.forEach(function (text, index) {
      var fieldset = document.createElement('fieldset');
      fieldset.className = 'field pdss-item';

      var legend = document.createElement('legend');
      var qnum = document.createElement('span');
      qnum.className = 'qnum';
      qnum.textContent = String(index + 1);
      legend.appendChild(qnum);
      legend.appendChild(document.createTextNode(text));
      fieldset.appendChild(legend);

      var likert = document.createElement('div');
      likert.className = 'likert';

      PDSS_OPTIONS.forEach(function (opt) {
        var label = document.createElement('label');
        var input = document.createElement('input');
        input.type = 'radio';
        input.name = 'pdss_' + (index + 1);
        input.value = opt[0];
        if (opt[0] === '0') input.required = true;
        var span = document.createElement('span');
        span.textContent = opt[1];
        label.appendChild(input);
        label.appendChild(span);
        likert.appendChild(label);
      });

      fieldset.appendChild(likert);

      var error = document.createElement('p');
      error.className = 'field-error';
      error.setAttribute('role', 'alert');
      fieldset.appendChild(error);
      pdssList.appendChild(fieldset);
    });
  }

  // ---------- Навигация ----------
  function showStep(index) {
    if (index < 0 || index >= steps.length) return;
    currentStep = index;
    steps.forEach(function (step, i) {
      step.hidden = i !== index;
    });

    if (index === 0) {
      progressWrap.hidden = true;
    } else {
      progressWrap.hidden = false;
      var percent = Math.round((index / TOTAL_STEPS) * 100);
      progressLabel.textContent = 'Шаг ' + index + ' из ' + TOTAL_STEPS;
      progressFill.style.width = percent + '%';
      progressBar.setAttribute('aria-valuenow', String(percent));
    }

    var heading = steps[index].querySelector('h1, h2');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- Ошибки ----------
  function clearErrors(root) {
    root.querySelectorAll('.field-error').forEach(function (el) {
      el.textContent = '';
    });
    root.querySelectorAll('[aria-invalid="true"]').forEach(function (el) {
      el.removeAttribute('aria-invalid');
    });
  }

  function errorContainerFor(el) {
    return el.closest('.field') || el.closest('.pdss-item') || el.closest('.consent-box');
  }

  function setError(el, message) {
    var field = errorContainerFor(el);
    if (!field) return;
    var err = field.querySelector('.field-error');
    if (err) err.textContent = message;
    field.querySelectorAll('input').forEach(function (input) {
      input.setAttribute('aria-invalid', 'true');
    });
  }

  function constraintMessage(el) {
    if (el.validity.valueMissing) return 'Ответьте на этот вопрос.';
    if (el.validity.badInput) return 'Введите число.';
    if (el.validity.rangeUnderflow) return 'Минимальное значение — ' + el.min + '.';
    if (el.validity.rangeOverflow) return 'Максимальное значение — ' + el.max + '.';
    if (el.validity.stepMismatch) return 'Введите целое число.';
    return 'Проверьте формат ответа.';
  }

  function isValidTime(value) {
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  }

  function isVisible(el) {
    return !el.disabled && !el.closest('[hidden]');
  }

  function validateSingleInput(el) {
    if (!el || !isVisible(el)) return true;
    var value = el.value.trim();
    if (el.required && value === '') {
      setError(el, 'Ответьте на этот вопрос.');
      return false;
    }
    if (value === '') return true;

    if (el.type === 'time') {
      if (!isValidTime(value)) {
        setError(el, 'Укажите время в формате ЧЧ:ММ.');
        return false;
      }
    }
    if (el.type === 'number' && !el.checkValidity()) {
      setError(el, constraintMessage(el));
      return false;
    }
    return true;
  }

  function validateStep(stepEl) {
    clearErrors(stepEl);
    var valid = true;
    var firstBad = null;

    // Текстовые, числовые и временные поля
    stepEl.querySelectorAll('input').forEach(function (el) {
      if (el.type === 'radio' || el.type === 'checkbox' || el.type === 'hidden') return;
      if (!isVisible(el)) return;
      if (!validateSingleInput(el)) {
        valid = false;
        if (!firstBad) firstBad = el;
      }
    });

    // Группы радиокнопок
    var radioNames = [];
    stepEl.querySelectorAll('input[type="radio"][required]').forEach(function (radio) {
      if (!isVisible(radio)) return;
      if (radioNames.indexOf(radio.name) === -1) radioNames.push(radio.name);
    });

    radioNames.forEach(function (name) {
      var checked = form.querySelector('input[type="radio"][name="' + name + '"]:checked');
      if (!checked) {
        var any = stepEl.querySelector('input[type="radio"][name="' + name + '"]');
        if (any) {
          setError(any, 'Выберите один из вариантов.');
          valid = false;
          if (!firstBad) firstBad = any;
        }
      }
    });

    // Обязательные чекбоксы (кроме согласия — оно проверяется отдельно)
    stepEl.querySelectorAll('input[type="checkbox"][required]').forEach(function (el) {
      if (!isVisible(el)) return;
      if (!el.checked) {
        setError(el, 'Отметьте этот пункт.');
        valid = false;
        if (!firstBad) firstBad = el;
      }
    });

    // Дополнительная проверка сна
    if (stepEl.id === 'step-school' || stepEl.id === 'step-free') {
      var suffix = stepEl.id === 'step-school' ? '_w' : '_f';
      var bed = form.elements['bed' + suffix].value;
      var wake = form.elements['wake' + suffix].value;
      var latency = Number(form.elements['latency' + suffix].value);
      if (isValidTime(bed) && isValidTime(wake) && Number.isFinite(latency)) {
        var sb = sleepBlock(bed, latency, wake);
        if (sb && (sb.duration <= 0 || sb.duration > 18)) {
          setError(form.elements['wake' + suffix], 'Проверьте время: получилось ' + formatDuration(sb.duration) + ' сна.');
          valid = false;
          if (!firstBad) firstBad = form.elements['wake' + suffix];
        }
      }
    }

    // Дневной сон
    if (stepEl.id === 'step-general') {
      var napsYes = form.querySelector('input[name="naps"]:checked');
      if (napsYes && napsYes.value === '1') {
        ['nap_days', 'nap_duration'].forEach(function (name) {
          var el = form.elements[name];
          el.required = true;
          if (!validateSingleInput(el)) {
            valid = false;
            if (!firstBad) firstBad = el;
          }
        });
      } else {
        form.elements.nap_days.required = false;
        form.elements.nap_duration.required = false;
      }
    }

    if (!valid && firstBad) {
      firstBad.focus({ preventScroll: false });
    }
    return valid;
  }

  // ---------- Валидация согласия ----------
  function validateConsent() {
    var boxes = [
      form.elements.consent_grade,
      form.elements.consent_voluntary,
      form.elements.consent_parents
    ];
    var allChecked = boxes.every(function (box) { return box.checked; });
    var err = document.getElementById('consent-error');
    err.textContent = allChecked ? '' : 'Чтобы начать, отметьте все три пункта.';
    boxes.forEach(function (box) {
      if (allChecked) box.removeAttribute('aria-invalid');
      else if (!box.checked) box.setAttribute('aria-invalid', 'true');
    });
    if (!allChecked) {
      var first = boxes.find(function (box) { return !box.checked; });
      if (first) first.focus();
    }
    return allChecked;
  }

  // ---------- Расчёт MCTQ ----------
  function parseTime(value) {
    var match = /^(\d{2}):(\d{2})$/.exec(value || '');
    if (!match) return null;
    var h = Number(match[1]);
    var m = Number(match[2]);
    if (h > 23 || m > 59) return null;
    return h + m / 60;
  }

  function bedtimeToHours(clockHours) {
    return clockHours >= 12 ? clockHours - 24 : clockHours;
  }

  function sleepBlock(bed, latencyMin, wake) {
    var bedHours = parseTime(bed);
    var wakeHours = parseTime(wake);
    var latency = Number(latencyMin);
    if (bedHours === null || wakeHours === null || !Number.isFinite(latency)) return null;

    var onset = bedtimeToHours(bedHours) + latency / 60;
    var duration = wakeHours - onset;
    var midpoint = (onset + wakeHours) / 2;
    return {
      onset: onset,
      wake: wakeHours,
      duration: duration,
      midpoint: midpoint
    };
  }

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  function computeAll(payload) {
    var m = payload.mctq;
    var work = sleepBlock(m.bed_w, m.latency_w, m.wake_w);
    var free = sleepBlock(m.bed_f, m.latency_f, m.wake_f);

    var msw = work.midpoint;
    var msf = free.midpoint;
    var sjl = msf - msw;
    var sleepDebt = Math.max(0, free.duration - work.duration);
    var msfsc = free.duration > work.duration
      ? msf - (free.duration - work.duration) / 2
      : msf;

    var schoolDays = Number(m.school_days) || 5;
    var weeklySleep = (schoolDays * work.duration + (7 - schoolDays) * free.duration) / 7;

    var pdssTotal = payload.pdss.reduce(function (sum, value, index) {
      return sum + (index === 2 ? 4 - value : value);
    }, 0);

    var gradeValues = ['math', 'russian', 'social', 'biology']
      .map(function (key) { return payload.grades[key]; })
      .filter(function (value) { return typeof value === 'number' && Number.isFinite(value); });
    var gradesMean = gradeValues.length
      ? gradeValues.reduce(function (a, b) { return a + b; }, 0) / gradeValues.length
      : null;

    return {
      sd_w_h: round2(work.duration),
      sd_f_h: round2(free.duration),
      msw_h: round2(msw),
      msf_h: round2(msf),
      sjl_h: round2(sjl),
      msfsc_h: round2(msfsc),
      sleep_debt_h: round2(sleepDebt),
      weekly_sleep_h: round2(weeklySleep),
      pdss_total: pdssTotal,
      grades_mean: gradesMean === null ? null : round2(gradesMean),
      grades_count: gradeValues.length
    };
  }

  // ---------- Оценки ----------
  function parseGrade(value) {
    var cleaned = String(value || '').trim().replace(',', '.');
    if (!/^[2-5](\.\d)?$/.test(cleaned)) return null;
    var num = Number(cleaned);
    if (!Number.isFinite(num) || num < 2 || num > 5) return null;
    return num;
  }

  function updateGradeAverage() {
    var values = [];
    ['math', 'russian', 'social', 'biology'].forEach(function (subject) {
      var input = form.elements['grade_' + subject];
      var unknown = form.elements['grade_' + subject + '_unknown'];
      if (unknown.checked) return;
      var num = parseGrade(input.value);
      if (num !== null) values.push(num);
    });
    var target = document.getElementById('grade-average');
    if (values.length) {
      var avg = values.reduce(function (a, b) { return a + b; }, 0) / values.length;
      target.textContent = 'Средний балл по указанным предметам: ' + avg.toFixed(2).replace('.', ',');
    } else {
      target.textContent = '';
    }
  }

  function validateGrades() {
    var errorEl = document.getElementById('grades-error');
    errorEl.textContent = '';
    var valid = true;
    var firstBad = null;
    var count = 0;

    ['math', 'russian', 'social', 'biology'].forEach(function (subject) {
      var input = form.elements['grade_' + subject];
      var unknown = form.elements['grade_' + subject + '_unknown'];
      input.removeAttribute('aria-invalid');
      if (unknown.checked) return;

      var raw = input.value.trim();
      if (raw === '') {
        input.setAttribute('aria-invalid', 'true');
        valid = false;
        if (!firstBad) firstBad = input;
        return;
      }
      if (parseGrade(raw) === null) {
        input.setAttribute('aria-invalid', 'true');
        valid = false;
        if (!firstBad) firstBad = input;
        return;
      }
      count += 1;
    });

    if (!valid) {
      errorEl.textContent = 'Укажите средний балл от 2,0 до 5,0 (например, 4,5) или отметьте «Затрудняюсь ответить».';
    } else if (count === 0) {
      errorEl.textContent = 'Укажите средний балл хотя бы по одному предмету.';
      valid = false;
    }

    if (!valid && firstBad) firstBad.focus();
    return valid;
  }

  // ---------- Сбор данных ----------
  function radioValue(name) {
    var checked = form.querySelector('input[name="' + name + '"]:checked');
    return checked ? checked.value : null;
  }

  function numberValue(name) {
    var el = form.elements[name];
    if (!el || el.value.trim() === '') return null;
    var num = Number(el.value);
    return Number.isFinite(num) ? num : null;
  }

  function buildPayload() {
    var noAlarmDays = Array.prototype.slice
      .call(form.querySelectorAll('input[name="no_alarm_days"]:checked'))
      .map(function (el) { return el.value; })
      .join(',');

    var grades = {};
    ['math', 'russian', 'social', 'biology'].forEach(function (subject) {
      var unknown = form.elements['grade_' + subject + '_unknown'].checked;
      grades[subject] = unknown ? null : parseGrade(form.elements['grade_' + subject].value);
    });

    var pdss = [];
    for (var i = 1; i <= 8; i += 1) {
      pdss.push(Number(radioValue('pdss_' + i)));
    }

    var napsYes = radioValue('naps') === '1';

    var payload = {
      submission_id: submissionId,
      form_version: CONFIG.formVersion,
      submitted_at: new Date().toISOString(),
      started_at: startedAt ? startedAt.toISOString() : null,
      duration_sec: startedAt ? Math.round((Date.now() - startedAt.getTime()) / 1000) : null,
      source: window.location.hostname || 'local',
      consent: {
        grade: form.elements.consent_grade.checked,
        voluntary: form.elements.consent_voluntary.checked,
        parents: form.elements.consent_parents.checked
      },
      mctq: {
        bed_w: form.elements.bed_w.value,
        latency_w: numberValue('latency_w'),
        wake_w: form.elements.wake_w.value,
        fresh_w: numberValue('fresh_w'),
        alarm_w: radioValue('alarm_w') === '1',
        bed_f: form.elements.bed_f.value,
        latency_f: numberValue('latency_f'),
        wake_f: form.elements.wake_f.value,
        fresh_f: numberValue('fresh_f'),
        alarm_f: radioValue('alarm_f') === '1',
        no_alarm_days: noAlarmDays,
        school_days: numberValue('school_days'),
        naps: napsYes,
        nap_days: napsYes ? numberValue('nap_days') : null,
        nap_duration: napsYes ? numberValue('nap_duration') : null
      },
      pdss: pdss,
      grades: grades
    };

    payload.computed = computeAll(payload);
    return payload;
  }

  // ---------- Форматирование ----------
  function formatDuration(hours) {
    var totalMin = Math.round(Math.abs(hours) * 60);
    var h = Math.floor(totalMin / 60);
    var m = totalMin % 60;
    var sign = hours < 0 ? '−' : '';
    if (h && m) return sign + h + ' ч ' + m + ' мин';
    if (h) return sign + h + ' ч';
    return sign + m + ' мин';
  }

  function formatTime(value) {
    return value || '—';
  }

  function formatMinutes(value) {
    return value === null || value === undefined ? '—' : value + ' мин';
  }

  function formatBool(value) {
    return value ? 'Да' : 'Нет';
  }

  function formatGrade(value) {
    if (value === null || value === undefined) return 'Затрудняюсь';
    return String(value).replace('.', ',');
  }

  // ---------- Проверка перед отправкой ----------
  function addReviewBlock(title, rows) {
    var block = document.createElement('div');
    block.className = 'review-block';
    var heading = document.createElement('h3');
    heading.textContent = title;
    block.appendChild(heading);

    var dl = document.createElement('dl');
    rows.forEach(function (row) {
      var dt = document.createElement('dt');
      dt.textContent = row[0];
      var dd = document.createElement('dd');
      dd.textContent = row[1];
      dl.appendChild(dt);
      dl.appendChild(dd);
    });
    block.appendChild(dl);
    return block;
  }

  function renderReview() {
    var payload = buildPayload();
    var m = payload.mctq;
    var summary = document.getElementById('review-summary');
    summary.textContent = '';

    summary.appendChild(addReviewBlock('Учебные дни', [
      ['Отбой', formatTime(m.bed_w)],
      ['Засыпание', formatMinutes(m.latency_w)],
      ['Подъём', formatTime(m.wake_w)],
      ['Бодрость после пробуждения', formatMinutes(m.fresh_w)],
      ['Будильник', formatBool(m.alarm_w)]
    ]));

    summary.appendChild(addReviewBlock('Свободные дни', [
      ['Отбой', formatTime(m.bed_f)],
      ['Засыпание', formatMinutes(m.latency_f)],
      ['Подъём', formatTime(m.wake_f)],
      ['Бодрость после пробуждения', formatMinutes(m.fresh_f)],
      ['Будильник', formatBool(m.alarm_f)]
    ]));

    summary.appendChild(addReviewBlock('Общие вопросы', [
      ['Дни без будильника', m.no_alarm_days || '—'],
      ['Учебных дней в неделю', m.school_days === null ? '—' : String(m.school_days)],
      ['Дневной сон', m.naps ? 'Да' + (m.nap_days ? ', ' + m.nap_days + ' дн./нед.' : '') + (m.nap_duration ? ', ' + m.nap_duration + ' мин' : '') : 'Нет']
    ]));

    summary.appendChild(addReviewBlock('Дневная сонливость', [
      ['Ответы на вопросы PDSS-R', 'Отмечены все 8 пунктов']
    ]));

    summary.appendChild(addReviewBlock('Успеваемость', [
      ['Математика', formatGrade(payload.grades.math)],
      ['Русский язык', formatGrade(payload.grades.russian)],
      ['Обществознание', formatGrade(payload.grades.social)],
      ['Биология', formatGrade(payload.grades.biology)]
    ]));
  }

  // ---------- Отправка ----------
  function showSuccess(isDemo) {
    form.hidden = true;
    progressWrap.hidden = true;
    successScreen.hidden = false;
    demoNote.hidden = !isDemo;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSubmit() {
    if (submitted) return;
    submitError.textContent = '';

    if (document.getElementById('website').value.trim() !== '') {
      submitted = true;
      showSuccess(false);
      return;
    }

    if (!ENDPOINT && !DEMO) {
      endpointNote.hidden = false;
      submitError.textContent = 'Приём ответов ещё не настроен. Сообщите организатору.';
      return;
    }

    var payload = buildPayload();
    submitBtn.disabled = true;
    submitBtn.textContent = 'Отправляем…';

    try {
      if (DEMO) {
        var key = 'chronotype_demo_submissions_v1';
        var list = [];
        try {
          list = JSON.parse(window.localStorage.getItem(key) || '[]');
        } catch (e) {
          list = [];
        }
        list.push(payload);
        window.localStorage.setItem(key, JSON.stringify(list));
        await new Promise(function (resolve) { setTimeout(resolve, 250); });
      } else {
        var controller = new AbortController();
        var timer = setTimeout(function () { controller.abort(); }, 30000);
        try {
          await fetch(ENDPOINT, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload),
            signal: controller.signal
          });
        } finally {
          clearTimeout(timer);
        }
      }

      submitted = true;
      showSuccess(DEMO);
    } catch (err) {
      submitError.textContent = 'Не удалось отправить ответы. Проверьте интернет-соединение и попробуйте ещё раз.';
    } finally {
      submitBtn.disabled = !ENDPOINT && !DEMO;
      submitBtn.textContent = 'Отправить анонимно';
    }
  }

  // ---------- Вспомогательные ----------
  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'sub-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function updateSleepHint(kind) {
    var suffix = kind === 'school' ? '_w' : '_f';
    var bed = form.elements['bed' + suffix].value;
    var latency = form.elements['latency' + suffix].value;
    var wake = form.elements['wake' + suffix].value;
    var hint = document.getElementById(kind === 'school' ? 'hint-school' : 'hint-free');

    if (!isValidTime(bed) || !isValidTime(wake) || latency === '') {
      hint.textContent = '';
      hint.classList.remove('is-warn');
      return;
    }

    var sb = sleepBlock(bed, Number(latency), wake);
    if (!sb) {
      hint.textContent = '';
      hint.classList.remove('is-warn');
      return;
    }

    if (sb.duration <= 0 || sb.duration > 18) {
      hint.textContent = 'Получается ' + formatDuration(sb.duration) + ' — проверьте время.';
      hint.classList.add('is-warn');
    } else {
      hint.textContent = 'Получается ' + formatDuration(sb.duration) + ' сна.';
      hint.classList.toggle('is-warn', sb.duration < 3 || sb.duration > 12);
    }
  }

  function syncNaps() {
    var napsYes = radioValue('naps') === '1';
    napFields.hidden = !napsYes;
    if (!napsYes) {
      form.elements.nap_days.value = '';
      form.elements.nap_duration.value = '';
      form.elements.nap_days.required = false;
      form.elements.nap_duration.required = false;
      clearErrors(napFields);
    }
  }

  // ---------- Навешивание обработчиков ----------
  renderPdss();

  document.getElementById('start-btn').addEventListener('click', function () {
    if (!validateConsent()) return;
    startedAt = new Date();
    showStep(1);
  });

  form.querySelectorAll('.next-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var stepEl = steps[currentStep];
      if (stepEl.id === 'step-grades') {
        if (!validateGrades()) return;
      } else if (!validateStep(stepEl)) {
        return;
      }
      if (currentStep === 5) renderReview();
      showStep(currentStep + 1);
    });
  });

  form.querySelectorAll('.back-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      showStep(currentStep - 1);
    });
  });

  submitBtn.addEventListener('click', handleSubmit);

  form.querySelectorAll('input[name="naps"]').forEach(function (radio) {
    radio.addEventListener('change', syncNaps);
  });

  ['bed_w', 'latency_w', 'wake_w'].forEach(function (name) {
    form.elements[name].addEventListener('input', function () { updateSleepHint('school'); });
  });
  ['bed_f', 'latency_f', 'wake_f'].forEach(function (name) {
    form.elements[name].addEventListener('input', function () { updateSleepHint('free'); });
  });

  ['math', 'russian', 'social', 'biology'].forEach(function (subject) {
    var input = form.elements['grade_' + subject];
    var unknown = form.elements['grade_' + subject + '_unknown'];
    input.addEventListener('input', updateGradeAverage);
    unknown.addEventListener('change', function () {
      input.disabled = unknown.checked;
      if (unknown.checked) {
        input.value = '';
        input.removeAttribute('aria-invalid');
      }
      document.getElementById('grades-error').textContent = '';
      updateGradeAverage();
      if (!unknown.checked) input.focus();
    });
  });

  // Снимаем ошибку при исправлении поля
  form.addEventListener('input', function (event) {
    var el = event.target;
    if (!el || !el.closest) return;
    var field = el.closest('.field') || el.closest('.pdss-item');
    if (field) {
      var err = field.querySelector('.field-error');
      if (err && err.textContent) err.textContent = '';
      field.querySelectorAll('[aria-invalid="true"]').forEach(function (input) {
        input.removeAttribute('aria-invalid');
      });
    }
  });
})();
