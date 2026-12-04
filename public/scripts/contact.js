// Contact form: Italian / English / Japanese, session cookie from the server,
// errors shown per field. The server re-checks everything.
(() => {
  const form = document.querySelector(".contact-form");
  if (!form) return;

  const T = {
    it: {
      title: "Scrivimi",
      intro: "Supporto IT o un piccolo progetto? Raccontami di cosa hai bisogno, ti rispondo via e-mail.",
      name: "Nome e cognome *", email: "E-mail *", phone: "Telefono (facoltativo)", message: "Messaggio *",
      privacy: 'Ho letto l\'<a href="privacy.html#it" target="_blank" rel="noopener">informativa privacy</a> e chiedo di essere ricontattato/a per questa richiesta. *',
      send: "Invia", sending: "Invio…", sent: "Grazie! Messaggio inviato, ti rispondo appena posso.",
      err: { required: "Campo obbligatorio", invalid: "Valore non valido", too_short: "Scrivi almeno 10 caratteri", too_long: "Troppo lungo" },
      fail: { too_many: "Troppi invii. Riprova tra qualche minuto.", banned: "Troppi invii. Riprova tra qualche minuto.", busy: "Il servizio è occupato, riprova più tardi.", too_fast: "Un attimo… riprova tra qualche secondo.", default: "Invio non riuscito. Riprova o scrivimi via e-mail." },
    },
    en: {
      title: "Write to me",
      intro: "IT support or a small project? Tell me what you need and I will answer by e-mail.",
      name: "Full name *", email: "E-mail *", phone: "Phone (optional)", message: "Message *",
      privacy: 'I have read the <a href="privacy.html#en" target="_blank" rel="noopener">privacy notice</a> and I ask to be contacted about this request. *',
      send: "Send", sending: "Sending…", sent: "Thank you! Your message was sent, I will answer as soon as I can.",
      err: { required: "Required", invalid: "Not valid", too_short: "Please write at least 10 characters", too_long: "Too long" },
      fail: { too_many: "Too many messages. Please try again in a few minutes.", banned: "Too many messages. Please try again in a few minutes.", busy: "The service is busy, please try again later.", too_fast: "One moment… please try again in a few seconds.", default: "Sending failed. Please try again or write me an e-mail." },
    },
    ja: {
      title: "お問い合わせ",
      intro: "ITサポートや小さなプロジェクトのご相談はこちらへ。メールでお返事します。",
      name: "氏名 *", email: "メールアドレス *", phone: "電話番号（任意）", message: "メッセージ *",
      privacy: '<a href="privacy.html#ja" target="_blank" rel="noopener">プライバシーポリシー</a>を読み、このお問い合わせへの連絡を希望します。 *',
      send: "送信", sending: "送信中…", sent: "ありがとうございます！メッセージを受け付けました。できるだけ早くお返事します。",
      err: { required: "必須項目です", invalid: "正しくありません", too_short: "10文字以上で入力してください", too_long: "長すぎます" },
      fail: { too_many: "送信回数が多すぎます。数分後にもう一度お試しください。", banned: "送信回数が多すぎます。数分後にもう一度お試しください。", busy: "混み合っています。しばらくしてからお試しください。", too_fast: "少し待ってから、もう一度お試しください。", default: "送信できませんでした。もう一度お試しいただくか、メールでご連絡ください。" },
    },
  };

  const stored = (() => { try { return localStorage.getItem("cf-lang"); } catch { return null; } })();
  const guess = (navigator.language || "en").slice(0, 2);
  let lang = T[stored] ? stored : T[guess] ? guess : "en";
  const status = form.querySelector(".cf-status");
  const send = form.querySelector(".cf-send");

  function render() {
    const t = T[lang];
    form.lang = lang;
    for (const el of form.querySelectorAll("[data-t]")) {
      const v = t[el.dataset.t];
      if (el.dataset.t === "privacy") el.innerHTML = v; else el.textContent = v;
    }
    for (const b of form.querySelectorAll("[data-lang]")) b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  }
  form.querySelector(".cf-langs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-lang]");
    if (!b) return;
    lang = b.dataset.lang;
    try { localStorage.setItem("cf-lang", lang); } catch {}
    render();
    showErrors({});
  });
  render();

  // Ask for a session once the form is (almost) on screen.
  let sessionReady = null;
  const getSession = () =>
    (sessionReady ||= fetch("api/contact/session", { method: "POST", headers: { "content-type": "application/json" }, body: "{}", credentials: "same-origin" })
      .then((r) => { if (!r.ok) throw new Error("session"); })
      .catch((e) => { sessionReady = null; throw e; }));
  new IntersectionObserver((entries, io) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); getSession().catch(() => {}); }
  }, { rootMargin: "400px" }).observe(form);

  function showErrors(fields) {
    for (const el of form.querySelectorAll(".cf-err")) {
      const code = fields[el.dataset.for];
      el.textContent = code ? T[lang].err[code] || T[lang].err.invalid : "";
      const input = form.elements[el.dataset.for];
      if (input) input.setAttribute("aria-invalid", code ? "true" : "false");
    }
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const t = T[lang];
    const data = {
      name: form.elements.name.value,
      email: form.elements.email.value,
      phone: form.elements.phone.value,
      message: form.elements.message.value,
      website: form.elements.website.value,
      privacy: form.elements.privacy.checked,
      lang,
    };
    // quick checks here, the real ones on the server
    const errs = {};
    if (data.name.trim().length < 2) errs.name = "required";
    if (!/^\S+@\S+\.\S{2,}$/.test(data.email.trim())) errs.email = data.email.trim() ? "invalid" : "required";
    if (data.message.trim().length < 10) errs.message = "too_short";
    if (!data.privacy) errs.privacy = "required";
    showErrors(errs);
    if (Object.keys(errs).length) return;

    send.disabled = true;
    status.textContent = t.sending;
    try {
      await getSession();
      const res = await fetch("api/contact", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data), credentials: "same-origin" });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        form.reset();
        render();
        status.textContent = t.sent;
        return;
      }
      if (body.error === "invalid") showErrors(body.fields || {});
      if (body.error === "no_session") sessionReady = null;
      status.textContent = t.fail[body.error] || (body.error === "invalid" ? "" : t.fail.default);
    } catch {
      status.textContent = t.fail.default;
    } finally {
      send.disabled = false;
    }
  });
})();
