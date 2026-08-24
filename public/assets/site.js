(function () {
  "use strict";

  var header = document.querySelector("[data-header]");
  var menuButton = document.querySelector("[data-menu-button]");
  var mobileNav = document.querySelector("[data-mobile-nav]");

  function setMenu(open) {
    if (!menuButton || !mobileNav) return;
    menuButton.setAttribute("aria-expanded", open ? "true" : "false");
    mobileNav.classList.toggle("is-open", open);
    document.body.classList.toggle("menu-open", open);
  }

  if (menuButton && mobileNav) {
    menuButton.addEventListener("click", function () {
      setMenu(menuButton.getAttribute("aria-expanded") !== "true");
    });
    mobileNav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () { setMenu(false); });
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") setMenu(false);
    });
  }

  function updateHeader() {
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 16);
  }

  window.addEventListener("scroll", updateHeader, { passive: true });
  updateHeader();

  document.querySelectorAll("[data-year]").forEach(function (node) {
    node.textContent = String(new Date().getFullYear());
  });

  document.querySelectorAll("[data-copy-email]").forEach(function (button) {
    button.addEventListener("click", function () {
      var value = button.getAttribute("data-copy-email") || "";
      if (!value || !navigator.clipboard) return;
      navigator.clipboard.writeText(value).then(function () {
        var original = button.textContent;
        button.textContent = "Copied";
        window.setTimeout(function () { button.textContent = original; }, 1600);
      });
    });
  });

  var form = document.querySelector("[data-lead-form]");
  if (!form) return;

  var serviceSelect = form.querySelector("[name=service]");
  var selectedService = new URLSearchParams(window.location.search).get("service");
  if (serviceSelect && selectedService) {
    var option = Array.from(serviceSelect.options).find(function (item) { return item.value === selectedService; });
    if (option) serviceSelect.value = selectedService;
  }

  var submitButton = form.querySelector("[data-submit]");
  var status = form.querySelector("[data-form-status]");
  var fallback = form.querySelector("[data-email-fallback]");
  var mailto = form.querySelector("[data-mailto]");

  function setStatus(message, kind) {
    if (!status) return;
    status.textContent = message;
    status.className = "form-status" + (kind ? " " + kind : "");
  }

  function showEmailFallback(payload) {
    var address = form.getAttribute("data-fallback-email") || "";
    var subject = "Nexus Dynamics inquiry" + (payload.service ? " - " + payload.service : "");
    var body = [
      "Name: " + payload.name,
      "Email: " + payload.email,
      "Service area: " + (payload.service || "Not selected"),
      "Timing: " + (payload.timing || "Not selected"),
      "",
      "Problem:",
      payload.problem
    ].join("\n");
    if (mailto) mailto.href = "mailto:" + encodeURIComponent(address) + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    if (fallback) fallback.hidden = false;
    setStatus("The web intake is unavailable on this host. Nothing was uploaded; use the email draft instead.", "error");
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (!form.reportValidity()) return;

    var data = new FormData(form);
    var payload = {
      name: String(data.get("name") || "").trim(),
      email: String(data.get("email") || "").trim(),
      service: String(data.get("service") || "").trim(),
      problem: String(data.get("problem") || "").trim(),
      timing: String(data.get("timing") || "").trim(),
      company_site: String(data.get("company_site") || "").trim(),
      privacy_accepted: data.get("privacy_accepted") === "true"
    };

    if (payload.company_site) return;
    if (fallback) fallback.hidden = true;
    if (submitButton) submitButton.disabled = true;
    setStatus("Sending through the secure intake...", "");

    fetch(form.action, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (body) {
        return { response: response, body: body };
      });
    }).then(function (result) {
      if (!result.response.ok || !result.body.ok) throw new Error(result.body.error || "intake_unavailable");
      form.reset();
      setStatus("Inquiry received. Keep reference " + result.body.lead_id + ".", "success");
    }).catch(function () {
      showEmailFallback(payload);
    }).finally(function () {
      if (submitButton) submitButton.disabled = false;
    });
  });
})();
