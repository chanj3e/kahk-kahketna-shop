/* كحكتك كحكتنا — كل حاجة بتتبني من config.js */
(function () {
  "use strict";

  var C = window.KAHK;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var money = function (n) { return (Math.round(n * 100) / 100).toString(); };
  var arDigits = function (n) { return String(n).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[d]; }); };
  var STORE = "kahk-cart-v1";

  var cart = {};
  try { cart = JSON.parse(localStorage.getItem(STORE) || "{}") || {}; } catch (e) { cart = {}; }
  var selected = {};

  /* ---------- بناء كروت الأصناف ---------- */
  var grid = $("#menuGrid");
  var revealObs = null;

  /* الكروت بتتبني من جديد لما الأسعار تتغير، فالاختيار والعدد اللي في السلة بيفضلوا زي ما هما. */
  function buildCards() {
    grid.innerHTML = "";
    C.products.forEach(function (p, i) {
      if (!(p.id in selected)) selected[p.id] = 0; // الكيلو هو الافتراضي
      var card = document.createElement("article");
      card.className = "card reveal";
      card.style.transitionDelay = (i * 70) + "ms";

      var chips = C.sizes.map(function (s, si) {
        var pr = priceOf(p, si), sv = saveOf(p, si);
        return '<button class="chip' + (si === selected[p.id] ? " is-on" : "") + '" type="button" data-pid="' + p.id +
          '" data-size="' + si + '" aria-pressed="' + (si === selected[p.id]) + '">' +
          "<span>" + s.label + "</span><b>" + money(pr) + " ج</b>" +
          (sv > 0 ? "<i>وفّر " + money(sv) + "</i>" : "") + "</button>";
      }).join("");

      card.innerHTML =
        '<div class="card-top">' +
          '<span class="mono">' + (p.letter || p.name.charAt(0)) + "</span>" +
          '<div class="card-price"><b data-price="' + p.id + '">' + money(p.pricePerKg) +
          '</b> <span data-pricelabel="' + p.id + '">ج للكيلو</span></div>' +
        "</div>" +
        '<div class="card-head"><h3>' + p.name + "</h3>" +
        '<p class="card-desc">' + p.desc + "</p></div>" +
        '<div class="chips" role="group" aria-label="اختار الوزن">' + chips + "</div>" +
        '<button class="add" type="button" data-add="' + p.id + '">' +
          '<span>أضف للسلة</span><b data-addprice="' + p.id + '">' + money(priceOf(p, selected[p.id])) + " ج</b></button>";

      grid.appendChild(card);
      if (revealObs) revealObs.observe(card);
      else if (reduce) card.classList.add("in");
    });
  }

  buildCards();

  /* ---------- الخصم ---------- */
  function pctFor(kg) {
    var pct = 0;
    C.tiers.forEach(function (t) { if (kg >= t.kg && t.pct > pct) pct = t.pct; });
    return pct;
  }
  function baseOf(p, sizeIndex) { return p.pricePerKg * C.sizes[sizeIndex].kg; }
  function priceOf(p, sizeIndex) {
    var kg = C.sizes[sizeIndex].kg;
    return baseOf(p, sizeIndex) * (1 - pctFor(kg) / 100);
  }
  function saveOf(p, sizeIndex) { return baseOf(p, sizeIndex) - priceOf(p, sizeIndex); }

  function syncCard(pid) {
    var p = C.products.filter(function (x) { return x.id === pid; })[0];
    var si = selected[pid];
    var ap = $('[data-addprice="' + pid + '"]');
    if (ap) ap.textContent = money(priceOf(p, si)) + " ج";
  }

  grid.addEventListener("click", function (e) {
    var chip = e.target.closest(".chip");
    if (chip) {
      var pid = chip.getAttribute("data-pid");
      selected[pid] = Number(chip.getAttribute("data-size"));
      $$('.chip[data-pid="' + pid + '"]', grid).forEach(function (c) {
        var on = Number(c.getAttribute("data-size")) === selected[pid];
        c.classList.toggle("is-on", on);
        c.setAttribute("aria-pressed", on);
      });
      syncCard(pid);
      return;
    }
    var add = e.target.closest(".add");
    if (add) {
      var id = add.getAttribute("data-add");
      var si = selected[id];
      var key = id + "|" + si;
      cart[key] = (cart[key] || 0) + 1;
      save();
      render();
      add.classList.add("done");
      var lbl = add.querySelector("span"), old = lbl.textContent;
      lbl.textContent = "اتضاف ✓";
      setTimeout(function () { add.classList.remove("done"); lbl.textContent = old; }, 1300);
    }
  });

  /* ---------- السلة ---------- */
  function lines() {
    var out = [];
    Object.keys(cart).forEach(function (k) {
      if (!cart[k]) return;
      var parts = k.split("|"), p = C.products.filter(function (x) { return x.id === parts[0]; })[0];
      if (!p) return;
      var si = Number(parts[1]);
      out.push({ key: k, p: p, si: si, qty: cart[k], unit: baseOf(p, si) });
    });
    return out;
  }
  function cartKg() { return lines().reduce(function (s, l) { return s + C.sizes[l.si].kg * l.qty; }, 0); }
  function baseTotal() { return lines().reduce(function (s, l) { return s + l.unit * l.qty; }, 0); }
  function cartPct() { return pctFor(cartKg()); }
  function discAmount() { return baseTotal() * cartPct() / 100; }
  function total() { return baseTotal() - discAmount(); }
  function count() { return lines().reduce(function (s, l) { return s + l.qty; }, 0); }

  function save() { try { localStorage.setItem(STORE, JSON.stringify(cart)); } catch (e) {} }

  var bar = $("#cartBar"), barCount = $("#barCount"), barTotal = $("#barTotal");
  var barCount2 = $("#barCount2"), barTotal2 = $("#barTotal2");

  function render() {
    var n = count(), t = total(), d = discAmount(), pct = cartPct();
    barCount.textContent = n;
    barTotal.textContent = money(t) + " ج";
    if (barCount2) barCount2.textContent = n;
    if (barTotal2) barTotal2.textContent = money(t) + " ج";
    var note = $("#barNote");
    if (note) note.textContent = pct ? " · وفّرت " + money(d) + " ج" : "";
    bar.classList.toggle("is-on", n > 0);
    document.body.classList.toggle("has-cart", n > 0);

    var box = $("#cartLines");
    if (!n) {
      box.innerHTML = '<p class="empty">السلة فاضية. اختار صنف ووزن من فوق.</p>';
    } else {
      box.innerHTML = lines().map(function (l) {
        return '<div class="line">' +
          '<div class="line-main"><b>' + l.p.name + "</b><span>" + C.sizes[l.si].label +
            " · " + money(l.unit * l.qty) + " ج</span></div>" +
          '<div class="stepper">' +
            '<button type="button" data-dec="' + l.key + '" aria-label="أقل">−</button>' +
            "<b>" + l.qty + "</b>" +
            '<button type="button" data-inc="' + l.key + '" aria-label="أكتر">+</button>' +
          "</div></div>";
      }).join("");
    }
    var discRow = $("#discRow"), discLabel = $("#discLabel"), discVal = $("#discVal");
    if (discRow) {
      discRow.hidden = !(n && pct);
      if (pct) {
        var tier = C.tiers.filter(function (t) { return t.pct === pct; })[0];
        var size = tier ? C.sizes.filter(function (s) { return s.kg === tier.kg; })[0] : null;
        discLabel.textContent = "خصم " + arDigits(pct) + "٪ (" + (size ? size.label : (tier ? tier.kg + " كيلو" : "")) + " وأكثر)";
        discVal.textContent = "− " + money(d) + " ج";
      }
    }
    $("#waBtn").href = waLink();
    $("#waBtn").setAttribute("aria-disabled", n ? "false" : "true");
    $("#waBtn").classList.toggle("is-off", !n);
  }

  $("#cartLines").addEventListener("click", function (e) {
    var inc = e.target.closest("[data-inc]"), dec = e.target.closest("[data-dec]");
    if (inc) { cart[inc.getAttribute("data-inc")]++; }
    if (dec) {
      var k = dec.getAttribute("data-dec");
      cart[k]--;
      if (cart[k] <= 0) delete cart[k];
    }
    if (inc || dec) { save(); render(); }
  });

  function waLink() {
    var ls = lines();
    var msg = "طلب من كحكتك كحكتنا\n";
    if (ls.length) {
      msg += "--------------------\n";
      ls.forEach(function (l) {
        msg += l.p.name + " — " + C.sizes[l.si].label + " × " + l.qty + " — " + money(l.unit * l.qty) + " ج\n";
      });
      msg += "--------------------\n";
      var pct = cartPct(), d = discAmount();
      msg += "الوزن الإجمالي: " + money(cartKg()) + " كيلو\n";
      if (pct) {
        msg += "الإجمالي قبل الخصم: " + money(baseTotal()) + " ج\n";
        msg += "خصم " + arDigits(pct) + "٪: − " + money(d) + " ج\n";
      }
      msg += "الإجمالي: " + money(total()) + " ج\n";
    }
    msg += "\nالاسم: \nالعنوان: \n";
    return "https://wa.me/" + C.whatsapp + "?text=" + encodeURIComponent(msg);
  }

  /* ---------- الشيت ---------- */
  var sheet = $("#sheet");
  function openSheet(open) {
    sheet.classList.toggle("is-on", open);
    document.documentElement.style.overflow = open ? "hidden" : "";
    $("#sheetBtn").setAttribute("aria-expanded", open);
  }
  bar.addEventListener("click", function (e) { if (!e.target.closest("a")) openSheet(true); });
  $("#sheetBtn").addEventListener("click", function () { openSheet(true); });
  $$("[data-close]").forEach(function (b) { b.addEventListener("click", function () { openSheet(false); }); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") openSheet(false); });

  $("#clearCart").addEventListener("click", function () { cart = {}; save(); render(); });

  /* ---------- نسخ الأرقام ---------- */
  $$("[data-copy]").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = b.getAttribute("data-copy");
      var done = function () { b.textContent = "اتنسخ ✓"; setTimeout(function () { b.textContent = "انسخ"; }, 1500); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(v).then(done, function () { fallback(v, done); });
      } else { fallback(v, done); }
    });
  });
  function fallback(v, cb) {
    var t = document.createElement("textarea");
    t.value = v; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); cb(); } catch (e) {}
    document.body.removeChild(t);
  }

  /* ---------- فيديو الهيرو (بعد أول رسم) ---------- */
  var heroVid = $("#heroVideo");
  var slow = navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || ""));
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (heroVid && !slow && !reduce) {
    var startVideo = function () {
      heroVid.src = heroVid.getAttribute("data-src");
      heroVid.play().then(function () { heroVid.classList.add("is-on"); }).catch(function () {});
    };
    if ("requestIdleCallback" in window) requestIdleCallback(startVideo, { timeout: 2200 });
    else setTimeout(startVideo, 1200);
  }

  /* ---------- جدول الخصم ---------- */
  function renderTiers() {
    var box = $("#tiers");
    if (!box) return;
    box.innerHTML = '<p class="tiers-h">الخصم بيتحسب على إجمالي وزن السلة</p><div class="tiers-grid">' +
      C.tiers.map(function (t) {
        var s = C.sizes.filter(function (x) { return x.kg === t.kg; })[0];
        return '<div class="tier"><b>' + (s ? s.label : t.kg + " كيلو") + "</b><span>خصم " + arDigits(t.pct) + "٪</span></div>";
      }).join("") + "</div>";
  }
  renderTiers();

  /* ---------- ظهور العناصر ---------- */
  if ("IntersectionObserver" in window && !reduce) {
    revealObs = new IntersectionObserver(function (es) {
      es.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("in"); revealObs.unobserve(en.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    $$(".reveal").forEach(function (el) { revealObs.observe(el); });
  } else {
    $$(".reveal").forEach(function (el) { el.classList.add("in"); });
  }

  /* ---------- توب بار عند الاسكرول ---------- */
  var topbar = $("#topbar");
  var onScroll = function () { topbar.classList.toggle("solid", window.scrollY > 24); };
  window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
  var yr = $("#yr"); if (yr) yr.textContent = new Date().getFullYear();

  /* ---------- نصوص من الكونفيج ---------- */
  $$("[data-brand]").forEach(function (el) { if (!el.children.length) el.textContent = C.brand; });
  $$("[data-wa]").forEach(function (el) { el.href = "https://wa.me/" + C.whatsapp; });
  $$("[data-wa-company]").forEach(function (el) {
    var m = C.companyMsg || "السلام عليكم، عايز أستفسر عن أسعار الشركات.";
    el.href = "https://wa.me/" + C.whatsapp + "?text=" + encodeURIComponent(m);
  });
  $$("[data-tel]").forEach(function (el) { el.textContent = C.vodafone; });
  $$("[data-copy-tel]").forEach(function (el) { el.setAttribute("data-copy", C.vodafone); });
  var ip = $("#instapayVal"); if (ip) ip.textContent = C.instapay;
  $$("[data-copy-ip]").forEach(function (el) { el.setAttribute("data-copy", C.instapay); });
  var ipOpen = $("#instapayOpen");
  if (ipOpen) {
    if (C.instapayUrl) { ipOpen.href = C.instapayUrl; } else { ipOpen.hidden = true; }
  }

  /* ---------- إتمام الطلب ---------- */
  var coEl = $("#checkout"), coScroll = $("#coScroll"), coForm = $("#coForm"), coDone = $("#coDone"),
      coFoot = $("#coFoot"), coErr = $("#coErr");
  var pay = "", shot = { instapay: null, vodafone: null }, sending = false;
  var PAY_LABEL = { cash: "كاش عند الاستلام", instapay: "إنستاباي", vodafone: "فودافون كاش" };

  function renderCheckout() {
    var ls = lines();
    $("#coLines").innerHTML = ls.map(function (l) {
      return '<div class="co-line"><span class="ln">' + l.p.name + " <i>" + C.sizes[l.si].label +
        " × " + l.qty + "</i></span><b>" + money(l.unit * l.qty) + " ج</b></div>";
    }).join("");
    var pct = cartPct(), d = discAmount();
    var sum = '<div class="muted"><span>الوزن الإجمالي</span><span>' + money(cartKg()) + " كيلو</span></div>";
    if (pct) {
      sum += '<div class="muted"><span>قبل الخصم</span><span>' + money(baseTotal()) + " ج</span></div>";
      sum += '<div class="d"><span>خصم ' + arDigits(pct) + "٪</span><span>− " + money(d) + " ج</span></div>";
    }
    sum += '<div class="t"><span>الإجمالي</span><span>' + money(total()) + " ج</span></div>";
    $("#coSum").innerHTML = sum;
    $("#coTotal").textContent = money(total()) + " ج";
    $("#coFtNote").textContent = pct ? "وفّرت " + money(d) + " ج" : "الأسعار بالكيلو";
    if (C.deliveryNote) $("#coNote").textContent = C.deliveryNote;
  }

  function coOpen() {
    if (!count()) return;
    openSheet(false);
    $("#coForm").hidden = false;
    $("#coDone").hidden = true;
    coFoot.style.display = "";
    coErr.hidden = true;
    renderCheckout();
    coEl.hidden = false;
    document.body.classList.add("in-checkout");
    document.documentElement.style.overflow = "hidden";
    requestAnimationFrame(function () { coEl.classList.add("is-on"); });
    coScroll.scrollTop = 0;
  }
  function coClose() {
    coEl.classList.remove("is-on");
    document.body.classList.remove("in-checkout");
    document.documentElement.style.overflow = "";
    setTimeout(function () { coEl.hidden = true; }, 200);
  }

  function setPay(v) {
    pay = v;
    $$(".pay-opt").forEach(function (b) { b.setAttribute("aria-checked", b.getAttribute("data-pay") === v); });
    $("#payCash").hidden = v !== "cash";
    $("#payInsta").hidden = v !== "instapay";
    $("#payVoda").hidden = v !== "vodafone";
    $("#ePay").hidden = true;
  }

  function validPhone(v) {
    var d = (v || "").replace(/\D/g, "");
    if (d.indexOf("20") === 0 && d.length === 12) d = "0" + d.slice(2);
    return /^01[0125]\d{8}$/.test(d) ? d : null;
  }

  function mark(el, errSel, bad) {
    if (el) el.classList.toggle("bad", !!bad);
    var e = $(errSel); if (e) e.hidden = !bad;
  }
  function clearErrors() {
    $$(".field input,.field textarea").forEach(function (i) { i.classList.remove("bad"); });
    $$(".err").forEach(function (e) { e.hidden = true; });
    coErr.hidden = true;
  }

  function compressImage(file, cb) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var max = 1100, w = img.naturalWidth, h = img.naturalHeight;
      var sc = Math.min(1, max / Math.max(w, h));
      var c = document.createElement("canvas");
      c.width = Math.round(w * sc); c.height = Math.round(h * sc);
      var ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      var out = c.toDataURL("image/jpeg", 0.72);
      URL.revokeObjectURL(url);
      cb(out);
    };
    img.onerror = function () { URL.revokeObjectURL(url); cb(null); };
    img.src = url;
  }

  function wireShot(inputSel, key, prevSel, errSel, labelSel) {
    var input = $(inputSel), prev = $(prevSel);
    input.addEventListener("change", function () {
      var f = input.files && input.files[0];
      if (!f) return;
      compressImage(f, function (data) {
        if (!data) return;
        shot[key] = data;
        prev.src = data; prev.hidden = false;
        $(errSel).hidden = true;
        var lb = input.closest(".up"); if (lb) lb.classList.add("has");
        var t = lb && lb.querySelector(".up-t b"); if (t) t.textContent = "الصورة اترفعت ✓";
      });
    });
  }

  function waOrderLink() {
    var ls = lines();
    var msg = "طلب من كحكتك كحكتنا\n--------------------\n";
    ls.forEach(function (l) {
      msg += l.p.name + " — " + C.sizes[l.si].label + " × " + l.qty + " — " + money(l.unit * l.qty) + " ج\n";
    });
    msg += "--------------------\n";
    var pct = cartPct(), d = discAmount();
    msg += "الوزن الإجمالي: " + money(cartKg()) + " كيلو\n";
    if (pct) {
      msg += "الإجمالي قبل الخصم: " + money(baseTotal()) + " ج\n";
      msg += "خصم " + arDigits(pct) + "٪: − " + money(d) + " ج\n";
    }
    msg += "الإجمالي: " + money(total()) + " ج\n";
    if (pay) msg += "طريقة الدفع: " + PAY_LABEL[pay] + "\n";
    var n = $("#fName").value.trim(), ph = validPhone($("#fPhone").value) || "",
        ad = $("#fAddr").value.trim(), nt = $("#fNote").value.trim();
    msg += "\nالاسم: " + n + "\nالموبايل: " + ph + "\nالعنوان: " + ad + (nt ? "\nملاحظات: " + nt : "") + "\n";
    return "https://wa.me/" + C.whatsapp + "?text=" + encodeURIComponent(msg);
  }

  function buildPayload() {
    var ls = lines();
    return {
      site: "kahk",
      name: $("#fName").value.trim(),
      phone: validPhone($("#fPhone").value),
      address: $("#fAddr").value.trim(),
      notes: $("#fNote").value.trim(),
      items: ls.map(function (l) {
        return { name: l.p.name, label: C.sizes[l.si].label, kg: C.sizes[l.si].kg, qty: l.qty, unit: l.unit, line: l.unit * l.qty };
      }),
      weightKg: cartKg(),
      subtotal: baseTotal(),
      discountPct: cartPct(),
      discount: discAmount(),
      total: total(),
      payment: pay,
      paymentLabel: PAY_LABEL[pay],
      shot: pay === "cash" ? null : shot[pay]
    };
  }

  function showDone(d) {
    var wa = waOrderLink();
    $("#coForm").hidden = true;
    $("#coDone").hidden = false;
    coFoot.style.display = "none";
    coErr.hidden = true;
    $("#doneCode").textContent = d && (d.code || d.id) ? (d.code || d.id) : "—";
    $("#donePhone").textContent = validPhone($("#fPhone").value) || "";
    $("#doneWa").href = wa;
    cart = {}; save(); render();
    coScroll.scrollTop = 0;
  }

  function submitOrder() {
    if (sending) return;
    clearErrors();
    var name = $("#fName"), phone = $("#fPhone"), addr = $("#fAddr");
    var first = null;
    if (name.value.trim().length < 2) { mark(name, "#eName", true); first = first || name; }
    var ph = validPhone(phone.value);
    if (!ph) { mark(phone, "#ePhone", true); first = first || phone; }
    if (addr.value.trim().length < 8) { mark(addr, "#eAddr", true); first = first || addr; }
    if (!pay) { $("#ePay").hidden = false; first = first || $("#pays"); }
    if (pay && pay !== "cash" && !shot[pay]) {
      var es = pay === "instapay" ? "#eShotInsta" : "#eShotVoda";
      $(es).hidden = false; first = first || $(es);
    }
    if (first) { first.scrollIntoView({ block: "center", behavior: "smooth" }); return; }

    var payload = buildPayload();

    if (!C.apiUrl) { window.open(waOrderLink(), "_blank", "noopener"); return; }

    sending = true;
    var btn = $("#coSubmit");
    btn.disabled = true; btn.textContent = "بنبعت...";
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var to = setTimeout(function () { if (ctrl) ctrl.abort(); }, 25000);
    fetch(String(C.apiUrl).replace(/\/+$/, "") + "/api/order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = {};
        try { j = JSON.parse(t); } catch (e) {}
        if (!r.ok) throw new Error(j.error || ("HTTP " + r.status));
        return j;
      });
    }).then(function (j) {
      clearTimeout(to);
      showDone(j);
    }).catch(function (err) {
      clearTimeout(to);
      coErr.textContent = "مقدرناش نستقبل الطلب دلوقتي. جرّب تاني، أو ابعت الطلب على واتساب.";
      coErr.hidden = false;
      var wa = document.createElement("a");
      wa.href = waOrderLink(); wa.target = "_blank"; wa.rel = "noopener";
      wa.textContent = " ابعت على واتساب";
      wa.style.color = "#F3D2C4"; wa.style.textDecoration = "underline";
      coErr.appendChild(wa);
      coErr.scrollIntoView({ block: "center", behavior: "smooth" });
    }).then(function () {
      sending = false;
      btn.disabled = false; btn.textContent = "ابعت الطلب";
    });
  }

  $("#goCheckout").addEventListener("click", coOpen);
  $("#coBack").addEventListener("click", coClose);
  $("#coEdit").addEventListener("click", function () { coClose(); setTimeout(function () { openSheet(true); }, 220); });
  $("#doneClose").addEventListener("click", coClose);
  $("#pays").addEventListener("click", function (e) {
    var b = e.target.closest(".pay-opt");
    if (b) setPay(b.getAttribute("data-pay"));
  });
  $("#coSubmit").addEventListener("click", submitOrder);
  wireShot("#shotInsta", "instapay", "#prevInsta", "#eShotInsta", "instapay");
  wireShot("#shotVoda", "vodafone", "#prevVoda", "#eShotVoda", "vodafone");
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !coEl.hidden) coClose(); });

  /* ---------- الأسعار من الداشبورد ---------- */
  /* الترتيب: أسعار config.js أولاً (عشان الصفحة تترسم على طول)، بعدين آخر أسعار
     محفوظة على الجهاز، بعدين اللي جاية من الـ API. لو الـ API وقع أو اتأخر
     الصفحة بتفضل شغالة بآخر أسعار معروفة. */
  var CATALOG_KEY = "kahk-catalog-v1";

  function applyCatalog(cat) {
    if (!cat || !cat.products || !cat.products.length) return;
    var byId = {};
    cat.products.forEach(function (p) { if (p && p.id) byId[p.id] = Number(p.pricePerKg); });
    var tiers = (cat.tiers || []).filter(function (t) {
      return t && Number(t.kg) > 0 && Number(t.pct) >= 0 && Number(t.pct) < 100;
    }).map(function (t) { return { kg: Number(t.kg), pct: Number(t.pct) }; });
    if (!tiers.length) return;

    C.products.forEach(function (p) {
      var price = byId[p.id];
      if (price > 0) p.pricePerKg = price;
    });
    C.tiers = tiers.sort(function (a, b) { return a.kg - b.kg; });

    buildCards();
    renderTiers();
    render();
  }

  function loadCatalog() {
    if (!C.apiUrl) return;
    try {
      var cached = localStorage.getItem(CATALOG_KEY);
      if (cached) applyCatalog(JSON.parse(cached));
    } catch (e) {}

    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var to = setTimeout(function () { if (ctrl) ctrl.abort(); }, 4000);
    fetch(String(C.apiUrl).replace(/\/+$/, "") + "/api/catalog", { signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) {
        clearTimeout(to);
        if (!j || !j.ok) return;
        try { localStorage.setItem(CATALOG_KEY, JSON.stringify(j)); } catch (e) {}
        applyCatalog(j);
      })
      .catch(function () { clearTimeout(to); });
  }

  render();
  loadCatalog();
})();
