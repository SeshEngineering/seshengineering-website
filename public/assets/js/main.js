/* SES Engineering Services — site scripts (no dependencies) */
(function () {
  "use strict";

  /* Mobile navigation */
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("is-open")) {
        nav.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Open menu");
        toggle.focus();
      }
    });
  }

  /* Scroll progress: the yellow vernier slider travels along the scale */
  var bar = document.querySelector(".progress");
  if (bar) {
    var ticking = false;
    var update = function () {
      var h = document.documentElement;
      var max = h.scrollHeight - h.clientHeight;
      var p = max > 0 ? Math.min(1, Math.max(0, h.scrollTop / max)) : 0;
      bar.style.setProperty("--p", p.toFixed(4));
      ticking = false;
    };
    window.addEventListener("scroll", function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener("resize", update);
    update();
  }


  /* Tank drawing: select a marker to read about a component */
  var callout = document.getElementById("hs-callout");
  var spots = document.querySelectorAll(".drawing .hs");
  if (callout && spots.length) {
    var show = function (el) {
      for (var k = 0; k < spots.length; k++) spots[k].classList.remove("is-active");
      el.classList.add("is-active");
      callout.querySelector("strong").textContent = el.getAttribute("data-title");
      callout.querySelector("span").textContent = el.getAttribute("data-text");
    };
    Array.prototype.forEach.call(spots, function (el) {
      el.addEventListener("mouseenter", function () { show(el); });
      el.addEventListener("focus", function () { show(el); });
      el.addEventListener("click", function () { show(el); });
      el.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(el); }
      });
    });
    spots[0].classList.add("is-active");
  }

  /* Footer year */
  var y = document.querySelectorAll("[data-year]");
  for (var i = 0; i < y.length; i++) y[i].textContent = new Date().getFullYear();

  /* Pre-select service from ?service= on the contact page */
  var sel = document.querySelector("select[name='service']");
  if (sel) {
    var q = new URLSearchParams(window.location.search).get("service");
    if (q) {
      for (var j = 0; j < sel.options.length; j++) {
        if (sel.options[j].value.toLowerCase().indexOf(q.toLowerCase()) === 0) { sel.selectedIndex = j; break; }
      }
    }
  }

  /* Forms
     1. Set FORM_ENDPOINT below to the Google Apps Script web app address (see form-handler/README.md).
        Enquiries are then emailed to info@seshengineering.com. A CV (PDF or Word, up to 5 MB) is attached.
        A data-endpoint="..." attribute on a single <form> overrides this value.
     2. If FORM_ENDPOINT is empty the form posts to "/" (Netlify Forms, only works on Netlify).
     3. If sending fails, the visitor's email app opens with the message pre-filled (mailto fallback). */
  var FORM_ENDPOINT = "https://script.google.com/macros/s/AKfycbxqlcYlEaxOC2Zha4ZmrkGpBx4TgdWzM4pM0KX2wWKZmJZWwViZ-Xk-eooGm6er69xeGw/exec";
  var MAX_FILE_BYTES = 5 * 1024 * 1024;

  function readFileAsBase64(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result).split(",")[1] || ""); };
      fr.onerror = function () { reject(fr.error); };
      fr.readAsDataURL(file);
    });
  }
  var forms = document.querySelectorAll("form[data-form]");
  Array.prototype.forEach.call(forms, function (form) {
    var status = form.querySelector(".form-status");
    var btn = form.querySelector("button[type='submit']");

    function show(kind, msg) {
      if (!status) return;
      status.className = "form-status is-visible " + (kind === "ok" ? "form-status--ok" : "form-status--warn");
      status.textContent = msg;
      status.focus();
    }

    function mailtoFallback() {
      var data = new FormData(form), lines = [];
      data.forEach(function (v, k) {
        if (k === "form-name" || k === "bot-field" || v instanceof File || !String(v).trim()) return;
        lines.push(k.replace(/-/g, " ") + ": " + v);
      });
      var to = form.getAttribute("data-mailto");
      var subject = form.getAttribute("data-subject") || "Website enquiry";
      window.location.href = "mailto:" + to + "?subject=" + encodeURIComponent(subject) +
        "&body=" + encodeURIComponent(lines.join("\n"));
      show("warn", "Your email app should now open with your message ready to send. If it does not, write to " + to + " directly.");
    }

    form.addEventListener("submit", function (e) {
      if (!form.checkValidity()) return; // let the browser show its validation messages
      e.preventDefault();
      var hp = form.querySelector("[name='bot-field']");
      if (hp && hp.value) return; // spam trap

      var endpoint = form.getAttribute("data-endpoint") || FORM_ENDPOINT;
      var fd = new FormData(form);
      var fileEntry = null;
      fd.forEach(function (v, k) { if (v instanceof File && v.size) fileEntry = { key: k, file: v }; });

      if (fileEntry && endpoint && fileEntry.file.size > MAX_FILE_BYTES) {
        show("warn", "The CV file is larger than 5 MB. Please attach a smaller file or email it to " + form.getAttribute("data-mailto") + ".");
        return;
      }

      if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = "Sending\u2026"; }

      var prepare;
      if (endpoint) {
        // Plain URL-encoded POST (no CORS preflight). A CV travels as base64 text fields.
        var params = new URLSearchParams();
        fd.forEach(function (v, k) { if (!(v instanceof File)) params.append(k, v); });
        prepare = fileEntry
          ? readFileAsBase64(fileEntry.file).then(function (b64) {
              params.append("cv_name", fileEntry.file.name);
              params.append("cv_type", fileEntry.file.type || "application/octet-stream");
              params.append("cv_data", b64);
              return params;
            })
          : Promise.resolve(params);
        prepare = prepare.then(function (p) {
          return { url: endpoint, body: p.toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" } };
        });
      } else {
        var body, headers = {};
        if (fileEntry) { body = fd; }
        else {
          body = new URLSearchParams(fd).toString();
          headers["Content-Type"] = "application/x-www-form-urlencoded";
        }
        prepare = Promise.resolve({ url: "/", body: body, headers: headers });
      }

      prepare
        .then(function (req) { return fetch(req.url, { method: "POST", body: req.body, headers: req.headers }); })
        .then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          if (endpoint) {
            return r.json().then(function (j) { if (!j || j.result !== "success") throw new Error("handler"); });
          }
        })
        .then(function () {
          form.reset();
          show("ok", "Thank you. Your message has been sent and we will respond shortly.");
        })
        .catch(function () { mailtoFallback(); })
        .then(function () {
          if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || "Send"; }
        });
    });
  });
})();
